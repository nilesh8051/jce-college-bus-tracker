const fs = require('fs');
const path = require('path');
const {
  withAndroidManifest,
  withAppBuildGradle,
  withDangerousMod,
  withMainApplication,
} = require('@expo/config-plugins');

function buildServiceKotlin(pkgName) {
  return `package ${pkgName}.gps

import android.Manifest
import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.location.Location
import android.location.LocationListener
import android.location.LocationManager
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.HandlerThread
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import android.os.SystemClock
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import com.google.android.gms.location.FusedLocationProviderClient
import com.google.android.gms.location.Granularity
import com.google.android.gms.location.LocationCallback
import com.google.android.gms.location.LocationRequest
import com.google.android.gms.location.LocationResult
import com.google.android.gms.location.LocationServices
import com.google.android.gms.location.Priority
import org.json.JSONArray
import org.json.JSONObject
import java.io.OutputStreamWriter
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.concurrent.Executors
import java.util.concurrent.ScheduledExecutorService
import java.util.concurrent.TimeUnit
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt
import kotlin.math.sin
import kotlin.math.sqrt

class JceDriverGpsService : Service() {

  companion object {
    private const val TAG = "JceDriverGpsService"
    const val PREFS_NAME = "jce_native_driver_gps_prefs"
    const val ACTION_START = "${pkgName}.gps.ACTION_START"
    const val ACTION_STOP = "${pkgName}.gps.ACTION_STOP"
    const val ACTION_UPDATE_OPTIONS = "${pkgName}.gps.ACTION_UPDATE_OPTIONS"
    const val ACTION_FLUSH = "${pkgName}.gps.ACTION_FLUSH"
    const val ACTION_LOCATION_RESULT = "${pkgName}.gps.ACTION_LOCATION_RESULT"
    const val ACTION_WATCHDOG_ALARM = "${pkgName}.gps.ACTION_WATCHDOG_ALARM"

    private const val CHANNEL_ID = "jce_driver_live_gps_channel_v2"
    private const val NOTIFICATION_ID = 84021
    private const val ALARM_REQ_CODE = 84022
    private const val LOCATION_PI_REQ_CODE = 84023

    private const val MIN_UPDATE_INTERVAL_MS = 2500L
    private const val HEARTBEAT_INTERVAL_MS = 3000L
    private const val MAX_ACCURACY_PROD_M = 60.0
    private const val MAX_ACCURACY_TEST_M = 500.0
    private const val DISTANCE_DELTA_MIN_M = 2.0
    private const val MAX_PLAUSIBLE_SPEED_KMH = 160.0

    @Volatile
    var snapshotListener: ((String) -> Unit)? = null

    fun readSnapshotJson(context: Context): String {
      val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
      return buildSnapshotObj(prefs).toString()
    }

    private fun buildSnapshotObj(prefs: android.content.SharedPreferences): JSONObject {
      val obj = JSONObject()
      obj.put("isTracking", prefs.getBoolean("isTracking", false))
      obj.put("busId", prefs.getString("busId", "") ?: "")
      obj.put("tripId", prefs.getString("tripId", "") ?: "")
      obj.put("routeName", prefs.getString("routeName", "") ?: "")
      obj.put("indoorTestMode", prefs.getBoolean("indoorTestMode", false))
      obj.put("lastFixTime", prefs.getLong("lastFixTime", 0L).toDouble())
      if (prefs.getBoolean("hasLastPosition", false)) {
        val latD = prefs.getString("lastLatitudeStr", null)?.toDoubleOrNull()
        val lngD = prefs.getString("lastLongitudeStr", null)?.toDoubleOrNull()
        if (latD != null && lngD != null) {
          obj.put("lastLatitude", latD)
          obj.put("lastLongitude", lngD)
        } else {
          obj.put("lastLatitude", JSONObject.NULL)
          obj.put("lastLongitude", JSONObject.NULL)
        }
      } else {
        obj.put("lastLatitude", JSONObject.NULL)
        obj.put("lastLongitude", JSONObject.NULL)
      }
      val acc = prefs.getInt("lastAccuracy", -1)
      obj.put("lastAccuracy", if (acc >= 0) acc else JSONObject.NULL)
      obj.put("lastSpeedKmh", prefs.getInt("lastSpeedKmh", 0))
      val hdg = prefs.getInt("lastHeading", -1)
      obj.put("lastHeading", if (hdg >= 0) hdg else JSONObject.NULL)
      obj.put("lastTransmitTime", prefs.getLong("lastTransmitTime", 0L).toDouble())
      obj.put("transmitCount", prefs.getInt("transmitCount", 0))
      obj.put("queuedCount", prefs.getInt("queuedCount", 0))
      obj.put("totalTripDistanceKm", prefs.getFloat("totalTripDistanceKm", 0f).toDouble())
      obj.put("maxTripSpeedKmh", prefs.getInt("maxTripSpeedKmh", 0))
      obj.put("transmissionState", prefs.getString("transmissionState", "IDLE") ?: "IDLE")
      val err = prefs.getString("lastError", null)
      obj.put("lastError", err ?: JSONObject.NULL)
      obj.put("wakeLockHeld", prefs.getBoolean("wakeLockHeld", false))
      val httpCode = prefs.getInt("lastHttpCode", 0)
      obj.put("lastHttpCode", if (httpCode > 0) httpCode else JSONObject.NULL)
      val ringArr = try {
        JSONArray(prefs.getString("debugLogRingJson", "[]") ?: "[]")
      } catch (_: Throwable) {
        JSONArray()
      }
      val sb = StringBuilder()
      for (i in (ringArr.length() - 1) downTo 0) {
        if (sb.isNotEmpty()) sb.append("\\n")
        sb.append(ringArr.optString(i, ""))
      }
      obj.put("debugLog", sb.toString())
      return obj
    }
  }

  private lateinit var fusedClient: FusedLocationProviderClient
  private var locationManager: LocationManager? = null
  private var lmListener: LocationListener? = null
  private var looperThread: HandlerThread? = null
  private val workerExecutor = Executors.newSingleThreadExecutor()
  private var watchdogExecutor: ScheduledExecutorService? = null
  private var wakeLock: PowerManager.WakeLock? = null
  private var locationCallback: LocationCallback? = null
  private var screenOffReceiver: BroadcastReceiver? = null

  override fun onCreate() {
    super.onCreate()
    fusedClient = LocationServices.getFusedLocationProviderClient(this)
    locationManager = getSystemService(Context.LOCATION_SERVICE) as? LocationManager
    registerScreenOffReceiver()
  }

  private fun registerScreenOffReceiver() {
    if (screenOffReceiver != null) return
    val receiver = object : BroadcastReceiver() {
      override fun onReceive(context: Context?, intent: Intent?) {
        if (intent?.action != Intent.ACTION_SCREEN_OFF) return
        val prefs = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        if (!prefs.getBoolean("isTracking", false)) return
        acquireCpuWakeLock(prefs)
        scheduleWatchdogAlarm()
        val lastFix = prefs.getLong("lastFixTime", 0L)
        val gapMs = if (lastFix > 0L) System.currentTimeMillis() - lastFix else 999_999L
        appendDebugLog(prefs, "SCREEN_OFF_PULSE (wl=\${wakeLock?.isHeld == true}, fixGap=\${gapMs / 1000}s)")
        if (gapMs >= 4000L && hasLocationPermission()) {
          Handler(Looper.getMainLooper()).post {
            if (prefs.getBoolean("isTracking", false)) {
              stopFusedLocationStream()
              startFusedLocationStream(prefs)
            }
          }
          try {
            fusedClient.getCurrentLocation(Priority.PRIORITY_HIGH_ACCURACY, null)
              .addOnSuccessListener { loc ->
                if (loc != null) {
                  workerExecutor.execute { processNativeFix(prefs, loc) }
                }
              }
          } catch (_: Throwable) {
          }
        }
      }
    }
    screenOffReceiver = receiver
    try {
      val filter = IntentFilter(Intent.ACTION_SCREEN_OFF)
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
        registerReceiver(receiver, filter, Context.RECEIVER_NOT_EXPORTED)
      } else {
        registerReceiver(receiver, filter)
      }
    } catch (_: Throwable) {
    }
  }

  override fun onTaskRemoved(rootIntent: Intent?) {
    // Keep foreground GPS service alive even if driver swipes app from Recents
    val prefs = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    if (prefs.getBoolean("isTracking", false)) {
      acquireCpuWakeLock()
    }
    super.onTaskRemoved(rootIntent)
  }

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    val action = intent?.action
    val prefs = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    if (action == ACTION_STOP) {
      appendDebugLog(prefs, "STOP_REQUESTED")
      cancelWatchdogAlarm()
      workerExecutor.execute {
        performStopAndCleanup(prefs)
        Handler(Looper.getMainLooper()).post {
          ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE)
          stopSelf()
        }
      }
      return START_NOT_STICKY
    }

    if (action == ACTION_UPDATE_OPTIONS && intent != null) {
      val editor = prefs.edit()
      if (intent.hasExtra("indoorTestMode")) {
        editor.putBoolean("indoorTestMode", intent.getBooleanExtra("indoorTestMode", false))
      }
      val newToken = intent.getStringExtra("idToken")
      if (!newToken.isNullOrEmpty()) {
        editor.putString("idToken", newToken)
        editor.putLong("tokenExpiryMs", System.currentTimeMillis() + 55 * 60 * 1000L)
      }
      val newRefresh = intent.getStringExtra("refreshToken")
      if (!newRefresh.isNullOrEmpty()) {
        editor.putString("refreshToken", newRefresh)
      }
      if (intent.hasExtra("rushEnabled")) {
        editor.putBoolean("rushEnabled", intent.getBooleanExtra("rushEnabled", true))
      }
      if (intent.hasExtra("rushLimitKmh")) {
        editor.putInt("rushLimitKmh", intent.getIntExtra("rushLimitKmh", 60))
      }
      if (intent.hasExtra("rushCooldownSec")) {
        editor.putInt("rushCooldownSec", intent.getIntExtra("rushCooldownSec", 60))
      }
      if (intent.hasExtra("rushAccelDeltaKmh")) {
        editor.putInt("rushAccelDeltaKmh", intent.getIntExtra("rushAccelDeltaKmh", 25))
      }
      if (intent.hasExtra("rushBrakeDeltaKmh")) {
        editor.putInt("rushBrakeDeltaKmh", intent.getIntExtra("rushBrakeDeltaKmh", 25))
      }
      editor.apply()
      emitSnapshot(prefs)
      return START_STICKY
    }

    if (action == ACTION_FLUSH) {
      workerExecutor.execute {
        flushOfflineQueueInternal(prefs)
        emitSnapshot(prefs)
      }
      return START_STICKY
    }

    if (action == ACTION_START && intent != null) {
      prefs.edit()
        .putBoolean("isTracking", true)
        .putString("busId", intent.getStringExtra("busId") ?: "")
        .putString("tripId", intent.getStringExtra("tripId") ?: "")
        .putString("routeName", intent.getStringExtra("routeName") ?: "Assigned Route")
        .putString("driverUid", intent.getStringExtra("driverUid") ?: "")
        .putString("driverName", intent.getStringExtra("driverName") ?: "Driver")
        .putString("driverEmail", intent.getStringExtra("driverEmail") ?: "")
        .putBoolean("indoorTestMode", intent.getBooleanExtra("indoorTestMode", false))
        .putBoolean("rushEnabled", intent.getBooleanExtra("rushEnabled", true))
        .putInt("rushLimitKmh", intent.getIntExtra("rushLimitKmh", 60))
        .putInt("rushCooldownSec", intent.getIntExtra("rushCooldownSec", 60))
        .putInt("rushAccelDeltaKmh", intent.getIntExtra("rushAccelDeltaKmh", 25))
        .putInt("rushBrakeDeltaKmh", intent.getIntExtra("rushBrakeDeltaKmh", 25))
        .putLong("lastRushAlertMs", 0L)
        .putLong("lastRushFetchMs", System.currentTimeMillis())
        .putInt("prevSpeedKmh", -1)
        .putLong("prevFixTime", 0L)
        .putString("databaseUrl", intent.getStringExtra("databaseUrl") ?: "")
        .putString("apiKey", intent.getStringExtra("apiKey") ?: "")
        .putString("idToken", intent.getStringExtra("idToken") ?: "")
        .putString("refreshToken", intent.getStringExtra("refreshToken") ?: "")
        .putLong("tokenExpiryMs", System.currentTimeMillis() + 55 * 60 * 1000L)
        .putLong("lastFixTime", 0L)
        .putBoolean("hasLastPosition", false)
        .putInt("lastAccuracy", -1)
        .putInt("lastSpeedKmh", 0)
        .putInt("lastHeading", -1)
        .putLong("lastTransmitTime", 0L)
        .putInt("transmitCount", 0)
        .putInt("queuedCount", 0)
        .putFloat("totalTripDistanceKm", 0f)
        .putInt("maxTripSpeedKmh", 0)
        .putString("transmissionState", "READY")
        .putString("lastError", null)
        .putInt("lastHttpCode", 0)
        .putLong("lastAccWarnMs", 0L)
        .putLong("lastWatchdogLogMs", 0L)
        .putString("debugLogRingJson", "[]")
        .putString("offlineQueueJson", "[]")
        .apply()
      appendDebugLog(prefs, "SERVICE_START (\${intent.getStringExtra("busId") ?: "BUS"})")
    }

    // Also supports START_STICKY OS restart / PendingIntent / Alarm wakeup when isTracking was true
    if (!prefs.getBoolean("isTracking", false)) {
      stopSelf()
      return START_NOT_STICKY
    }

    startAsForegroundService(prefs)
    acquireCpuWakeLock(prefs)
    startFusedLocationStream(prefs)
    startWatchdog(prefs)
    scheduleWatchdogAlarm()

    if (action == ACTION_LOCATION_RESULT && intent != null && LocationResult.hasResult(intent)) {
      val result = LocationResult.extractResult(intent)
      if (result != null && result.locations.isNotEmpty()) {
        workerExecutor.execute {
          for (loc in result.locations) {
            processNativeFix(prefs, loc)
          }
        }
      }
    } else if (action == ACTION_WATCHDOG_ALARM) {
      val gapMs = if (prefs.getLong("lastFixTime", 0L) > 0L) (System.currentTimeMillis() - prefs.getLong("lastFixTime", 0L)) else -1L
      val gapSec = if (gapMs >= 0L) (gapMs / 1000L) else -1L
      appendDebugLog(prefs, "ALARM_PULSE (fixGap=\${gapSec}s, wl=\${wakeLock?.isHeld == true})")
      if (hasLocationPermission()) {
        if (gapMs < 0L || gapMs >= 8000L) {
          Handler(Looper.getMainLooper()).post {
            if (prefs.getBoolean("isTracking", false)) {
              stopFusedLocationStream()
              startFusedLocationStream(prefs)
            }
          }
        }
        try {
          fusedClient.getCurrentLocation(Priority.PRIORITY_HIGH_ACCURACY, null)
            .addOnSuccessListener { loc ->
              if (loc != null) {
                workerExecutor.execute { processNativeFix(prefs, loc) }
              }
            }
        } catch (_: Throwable) {
        }
      }
      workerExecutor.execute { flushOfflineQueueInternal(prefs) }
    } else if (action == null) {
      appendDebugLog(prefs, "START_STICKY_RESTART")
    }

    emitSnapshot(prefs)

    return START_STICKY
  }

  override fun onDestroy() {
    val prefs = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
    appendDebugLog(prefs, "SERVICE_ONDESTROY (tracking=\${prefs.getBoolean("isTracking", false)})")
    screenOffReceiver?.let { r ->
      try {
        unregisterReceiver(r)
      } catch (_: Throwable) {
      }
    }
    screenOffReceiver = null
    cancelWatchdogAlarm()
    stopFusedLocationStream()
    stopWatchdog()
    releaseCpuWakeLock(prefs)
    super.onDestroy()
  }

  private fun startAsForegroundService(prefs: android.content.SharedPreferences) {
    val busId = prefs.getString("busId", "BUS") ?: "BUS"
    val routeName = prefs.getString("routeName", "Assigned Route") ?: "Assigned Route"
    val body = "Tracking live • $routeName (screen-lock safe)"
    val notification = buildNotification("Trip Active • \${busId.replace('_', ' ')}", body)

    val fgType = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      ServiceInfo.FOREGROUND_SERVICE_TYPE_LOCATION
    } else {
      0
    }
    try {
      ServiceCompat.startForeground(this, NOTIFICATION_ID, notification, fgType)
    } catch (sec: SecurityException) {
      Log.e(TAG, "Cannot start location foreground service without permission", sec)
      appendDebugLog(prefs, "FGS_SEC_ERR: \${sec.message ?: "permission denied"}")
      prefs.edit().putBoolean("isTracking", false).putString("lastError", "Location permission required: \${sec.message}").apply()
      stopSelf()
    } catch (t: Throwable) {
      Log.e(TAG, "startForeground error", t)
      appendDebugLog(prefs, "FGS_ERR: \${t.javaClass.simpleName}: \${t.message}")
    }
  }

  private fun updateNotificationStatus(prefs: android.content.SharedPreferences) {
    val mgr = getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager ?: return
    val busId = prefs.getString("busId", "BUS") ?: "BUS"
    val speed = prefs.getInt("lastSpeedKmh", 0)
    val acc = prefs.getInt("lastAccuracy", -1)
    val count = prefs.getInt("transmitCount", 0)
    val queued = prefs.getInt("queuedCount", 0)
    val accLabel = if (acc >= 0) "±\${acc}m" else "--"
    val body = if (queued > 0) {
      "Offline — buffering ($queued pts) • $speed km/h • $accLabel"
    } else {
      "Tracking live • $speed km/h • $accLabel • $count uploads"
    }
    mgr.notify(
      NOTIFICATION_ID,
      buildNotification("Trip Active • \${busId.replace('_', ' ')}", body)
    )
  }

  private fun buildNotification(title: String, body: String): Notification {
    val mgr = getSystemService(Context.NOTIFICATION_SERVICE) as? NotificationManager
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && mgr != null) {
      if (mgr.getNotificationChannel(CHANNEL_ID) == null) {
        val ch = NotificationChannel(
          CHANNEL_ID,
          "JCE Live Bus GPS Service",
          NotificationManager.IMPORTANCE_DEFAULT
        )
        ch.description = "Maintains 3-second GPS tracking while phone screen is locked or app is switched"
        ch.lockscreenVisibility = Notification.VISIBILITY_PUBLIC
        ch.setSound(null, null)
        ch.enableVibration(false)
        mgr.createNotificationChannel(ch)
      }
    }

    val launchIntent = packageManager.getLaunchIntentForPackage(packageName)?.apply {
      flags = Intent.FLAG_ACTIVITY_SINGLE_TOP
    }
    val pendingFlags = PendingIntent.FLAG_UPDATE_CURRENT or
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) PendingIntent.FLAG_IMMUTABLE else 0
    val contentIntent = if (launchIntent != null) {
      PendingIntent.getActivity(this, 0, launchIntent, pendingFlags)
    } else null
    val iconRes = if (applicationInfo.icon != 0) applicationInfo.icon else android.R.drawable.ic_menu_mylocation

    return NotificationCompat.Builder(this, CHANNEL_ID)
      .setContentTitle(title)
      .setContentText(body)
      .setSmallIcon(iconRes)
      .setOngoing(true)
      .setSilent(true)
      .setOnlyAlertOnce(true)
      .setPriority(NotificationCompat.PRIORITY_DEFAULT)
      .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
      .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
      .setCategory(NotificationCompat.CATEGORY_SERVICE)
      .apply {
        if (contentIntent != null) setContentIntent(contentIntent)
      }
      .build()
  }

  private fun acquireCpuWakeLock(prefs: android.content.SharedPreferences? = null) {
    if (wakeLock?.isHeld != true) {
      val pm = getSystemService(Context.POWER_SERVICE) as? PowerManager ?: return
      wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "JceDriver::LiveGpsWakeLock").apply {
        setReferenceCounted(false)
        acquire()
      }
    }
    prefs?.edit()?.putBoolean("wakeLockHeld", wakeLock?.isHeld == true)?.apply()
  }

  private fun releaseCpuWakeLock(prefs: android.content.SharedPreferences? = null) {
    try {
      if (wakeLock?.isHeld == true) wakeLock?.release()
    } catch (_: Throwable) {
    }
    wakeLock = null
    prefs?.edit()?.putBoolean("wakeLockHeld", false)?.apply()
  }

  private fun sanitizeLogMessage(raw: String): String {
    return raw
      .replace(Regex("([?&]auth=)[^&\\\\s]+"), "$1[REDACTED]")
      .replace(Regex("(refresh_token=|key=)[^&\\\\s]+"), "$1[REDACTED]")
      .replace(Regex("Bearer\\\\s+[A-Za-z0-9._-]+"), "Bearer [REDACTED]")
      .replace(Regex("AIza[0-9A-Za-z_-]{20,}"), "[API_KEY]")
  }

  private fun appendDebugLog(prefs: android.content.SharedPreferences, msg: String) {
    val cleanMsg = sanitizeLogMessage(msg)
    Log.i(TAG, cleanMsg)
    try {
      val ts = SimpleDateFormat("HH:mm:ss", Locale.US).format(Date())
      val entry = "[$ts] $cleanMsg"
      val arr = JSONArray(prefs.getString("debugLogRingJson", "[]") ?: "[]")
      arr.put(entry)
      val capped = if (arr.length() > 15) {
        val next = JSONArray()
        for (i in (arr.length() - 15) until arr.length()) next.put(arr.get(i))
        next
      } else arr
      prefs.edit().putString("debugLogRingJson", capped.toString()).apply()
    } catch (_: Throwable) {
    }
  }

  private fun getLocationPendingIntent(): PendingIntent {
    val intent = Intent(this, JceDriverGpsService::class.java).apply {
      action = ACTION_LOCATION_RESULT
    }
    val flags = PendingIntent.FLAG_UPDATE_CURRENT or
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) PendingIntent.FLAG_MUTABLE else 0
    return PendingIntent.getService(this, LOCATION_PI_REQ_CODE, intent, flags)
  }

  private fun getWatchdogAlarmPendingIntent(): PendingIntent {
    val intent = Intent(this, JceDriverAlarmReceiver::class.java).apply {
      action = ACTION_WATCHDOG_ALARM
    }
    val flags = PendingIntent.FLAG_UPDATE_CURRENT or
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) PendingIntent.FLAG_IMMUTABLE else 0
    return PendingIntent.getBroadcast(this, ALARM_REQ_CODE, intent, flags)
  }

  private fun scheduleWatchdogAlarm() {
    val am = getSystemService(Context.ALARM_SERVICE) as? AlarmManager ?: return
    val pi = getWatchdogAlarmPendingIntent()
    val triggerAt = SystemClock.elapsedRealtime() + 25_000L
    try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
        am.setAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP, triggerAt, pi)
      } else {
        am.set(AlarmManager.ELAPSED_REALTIME_WAKEUP, triggerAt, pi)
      }
    } catch (_: Throwable) {
    }
  }

  private fun cancelWatchdogAlarm() {
    val am = getSystemService(Context.ALARM_SERVICE) as? AlarmManager ?: return
    try {
      am.cancel(getWatchdogAlarmPendingIntent())
    } catch (_: Throwable) {
    }
  }

  private fun hasLocationPermission(): Boolean {
    val fine = ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_FINE_LOCATION)
    val coarse = ContextCompat.checkSelfPermission(this, Manifest.permission.ACCESS_COARSE_LOCATION)
    return fine == PackageManager.PERMISSION_GRANTED || coarse == PackageManager.PERMISSION_GRANTED
  }

  private fun startFusedLocationStream(prefs: android.content.SharedPreferences? = null) {
    if (locationCallback != null) return
    if (!hasLocationPermission()) {
      Log.w(TAG, "Missing location permission for foreground GPS service.")
      prefs?.let { appendDebugLog(it, "PERM_ERR: Missing ACCESS_FINE/COARSE_LOCATION") }
      return
    }

    val thread = HandlerThread("JceDriverGpsLooper").apply { start() }
    looperThread = thread

    val request = LocationRequest.Builder(Priority.PRIORITY_HIGH_ACCURACY, 3000L)
      .setMinUpdateIntervalMillis(2500L)
      .setMaxUpdateDelayMillis(0L)
      .setMaxUpdateAgeMillis(2000L)
      .setMinUpdateDistanceMeters(0f)
      .setGranularity(Granularity.GRANULARITY_FINE)
      .setWaitForAccurateLocation(false)
      .build()

    val cb = object : LocationCallback() {
      override fun onLocationResult(result: LocationResult) {
        val list = result.locations
        if (list.isEmpty()) return
        workerExecutor.execute {
          val p = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
          for (loc in list) {
            processNativeFix(p, loc)
          }
        }
      }
    }
    locationCallback = cb

    try {
      fusedClient.requestLocationUpdates(request, cb, thread.looper)
      fusedClient.requestLocationUpdates(request, getLocationPendingIntent())
    } catch (sec: SecurityException) {
      Log.e(TAG, "SecurityException requesting location updates", sec)
      prefs?.let { appendDebugLog(it, "FUSED_SEC_ERR: \${sec.message}") }
    }

    // Dual-lock Android LocationManager GPS listener so OEM Doze cannot stall callbacks after ~5 mins
    val listener = object : LocationListener {
      override fun onLocationChanged(location: Location) {
        workerExecutor.execute {
          val p = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
          processNativeFix(p, location)
        }
      }
      @Deprecated("Deprecated in Android API 29")
      override fun onStatusChanged(provider: String?, status: Int, extras: Bundle?) {}
      override fun onProviderEnabled(provider: String) {}
      override fun onProviderDisabled(provider: String) {}
    }
    lmListener = listener
    try {
      if (locationManager?.isProviderEnabled(LocationManager.GPS_PROVIDER) == true) {
        locationManager?.requestLocationUpdates(
          LocationManager.GPS_PROVIDER,
          3000L,
          0f,
          listener,
          thread.looper
        )
      }
      prefs?.let { appendDebugLog(it, "STREAMS_ACTIVE (Fused+PI+LM)") }
    } catch (sec: SecurityException) {
      prefs?.let { appendDebugLog(it, "LM_SEC_ERR: \${sec.message}") }
    } catch (_: Throwable) {
    }
  }

  private fun stopFusedLocationStream() {
    locationCallback?.let { cb ->
      try {
        fusedClient.removeLocationUpdates(cb)
      } catch (_: Throwable) {
      }
    }
    locationCallback = null
    try {
      fusedClient.removeLocationUpdates(getLocationPendingIntent())
    } catch (_: Throwable) {
    }
    lmListener?.let { listener ->
      try {
        locationManager?.removeUpdates(listener)
      } catch (_: Throwable) {
      }
    }
    lmListener = null
    looperThread?.quitSafely()
    looperThread = null
  }

  private fun startWatchdog(prefs: android.content.SharedPreferences) {
    if (watchdogExecutor != null) return
    val exec = Executors.newSingleThreadScheduledExecutor()
    watchdogExecutor = exec
    exec.scheduleAtFixedRate({
      try {
        if (!prefs.getBoolean("isTracking", false)) return@scheduleAtFixedRate
        if (!hasLocationPermission()) return@scheduleAtFixedRate

        // Ensure WakeLock stays active for full trip even across OEM power transitions
        acquireCpuWakeLock(prefs)

        val now = System.currentTimeMillis()
        // Periodically refresh dynamic rush driving settings & flush queued offline fixes
        if (now - prefs.getLong("lastRushFetchMs", 0L) >= 60_000L) {
          workerExecutor.execute { refreshRushSettingsRest(prefs) }
        }
        if (prefs.getInt("queuedCount", 0) > 0) {
          workerExecutor.execute { flushOfflineQueueInternal(prefs) }
        }

        val lastFix = prefs.getLong("lastFixTime", 0L)
        val gapMs = now - lastFix
        if (lastFix > 0L && gapMs >= 15_000L) {
          appendDebugLog(prefs, "STREAM_RESTART (fixGap=\${gapMs / 1000}s)")
          Handler(Looper.getMainLooper()).post {
            if (prefs.getBoolean("isTracking", false)) {
              stopFusedLocationStream()
              startFusedLocationStream(prefs)
            }
          }
        }
        if (gapMs < 3500L) return@scheduleAtFixedRate

        fusedClient.getCurrentLocation(Priority.PRIORITY_HIGH_ACCURACY, null)
          .addOnSuccessListener { loc ->
            if (loc != null) {
              workerExecutor.execute {
                processNativeFix(prefs, loc)
              }
            }
          }
      } catch (_: Throwable) {
      }
    }, 3500L, 3200L, TimeUnit.MILLISECONDS)
  }

  private fun stopWatchdog() {
    watchdogExecutor?.shutdownNow()
    watchdogExecutor = null
  }

  private fun processNativeFix(prefs: android.content.SharedPreferences, loc: Location) {
    if (!prefs.getBoolean("isTracking", false)) return
    val busId = prefs.getString("busId", "") ?: ""
    if (busId.isEmpty()) return

    var lat = loc.latitude
    var lng = loc.longitude
    if (lat.isNaN() || lng.isNaN() || (lat == 0.0 && lng == 0.0) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      return
    }

    val rawAcc = if (loc.hasAccuracy()) loc.accuracy.toDouble() else 999.0
    val rawSpeedMs = if (loc.hasSpeed()) max(0.0, loc.speed.toDouble()) else 0.0
    val rawHeading = if (loc.hasBearing() && rawSpeedMs >= 1.2) loc.bearing.toDouble() else -1.0
    val fixTs = max(System.currentTimeMillis(), prefs.getLong("lastFixTime", 0L) + 1L)

    val hasLast = prefs.getBoolean("hasLastPosition", false)
    val lastLat = prefs.getString("lastLatitudeStr", null)?.toDoubleOrNull() ?: 0.0
    val lastLng = prefs.getString("lastLongitudeStr", null)?.toDoubleOrNull() ?: 0.0
    val lastAcc = prefs.getInt("lastAccuracy", -1)
    val lastHeading = prefs.getInt("lastHeading", -1)
    val transmitCount = prefs.getInt("transmitCount", 0)
    val lastTransmit = prefs.getLong("lastTransmitTime", 0L)
    val indoorTest = prefs.getBoolean("indoorTestMode", false)

    // Stabilize stationary drift & heading
    var finalSpeedMs = rawSpeedMs
    var finalHeading = if (rawHeading >= 0) ((rawHeading.roundToInt() % 360) + 360) % 360 else lastHeading
    if (hasLast) {
      val dist = haversineMeters(lastLat, lastLng, lat, lng)
      val anchorRadius = max(4.0, min(12.0, rawAcc * 0.4))
      val sharper = lastAcc > 0 && rawAcc <= lastAcc * 0.7
      if (rawSpeedMs < 0.8 && dist < anchorRadius && !sharper) {
        lat = lastLat
        lng = lastLng
        finalSpeedMs = 0.0
      } else {
        if (rawAcc > 25.0 && dist < 50.0) {
          lat = lastLat * 0.25 + lat * 0.75
          lng = lastLng * 0.25 + lng * 0.75
        }
        if (rawHeading < 0) {
          val bearing = computeBearing(lastLat, lastLng, lat, lng, 2.0)
          if (bearing >= 0) finalHeading = bearing
        }
      }
    }

    val speedKmh = (finalSpeedMs * 3.6).roundToInt()
    val prevSpeedKmh = prefs.getInt("prevSpeedKmh", -1)
    val prevFixTime = prefs.getLong("prevFixTime", 0L)
    val maxSpeed = max(prefs.getInt("maxTripSpeedKmh", 0), speedKmh)
    val accRounded = rawAcc.roundToInt()

    // Always update HUD telemetry immediately
    prefs.edit()
      .putLong("lastFixTime", fixTs)
      .putInt("lastAccuracy", accRounded)
      .putInt("lastSpeedKmh", speedKmh)
      .putInt("prevSpeedKmh", speedKmh)
      .putLong("prevFixTime", fixTs)
      .putInt("maxTripSpeedKmh", maxSpeed)
      .putString("lastLatitudeStr", lat.toString())
      .putString("lastLongitudeStr", lng.toString())
      .putBoolean("hasLastPosition", true)
      .putInt("lastHeading", finalHeading)
      .apply()

    // Evaluate Rush Driving / Harsh Delta even while screen is locked
    evaluateAndReportRushDriving(prefs, busId, lat, lng, speedKmh, prevSpeedKmh, prevFixTime, fixTs)

    val maxAccThreshold = if (indoorTest) MAX_ACCURACY_TEST_M else MAX_ACCURACY_PROD_M
    if (rawAcc > maxAccThreshold) {
      val prevWarn = prefs.getLong("lastAccWarnMs", 0L)
      if (fixTs - prevWarn >= 30_000L) {
        prefs.edit().putLong("lastAccWarnMs", fixTs).apply()
        appendDebugLog(prefs, "SKIP_ACCURACY: \${accRounded}m > \${maxAccThreshold.toInt()}m")
      }
      prefs.edit().putString("transmissionState", "WAITING_ACCURACY").apply()
      emitSnapshot(prefs)
      return
    }

    val timeElapsed = fixTs - lastTransmit
    if (transmitCount > 0 && timeElapsed < MIN_UPDATE_INTERVAL_MS) {
      emitSnapshot(prefs)
      return
    }

    val distDelta = if (transmitCount > 0 && hasLast) haversineMeters(lastLat, lastLng, lat, lng) else 0.0
    if (transmitCount > 0 && hasLast && timeElapsed > 0L && timeElapsed < 60_000L && distDelta > 150.0) {
      val impliedKmh = (distDelta / (timeElapsed / 1000.0)) * 3.6
      if (impliedKmh > MAX_PLAUSIBLE_SPEED_KMH) {
        emitSnapshot(prefs)
        return
      }
    }

    val shouldTransmit = transmitCount == 0 || distDelta >= DISTANCE_DELTA_MIN_M || timeElapsed >= HEARTBEAT_INTERVAL_MS
    if (!shouldTransmit) {
      emitSnapshot(prefs)
      return
    }

    val stepKm = if (distDelta > 0.0 && distDelta < 2000.0) distDelta / 1000.0 else 0.0
    val driverUid = prefs.getString("driverUid", "") ?: ""
    val driverEmail = prefs.getString("driverEmail", "") ?: ""
    val routeName = prefs.getString("routeName", "") ?: ""

    val payload = JSONObject().apply {
      put("busId", busId)
      if (routeName.isNotEmpty()) put("route", routeName)
      put("latitude", Math.round(lat * 1_000_000.0) / 1_000_000.0)
      put("longitude", Math.round(lng * 1_000_000.0) / 1_000_000.0)
      put("accuracy", accRounded)
      put("speed", min(150, max(0, speedKmh)))
      if (finalHeading >= 0) put("heading", finalHeading) else put("heading", JSONObject.NULL)
      put("timestamp", fixTs)
      put("status", "live")
      put("active", true)
      if (driverUid.isNotEmpty()) put("driverUid", driverUid)
      put("driverEmail", driverEmail)
      put("indoorTest", indoorTest)
      put("isOfflineSync", false)
    }

    // Flush any queued offline points first
    flushOfflineQueueInternal(prefs)

    val uploadOk = patchBusTelemetryRest(prefs, busId, payload)
    val prevDistKm = prefs.getFloat("totalTripDistanceKm", 0f).toDouble()
    val nextDistKm = ((prevDistKm + stepKm) * 1000.0).roundToInt() / 1000.0

    if (uploadOk) {
      val prevCount = prefs.getInt("transmitCount", 0)
      if (prevCount == 0 || prevCount % 25 == 0) {
        appendDebugLog(prefs, "UPLOAD_OK (#\${prevCount + 1}, speed=\${speedKmh}kmh)")
      }
      prefs.edit()
        .putLong("lastTransmitTime", fixTs)
        .putInt("transmitCount", prevCount + 1)
        .putFloat("totalTripDistanceKm", nextDistKm.toFloat())
        .putString("transmissionState", "TRANSMITTING")
        .putString("lastError", null)
        .apply()
    } else {
      enqueueOfflinePoint(prefs, payload)
      val qLen = prefs.getInt("queuedCount", 1)
      val existingErr = prefs.getString("lastError", null)
      val preservedErr = if (!existingErr.isNullOrEmpty()) existingErr else "Offline — buffered $qLen point(s)"
      // Do NOT update lastTransmitTime on failure so Cockpit accurately reflects last real server upload
      prefs.edit()
        .putFloat("totalTripDistanceKm", nextDistKm.toFloat())
        .putString("transmissionState", "QUEUED_OFFLINE")
        .putString("lastError", preservedErr)
        .apply()
    }

    updateNotificationStatus(prefs)
    emitSnapshot(prefs)
  }

  private fun enqueueOfflinePoint(prefs: android.content.SharedPreferences, pt: JSONObject) {
    try {
      val arr = JSONArray(prefs.getString("offlineQueueJson", "[]") ?: "[]")
      arr.put(pt)
      // Cap at latest 500 points
      val trimmed = if (arr.length() > 500) {
        val next = JSONArray()
        for (i in (arr.length() - 500) until arr.length()) next.put(arr.get(i))
        next
      } else arr
      prefs.edit()
        .putString("offlineQueueJson", trimmed.toString())
        .putInt("queuedCount", trimmed.length())
        .apply()
    } catch (_: Throwable) {
    }
  }

  private fun flushOfflineQueueInternal(prefs: android.content.SharedPreferences) {
    val busId = prefs.getString("busId", "") ?: ""
    if (busId.isEmpty()) return
    try {
      val arr = JSONArray(prefs.getString("offlineQueueJson", "[]") ?: "[]")
      if (arr.length() == 0) return
      val latest = arr.getJSONObject(arr.length() - 1)
      latest.put("isOfflineSync", true)
      if (patchBusTelemetryRest(prefs, busId, latest)) {
        prefs.edit()
          .putString("offlineQueueJson", "[]")
          .putInt("queuedCount", 0)
          .putInt("transmitCount", prefs.getInt("transmitCount", 0) + arr.length())
          .putString("lastError", null)
          .apply()
      }
    } catch (_: Throwable) {
    }
  }

  private fun performStopAndCleanup(prefs: android.content.SharedPreferences) {
    prefs.edit().putBoolean("isTracking", false).apply()
    flushOfflineQueueInternal(prefs)

    val busId = prefs.getString("busId", "") ?: ""
    val hasLast = prefs.getBoolean("hasLastPosition", false)
    val lat = if (hasLast) (prefs.getString("lastLatitudeStr", null)?.toDoubleOrNull() ?: 15.796169) else 15.796169
    val lng = if (hasLast) (prefs.getString("lastLongitudeStr", null)?.toDoubleOrNull() ?: 74.473989) else 74.473989

    if (busId.isNotEmpty()) {
      val offlinePayload = JSONObject().apply {
        put("busId", busId)
        put("latitude", Math.round(lat * 1_000_000.0) / 1_000_000.0)
        put("longitude", Math.round(lng * 1_000_000.0) / 1_000_000.0)
        put("timestamp", System.currentTimeMillis())
        put("status", "offline")
        put("active", false)
        val driverUid = prefs.getString("driverUid", "") ?: ""
        if (driverUid.isNotEmpty()) put("driverUid", driverUid)
      }
      patchBusTelemetryRest(prefs, busId, offlinePayload)
    }

    prefs.edit().putString("transmissionState", "STOPPED").apply()
    emitSnapshot(prefs)
  }

  private fun ensureFreshIdToken(prefs: android.content.SharedPreferences, forceRefresh: Boolean = false): String? {
    val currentToken = prefs.getString("idToken", "") ?: ""
    val expiryMs = prefs.getLong("tokenExpiryMs", 0L)
    if (!forceRefresh && currentToken.isNotEmpty() && System.currentTimeMillis() < expiryMs - 120_000L) {
      return currentToken
    }

    val refreshToken = prefs.getString("refreshToken", "") ?: ""
    val apiKey = prefs.getString("apiKey", "") ?: ""
    if (refreshToken.isEmpty() || apiKey.isEmpty()) {
      return if (currentToken.isNotEmpty()) currentToken else null
    }

    var conn: HttpURLConnection? = null
    try {
      val encodedKey = URLEncoder.encode(apiKey, "UTF-8")
      val url = URL("https://securetoken.googleapis.com/v1/token?key=$encodedKey")
      conn = (url.openConnection() as HttpURLConnection).apply {
        requestMethod = "POST"
        connectTimeout = 5000
        readTimeout = 5000
        doOutput = true
        setRequestProperty("Content-Type", "application/x-www-form-urlencoded")
      }
      val encodedRefresh = URLEncoder.encode(refreshToken, "UTF-8")
      val body = "grant_type=refresh_token&refresh_token=$encodedRefresh"
      OutputStreamWriter(conn.outputStream, Charsets.UTF_8).use { it.write(body) }

      val code = conn.responseCode
      if (code in 200..299) {
        val respText = conn.inputStream.bufferedReader().use { it.readText() }
        val json = JSONObject(respText)
        val nextId = json.optString("id_token", "")
        val nextRefresh = json.optString("refresh_token", refreshToken)
        val expiresSec = json.optString("expires_in", "3600").toLongOrNull() ?: 3600L
        if (nextId.isNotEmpty()) {
          prefs.edit()
            .putString("idToken", nextId)
            .putString("refreshToken", nextRefresh)
            .putLong("tokenExpiryMs", System.currentTimeMillis() + expiresSec * 1000L)
            .apply()
          appendDebugLog(prefs, "TOKEN_REFRESH_OK")
          return nextId
        }
      } else {
        val errTxt = try { conn.errorStream?.bufferedReader()?.use { it.readText() } ?: "" } catch (_: Throwable) { "" }
        val msg = sanitizeLogMessage("TOKEN_REFRESH_ERR HTTP $code: \${errTxt.take(90)}")
        appendDebugLog(prefs, msg)
        prefs.edit().putString("lastError", msg).putInt("lastHttpCode", code).apply()
      }
    } catch (e: Throwable) {
      val ioMsg = sanitizeLogMessage("TOKEN_REFRESH_IO: \${e.javaClass.simpleName}: \${e.message}")
      Log.w(TAG, ioMsg)
      appendDebugLog(prefs, ioMsg)
    } finally {
      conn?.disconnect()
    }
    return if (currentToken.isNotEmpty()) currentToken else null
  }

  private fun patchBusTelemetryRest(
    prefs: android.content.SharedPreferences,
    busId: String,
    payload: JSONObject,
    retriedAuth: Boolean = false
  ): Boolean {
    val dbUrl = (prefs.getString("databaseUrl", "") ?: "").trimEnd('/')
    if (dbUrl.isEmpty()) return false

    val token = ensureFreshIdToken(prefs, forceRefresh = retriedAuth)
    val authQuery = if (!token.isNullOrEmpty()) "?auth=" + URLEncoder.encode(token, "UTF-8") else ""
    var conn: HttpURLConnection? = null
    try {
      val url = URL("$dbUrl/buses/$busId.json$authQuery")
      conn = (url.openConnection() as HttpURLConnection).apply {
        requestMethod = "POST"
        connectTimeout = 6000
        readTimeout = 6000
        doOutput = true
        setRequestProperty("X-HTTP-Method-Override", "PATCH")
        setRequestProperty("Content-Type", "application/json; charset=UTF-8")
      }
      OutputStreamWriter(conn.outputStream, Charsets.UTF_8).use {
        it.write(payload.toString())
      }
      val code = conn.responseCode
      prefs.edit().putInt("lastHttpCode", code).apply()
      if (code in 200..299) {
        return true
      }
      val errSnippet = try { conn.errorStream?.bufferedReader()?.use { it.readText() } ?: "" } catch (_: Throwable) { "" }
      if ((code == 401 || code == 403) && !retriedAuth) {
        appendDebugLog(prefs, "HTTP $code -> refreshing ID token")
        conn.disconnect()
        return patchBusTelemetryRest(prefs, busId, payload, retriedAuth = true)
      }
      val errMsg = sanitizeLogMessage("Firebase HTTP $code\${if (errSnippet.isNotEmpty()) ": \${errSnippet.take(80)}" else ""}")
      appendDebugLog(prefs, "UPLOAD_ERR: $errMsg")
      prefs.edit().putString("lastError", errMsg).apply()
      return false
    } catch (e: Throwable) {
      val ioMsg = sanitizeLogMessage("\${e.javaClass.simpleName}: \${e.message ?: "Network unreachable"}")
      appendDebugLog(prefs, "UPLOAD_IO_ERR: $ioMsg")
      prefs.edit().putString("lastError", ioMsg).apply()
      return false
    } finally {
      conn?.disconnect()
    }
  }

  private fun refreshRushSettingsRest(prefs: android.content.SharedPreferences) {
    val dbUrl = (prefs.getString("databaseUrl", "") ?: "").trimEnd('/')
    if (dbUrl.isEmpty()) return
    val token = ensureFreshIdToken(prefs) ?: return
    prefs.edit().putLong("lastRushFetchMs", System.currentTimeMillis()).apply()
    var conn: HttpURLConnection? = null
    try {
      val authQuery = "?auth=" + URLEncoder.encode(token, "UTF-8")
      val url = URL("$dbUrl/settings/rushDriving.json$authQuery")
      conn = (url.openConnection() as HttpURLConnection).apply {
        requestMethod = "GET"
        connectTimeout = 4000
        readTimeout = 4000
      }
      if (conn.responseCode in 200..299) {
        val txt = conn.inputStream.bufferedReader().use { it.readText() }
        if (txt != "null" && txt.startsWith("{")) {
          val obj = JSONObject(txt)
          prefs.edit()
            .putBoolean("rushEnabled", obj.optBoolean("enabled", true))
            .putInt("rushLimitKmh", obj.optInt("speedLimitKmh", 60))
            .putInt("rushCooldownSec", obj.optInt("cooldownSeconds", 60))
            .putInt("rushAccelDeltaKmh", obj.optInt("suddenAccelThresholdKmh", 25))
            .putInt("rushBrakeDeltaKmh", obj.optInt("harshBrakeThresholdKmh", 25))
            .apply()
        }
      }
    } catch (_: Throwable) {
    } finally {
      conn?.disconnect()
    }
  }

  private fun evaluateAndReportRushDriving(
    prefs: android.content.SharedPreferences,
    busId: String,
    lat: Double,
    lng: Double,
    speedKmh: Int,
    prevSpeedKmh: Int,
    prevFixTime: Long,
    fixTs: Long
  ) {
    if (!prefs.getBoolean("rushEnabled", true)) return
    val limitKmh = prefs.getInt("rushLimitKmh", 60)
    val cooldownMs = max(10, prefs.getInt("rushCooldownSec", 60)) * 1000L
    val lastAlertMs = prefs.getLong("lastRushAlertMs", 0L)
    if (lastAlertMs > 0L && (fixTs - lastAlertMs) < cooldownMs) return

    var alertType: String? = null
    if (speedKmh > limitKmh) {
      alertType = "overspeed"
    } else if (prevSpeedKmh >= 0 && prevFixTime > 0L) {
      val elapsedSec = (fixTs - prevFixTime) / 1000.0
      if (elapsedSec in 0.5..6.0) {
        val delta = speedKmh - prevSpeedKmh
        val accelLimit = prefs.getInt("rushAccelDeltaKmh", 25)
        val brakeLimit = prefs.getInt("rushBrakeDeltaKmh", 25)
        if (accelLimit > 0 && delta >= accelLimit) {
          alertType = "sudden_accel"
        } else if (brakeLimit > 0 && delta <= -brakeLimit) {
          alertType = "harsh_brake"
        }
      }
    }
    if (alertType == null) return

    prefs.edit().putLong("lastRushAlertMs", fixTs).apply()
    val dbUrl = (prefs.getString("databaseUrl", "") ?: "").trimEnd('/')
    if (dbUrl.isEmpty()) return
    val token = ensureFreshIdToken(prefs) ?: return

    val alertId = "\${busId}_\${fixTs}"
    val alertPayload = JSONObject().apply {
      put("busId", busId)
      put("driverUid", prefs.getString("driverUid", "") ?: "")
      put("driverName", prefs.getString("driverName", "Driver") ?: "Driver")
      put("routeName", prefs.getString("routeName", "") ?: "")
      put("speedKmh", min(150, max(0, speedKmh)))
      put("limitKmh", min(200, max(10, limitKmh)))
      put("alertType", alertType)
      put("lat", Math.round(lat * 1_000_000.0) / 1_000_000.0)
      put("lng", Math.round(lng * 1_000_000.0) / 1_000_000.0)
      put("timestamp", fixTs)
      put("status", "unread")
    }

    var conn: HttpURLConnection? = null
    try {
      val authQuery = "?auth=" + URLEncoder.encode(token, "UTF-8")
      val url = URL("$dbUrl/alerts/rushDriving/$alertId.json$authQuery")
      conn = (url.openConnection() as HttpURLConnection).apply {
        requestMethod = "PUT"
        connectTimeout = 4000
        readTimeout = 4000
        doOutput = true
        setRequestProperty("Content-Type", "application/json; charset=UTF-8")
      }
      OutputStreamWriter(conn.outputStream, Charsets.UTF_8).use {
        it.write(alertPayload.toString())
      }
      conn.responseCode
    } catch (_: Throwable) {
    } finally {
      conn?.disconnect()
    }
  }

  private fun emitSnapshot(prefs: android.content.SharedPreferences) {
    snapshotListener?.invoke(buildSnapshotObj(prefs).toString())
  }

  private fun haversineMeters(lat1: Double, lon1: Double, lat2: Double, lon2: Double): Double {
    val r = 6371000.0
    val phi1 = Math.toRadians(lat1)
    val phi2 = Math.toRadians(lat2)
    val dPhi = Math.toRadians(lat2 - lat1)
    val dLambda = Math.toRadians(lon2 - lon1)
    val a = sin(dPhi / 2) * sin(dPhi / 2) +
      cos(phi1) * cos(phi2) * sin(dLambda / 2) * sin(dLambda / 2)
    val c = 2 * atan2(sqrt(a), sqrt(1.0 - a))
    return r * c
  }

  private fun computeBearing(
    lat1: Double,
    lon1: Double,
    lat2: Double,
    lon2: Double,
    minDistM: Double
  ): Int {
    if (haversineMeters(lat1, lon1, lat2, lon2) < minDistM) return -1
    val phi1 = Math.toRadians(lat1)
    val phi2 = Math.toRadians(lat2)
    val dLon = Math.toRadians(lon2 - lon1)
    val y = sin(dLon) * cos(phi2)
    val x = cos(phi1) * sin(phi2) - sin(phi1) * cos(phi2) * cos(dLon)
    val deg = Math.toDegrees(atan2(y, x)).roundToInt()
    return (deg + 360) % 360
  }
}
`;
}

function buildModuleKotlin(pkgName) {
  return `package ${pkgName}.gps

import android.Manifest
import android.app.Activity
import android.content.Context
import android.content.Intent
import android.content.IntentSender
import android.content.pm.PackageManager
import android.location.LocationManager
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.provider.Settings
import androidx.core.content.ContextCompat
import com.facebook.react.bridge.ActivityEventListener
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableMap
import com.facebook.react.bridge.WritableMap
import com.facebook.react.modules.core.DeviceEventManagerModule
import com.google.android.gms.common.api.ApiException
import com.google.android.gms.common.api.ResolvableApiException
import com.google.android.gms.location.LocationRequest
import com.google.android.gms.location.LocationServices
import com.google.android.gms.location.LocationSettingsRequest
import com.google.android.gms.location.LocationSettingsStatusCodes
import com.google.android.gms.location.Priority
import org.json.JSONObject

class JceDriverGpsModule(private val reactContext: ReactApplicationContext) :
  ReactContextBaseJavaModule(reactContext), ActivityEventListener {

  companion object {
    private const val REQUEST_CODE_ENABLE_LOCATION = 84024
  }

  private var pendingLocationPromptPromise: Promise? = null

  override fun getName(): String = "JceDriverGps"

  override fun initialize() {
    super.initialize()
    reactContext.addActivityEventListener(this)
    JceDriverGpsService.snapshotListener = { jsonString ->
      if (reactContext.hasActiveReactInstance()) {
        try {
          val map = jsonToWritableMap(JSONObject(jsonString))
          reactContext
            .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
            .emit("JceDriverGpsSnapshot", map)
        } catch (_: Throwable) {
        }
      }
    }
  }

  override fun invalidate() {
    reactContext.removeActivityEventListener(this)
    pendingLocationPromptPromise = null
    JceDriverGpsService.snapshotListener = null
    super.invalidate()
  }

  override fun onActivityResult(
    activity: Activity,
    requestCode: Int,
    resultCode: Int,
    data: Intent?
  ) {
    if (requestCode == REQUEST_CODE_ENABLE_LOCATION) {
      val pending = pendingLocationPromptPromise
      pendingLocationPromptPromise = null
      pending?.resolve(resultCode == Activity.RESULT_OK)
    }
  }

  override fun onNewIntent(intent: Intent) {
    // Required by ActivityEventListener
  }

  @ReactMethod
  fun ensureDeviceLocationEnabled(promise: Promise) {
    val fine = ContextCompat.checkSelfPermission(reactContext, Manifest.permission.ACCESS_FINE_LOCATION)
    val coarse = ContextCompat.checkSelfPermission(reactContext, Manifest.permission.ACCESS_COARSE_LOCATION)
    if (fine != PackageManager.PERMISSION_GRANTED && coarse != PackageManager.PERMISSION_GRANTED) {
      promise.resolve(false)
      return
    }

    val activity = reactContext.currentActivity
    if (activity == null) {
      val lm = reactContext.getSystemService(Context.LOCATION_SERVICE) as? LocationManager
      val gpsOn = try { lm?.isProviderEnabled(LocationManager.GPS_PROVIDER) == true } catch (_: Throwable) { false }
      val netOn = try { lm?.isProviderEnabled(LocationManager.NETWORK_PROVIDER) == true } catch (_: Throwable) { false }
      if (!gpsOn && !netOn) {
        try {
          reactContext.startActivity(
            Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
          )
        } catch (_: Throwable) {
        }
        promise.resolve(false)
      } else {
        promise.resolve(true)
      }
      return
    }

    val request = LocationRequest.Builder(Priority.PRIORITY_HIGH_ACCURACY, 3000L).build()
    val settingsReq = LocationSettingsRequest.Builder()
      .addLocationRequest(request)
      .setAlwaysShow(true)
      .build()

    LocationServices.getSettingsClient(activity)
      .checkLocationSettings(settingsReq)
      .addOnSuccessListener {
        val lm = reactContext.getSystemService(Context.LOCATION_SERVICE) as? LocationManager
        val gpsOn = try { lm?.isProviderEnabled(LocationManager.GPS_PROVIDER) == true } catch (_: Throwable) { false }
        val netOn = try { lm?.isProviderEnabled(LocationManager.NETWORK_PROVIDER) == true } catch (_: Throwable) { false }
        if (gpsOn || netOn) {
          promise.resolve(true)
        } else {
          try {
            activity.startActivity(Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS))
          } catch (_: Throwable) {
          }
          promise.resolve(false)
        }
      }
      .addOnFailureListener { exc ->
        if (exc is ResolvableApiException) {
          try {
            pendingLocationPromptPromise?.resolve(false)
            pendingLocationPromptPromise = promise
            exc.startResolutionForResult(activity, REQUEST_CODE_ENABLE_LOCATION)
          } catch (_: IntentSender.SendIntentException) {
            pendingLocationPromptPromise = null
            try {
              activity.startActivity(Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS))
            } catch (_: Throwable) {
            }
            promise.resolve(false)
          }
        } else {
          val statusCode = (exc as? ApiException)?.statusCode
          if (statusCode == LocationSettingsStatusCodes.SETTINGS_CHANGE_UNAVAILABLE) {
            try {
              activity.startActivity(Intent(Settings.ACTION_LOCATION_SOURCE_SETTINGS))
            } catch (_: Throwable) {
            }
          }
          promise.resolve(false)
        }
      }
  }

  @ReactMethod
  fun addListener(eventName: String) {
    // Required for RN EventEmitter
  }

  @ReactMethod
  fun removeListeners(count: Int) {
    // Required for RN EventEmitter
  }

  @ReactMethod
  fun startTracking(config: ReadableMap, promise: Promise) {
    try {
      val intent = Intent(reactContext, JceDriverGpsService::class.java).apply {
        action = JceDriverGpsService.ACTION_START
        putExtra("busId", config.getString("busId") ?: "")
        putExtra("tripId", config.getString("tripId") ?: "")
        putExtra("routeName", config.getString("routeName") ?: "Assigned Route")
        putExtra("driverUid", config.getString("driverUid") ?: "")
        putExtra("driverName", if (config.hasKey("driverName")) config.getString("driverName") ?: "Driver" else "Driver")
        putExtra("driverEmail", config.getString("driverEmail") ?: "")
        putExtra(
          "indoorTestMode",
          if (config.hasKey("indoorTestMode")) config.getBoolean("indoorTestMode") else false
        )
        putExtra("rushEnabled", if (config.hasKey("rushEnabled")) config.getBoolean("rushEnabled") else true)
        putExtra("rushLimitKmh", if (config.hasKey("rushLimitKmh")) config.getInt("rushLimitKmh") else 60)
        putExtra("rushCooldownSec", if (config.hasKey("rushCooldownSec")) config.getInt("rushCooldownSec") else 60)
        putExtra("rushAccelDeltaKmh", if (config.hasKey("rushAccelDeltaKmh")) config.getInt("rushAccelDeltaKmh") else 25)
        putExtra("rushBrakeDeltaKmh", if (config.hasKey("rushBrakeDeltaKmh")) config.getInt("rushBrakeDeltaKmh") else 25)
        putExtra("databaseUrl", config.getString("databaseUrl") ?: "")
        putExtra("apiKey", config.getString("apiKey") ?: "")
        putExtra("idToken", config.getString("idToken") ?: "")
        putExtra("refreshToken", config.getString("refreshToken") ?: "")
      }
      ContextCompat.startForegroundService(reactContext, intent)
      promise.resolve(true)
    } catch (e: Throwable) {
      promise.reject("GPS_START_ERR", e.message, e)
    }
  }

  @ReactMethod
  fun stopTracking(promise: Promise) {
    try {
      val intent = Intent(reactContext, JceDriverGpsService::class.java).apply {
        action = JceDriverGpsService.ACTION_STOP
      }
      reactContext.startService(intent)
      promise.resolve(jsonToWritableMap(JSONObject(JceDriverGpsService.readSnapshotJson(reactContext))))
    } catch (e: Throwable) {
      promise.reject("GPS_STOP_ERR", e.message, e)
    }
  }

  @ReactMethod
  fun updateOptions(options: ReadableMap, promise: Promise) {
    try {
      val intent = Intent(reactContext, JceDriverGpsService::class.java).apply {
        action = JceDriverGpsService.ACTION_UPDATE_OPTIONS
        if (options.hasKey("indoorTestMode")) {
          putExtra("indoorTestMode", options.getBoolean("indoorTestMode"))
        }
        if (options.hasKey("idToken")) {
          putExtra("idToken", options.getString("idToken") ?: "")
        }
        if (options.hasKey("refreshToken")) {
          putExtra("refreshToken", options.getString("refreshToken") ?: "")
        }
        if (options.hasKey("rushEnabled")) {
          putExtra("rushEnabled", options.getBoolean("rushEnabled"))
        }
        if (options.hasKey("rushLimitKmh")) {
          putExtra("rushLimitKmh", options.getInt("rushLimitKmh"))
        }
        if (options.hasKey("rushCooldownSec")) {
          putExtra("rushCooldownSec", options.getInt("rushCooldownSec"))
        }
        if (options.hasKey("rushAccelDeltaKmh")) {
          putExtra("rushAccelDeltaKmh", options.getInt("rushAccelDeltaKmh"))
        }
        if (options.hasKey("rushBrakeDeltaKmh")) {
          putExtra("rushBrakeDeltaKmh", options.getInt("rushBrakeDeltaKmh"))
        }
      }
      reactContext.startService(intent)
      promise.resolve(true)
    } catch (e: Throwable) {
      promise.reject("GPS_OPT_ERR", e.message, e)
    }
  }

  @ReactMethod
  fun flushOfflineQueue(promise: Promise) {
    try {
      val intent = Intent(reactContext, JceDriverGpsService::class.java).apply {
        action = JceDriverGpsService.ACTION_FLUSH
      }
      reactContext.startService(intent)
      promise.resolve(true)
    } catch (e: Throwable) {
      promise.reject("GPS_FLUSH_ERR", e.message, e)
    }
  }

  @ReactMethod
  fun getSnapshot(promise: Promise) {
    try {
      val json = JceDriverGpsService.readSnapshotJson(reactContext)
      promise.resolve(jsonToWritableMap(JSONObject(json)))
    } catch (e: Throwable) {
      promise.reject("GPS_SNAP_ERR", e.message, e)
    }
  }

  @ReactMethod
  fun isIgnoringBatteryOptimizations(promise: Promise) {
    try {
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) {
        promise.resolve(true)
        return
      }
      val pm = reactContext.getSystemService(Context.POWER_SERVICE) as? PowerManager
      val ignoring = pm?.isIgnoringBatteryOptimizations(reactContext.packageName) ?: true
      promise.resolve(ignoring)
    } catch (e: Throwable) {
      promise.resolve(false)
    }
  }

  @ReactMethod
  fun requestIgnoreBatteryOptimizations(promise: Promise) {
    try {
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.M) {
        promise.resolve(true)
        return
      }
      val intent = Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS).apply {
        data = Uri.parse("package:\${reactContext.packageName}")
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      }
      reactContext.startActivity(intent)
      promise.resolve(true)
    } catch (e: Throwable) {
      try {
        val fallback = Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS).apply {
          addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        reactContext.startActivity(fallback)
        promise.resolve(true)
      } catch (inner: Throwable) {
        promise.reject("BATTERY_OPT_ERR", inner.message, inner)
      }
    }
  }

  private fun jsonToWritableMap(json: JSONObject): WritableMap {
    val map = Arguments.createMap()
    val keys = json.keys()
    while (keys.hasNext()) {
      val key = keys.next()
      val v = json.opt(key)
      when (v) {
        null, JSONObject.NULL -> map.putNull(key)
        is Boolean -> map.putBoolean(key, v)
        is Int -> map.putInt(key, v)
        is Long -> map.putDouble(key, v.toDouble())
        is Double -> map.putDouble(key, v)
        is Float -> map.putDouble(key, v.toDouble())
        else -> map.putString(key, v.toString())
      }
    }
    return map
  }
}
`;
}

function buildAlarmReceiverKotlin(pkgName) {
  return `package ${pkgName}.gps

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.PowerManager
import androidx.core.content.ContextCompat

class JceDriverAlarmReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent?) {
    if (intent?.action != JceDriverGpsService.ACTION_WATCHDOG_ALARM) return
    val prefs = context.getSharedPreferences(JceDriverGpsService.PREFS_NAME, Context.MODE_PRIVATE)
    if (!prefs.getBoolean("isTracking", false)) return

    try {
      val pm = context.getSystemService(Context.POWER_SERVICE) as? PowerManager
      val bridgeLock = pm?.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "JceDriver::AlarmBridgeLock")
      bridgeLock?.setReferenceCounted(false)
      bridgeLock?.acquire(10_000L)
    } catch (_: Throwable) {
    }

    try {
      val svcIntent = Intent(context, JceDriverGpsService::class.java).apply {
        action = JceDriverGpsService.ACTION_WATCHDOG_ALARM
      }
      ContextCompat.startForegroundService(context, svcIntent)
    } catch (_: Throwable) {
    }
  }
}
`;
}

function buildPackageKotlin(pkgName) {
  return `package ${pkgName}.gps

import com.facebook.react.ReactPackage
import com.facebook.react.bridge.NativeModule
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.uimanager.ViewManager

class JceDriverGpsPackage : ReactPackage {
  override fun createNativeModules(reactContext: ReactApplicationContext): List<NativeModule> =
    listOf(JceDriverGpsModule(reactContext))

  override fun createViewManagers(reactContext: ReactApplicationContext): List<ViewManager<*, *>> =
    emptyList()
}
`;
}

/**
 * Generates and registers a native Android Foreground Location Service
 * (`JceDriverGpsService`) that maintains 3-second FusedLocation updates and
 * stateless HTTPS Firebase uploads even when the screen is locked or app is backgrounded.
 */
function withDriverNativeGpsService(config) {
  const pkgName = config.android?.package || 'com.jce.bustracker.driver';

  config = withAndroidManifest(config, (mod) => {
    const manifest = mod.modResults.manifest;

    manifest['uses-permission'] = manifest['uses-permission'] || [];
    const requiredPerms = [
      'android.permission.INTERNET',
      'android.permission.ACCESS_NETWORK_STATE',
      'android.permission.ACCESS_COARSE_LOCATION',
      'android.permission.ACCESS_FINE_LOCATION',
      'android.permission.ACCESS_BACKGROUND_LOCATION',
      'android.permission.FOREGROUND_SERVICE',
      'android.permission.FOREGROUND_SERVICE_LOCATION',
      'android.permission.WAKE_LOCK',
      'android.permission.POST_NOTIFICATIONS',
      'android.permission.REQUEST_IGNORE_BATTERY_OPTIMIZATIONS',
    ];
    for (const perm of requiredPerms) {
      if (!manifest['uses-permission'].some((p) => p.$?.['android:name'] === perm)) {
        manifest['uses-permission'].push({ $: { 'android:name': perm } });
      }
    }

    const app = manifest.application?.[0];
    if (app) {
      app.service = app.service || [];
      const serviceName = '.gps.JceDriverGpsService';
      if (!app.service.some((s) => s.$?.['android:name'] === serviceName)) {
        app.service.push({
          $: {
            'android:name': serviceName,
            'android:enabled': 'true',
            'android:exported': 'false',
            'android:foregroundServiceType': 'location',
            'android:stopWithTask': 'false',
          },
        });
      }
      app.receiver = app.receiver || [];
      const receiverName = '.gps.JceDriverAlarmReceiver';
      if (!app.receiver.some((r) => r.$?.['android:name'] === receiverName)) {
        app.receiver.push({
          $: {
            'android:name': receiverName,
            'android:enabled': 'true',
            'android:exported': 'false',
          },
        });
      }
    }

    return mod;
  });

  config = withAppBuildGradle(config, (mod) => {
    if (mod.modResults.language === 'groovy') {
      let contents = mod.modResults.contents;
      const gmsDep = 'implementation("com.google.android.gms:play-services-location:21.0.1")';
      if (!contents.includes('play-services-location')) {
        contents = contents.replace(
          /dependencies\s*\{/,
          `dependencies {\n    ${gmsDep}`
        );
        mod.modResults.contents = contents;
      }
    }
    return mod;
  });

  config = withMainApplication(config, (mod) => {
    let contents = mod.modResults.contents;
    const importStmt = `import ${pkgName}.gps.JceDriverGpsPackage`;
    if (!contents.includes(importStmt)) {
      contents = contents.replace(
        /package\s+[\w.]+/,
        (match) => `${match}\n\n${importStmt}`
      );
    }
    if (!contents.includes('JceDriverGpsPackage()')) {
      if (/val packages = PackageList\(this\)\.packages/.test(contents)) {
        contents = contents.replace(
          /val packages = PackageList\(this\)\.packages/,
          'val packages = PackageList(this).packages\n            packages.add(JceDriverGpsPackage())'
        );
      } else {
        contents = contents.replace(
          /PackageList\(this\)\.packages\.apply\s*\{/,
          'PackageList(this).packages.apply {\n              add(JceDriverGpsPackage())'
        );
      }
    }
    mod.modResults.contents = contents;
    return mod;
  });

  config = withDangerousMod(config, [
    'android',
    async (mod) => {
      const pkgPath = pkgName.replace(/\./g, path.sep);
      const targetDir = path.join(
        mod.modRequest.platformProjectRoot,
        'app',
        'src',
        'main',
        'java',
        pkgPath,
        'gps'
      );
      fs.mkdirSync(targetDir, { recursive: true });
      fs.writeFileSync(
        path.join(targetDir, 'JceDriverGpsService.kt'),
        buildServiceKotlin(pkgName),
        'utf8'
      );
      fs.writeFileSync(
        path.join(targetDir, 'JceDriverGpsModule.kt'),
        buildModuleKotlin(pkgName),
        'utf8'
      );
      fs.writeFileSync(
        path.join(targetDir, 'JceDriverAlarmReceiver.kt'),
        buildAlarmReceiverKotlin(pkgName),
        'utf8'
      );
      fs.writeFileSync(
        path.join(targetDir, 'JceDriverGpsPackage.kt'),
        buildPackageKotlin(pkgName),
        'utf8'
      );
      return mod;
    },
  ]);

  return config;
}

module.exports = withDriverNativeGpsService;
