import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, AppState, Linking } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import NetInfo from '@react-native-community/netinfo';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';
import * as Location from 'expo-location';
import * as Notifications from 'expo-notifications';
import {
  DEFAULT_RUSH_DRIVING_SETTINGS,
  evaluateRushDrivingViolation,
  RushDrivingSettings,
  trackAppEvent,
  TripDirection,
} from '@jce/common-services';
import {
  checkActiveBusDriverConflict,
  completeTripRecord,
  fetchRushDrivingSettingsOnce,
  FIREBASE_CONFIG,
  initFirebaseAuthForReactNative,
  markBusOffline,
  publishRushDrivingAlert,
  startTripRecord,
  subscribeToConnectionState,
  subscribeToRushDrivingSettings,
} from '@jce/firebase';
import {
  createInitialTelemetrySnapshot,
  DriverSessionState,
  DriverTelemetrySnapshot,
  flushQueuedPoints,
} from '../services/gpsEngine';
import {
  ensureNativeDeviceLocationEnabled,
  flushNativeDriverGpsQueue,
  getNativeDriverGpsSnapshot,
  isBatteryOptimizationIgnored,
  isNativeDriverGpsAvailable,
  mapNativeToSnapshot,
  requestIgnoreBatteryOptimization,
  startNativeDriverGps,
  stopNativeDriverGps,
  subscribeNativeGpsSnapshot,
  updateNativeDriverGpsOptions,
} from '../services/nativeGpsBridge';
import {
  driverOfflineQueue,
  firebaseTransportAdapter,
  loadDriverSession,
  loadTelemetrySnapshot,
  saveDriverSession,
  saveTelemetrySnapshot,
} from '../services/sessionStorage';
import {
  DRIVER_BACKGROUND_LOCATION_TASK,
  enqueueDriverLocations,
  subscribeTelemetrySnapshotChanges,
} from '../tasks/backgroundLocationTask';

export interface PermissionSummary {
  foreground: 'granted' | 'denied' | 'undetermined';
  background: 'granted' | 'denied' | 'undetermined';
  notifications: 'granted' | 'denied' | 'undetermined';
}

export function useDriverCockpit(driver: {
  uid: string | null;
  email: string | null;
  name?: string | null;
  busId: string | null;
  authorizedBusIds?: string[];
  route: string | null;
  isRegistered: boolean;
}) {
  const [isTracking, setIsTracking] = useState(false);
  const [indoorTestMode, setIndoorTestMode] = useState(false);
  const [isOnline, setIsOnline] = useState(true);
  const [isFirebaseConnected, setIsFirebaseConnected] = useState(false);
  const [rushSettings, setRushSettings] = useState<RushDrivingSettings>(
    DEFAULT_RUSH_DRIVING_SETTINGS
  );
  const [snapshot, setSnapshot] = useState<DriverTelemetrySnapshot>(
    createInitialTelemetrySnapshot
  );
  const [session, setSession] = useState<DriverSessionState | null>(null);
  const [permissions, setPermissions] = useState<PermissionSummary>({
    foreground: 'undetermined',
    background: 'undetermined',
    notifications: 'undetermined',
  });
  const [batteryUnrestricted, setBatteryUnrestricted] = useState<boolean>(true);
  const [statusError, setStatusError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [nowMs, setNowMs] = useState(Date.now());
  const usingNativeService = isNativeDriverGpsAvailable();

  const refreshPermissions = useCallback(async () => {
    const [fg, bg, notif, batteryOk] = await Promise.all([
      Location.getForegroundPermissionsAsync(),
      Location.getBackgroundPermissionsAsync(),
      Notifications.getPermissionsAsync(),
      isBatteryOptimizationIgnored().catch(() => true),
    ]);
    setBatteryUnrestricted(batteryOk);
    const summary: PermissionSummary = {
      foreground:
        fg.status === 'granted'
          ? 'granted'
          : fg.status === 'denied'
          ? 'denied'
          : 'undetermined',
      background:
        bg.status === 'granted'
          ? 'granted'
          : bg.status === 'denied'
          ? 'denied'
          : 'undetermined',
      notifications:
        notif.status === 'granted'
          ? 'granted'
          : notif.status === 'denied'
          ? 'denied'
          : 'undetermined',
    };
    setPermissions(summary);
    return summary;
  }, []);

  const syncTelemetryFromStorage = useCallback(async () => {
    if (usingNativeService) {
      const nativeSnap = await getNativeDriverGpsSnapshot();
      if (nativeSnap) {
        setSnapshot(mapNativeToSnapshot(nativeSnap));
        return;
      }
    }
    const [storedSnap, qCount] = await Promise.all([
      loadTelemetrySnapshot(),
      driverOfflineQueue.count(),
    ]);
    setSnapshot({ ...storedSnap, queuedCount: qCount });
  }, [usingNativeService]);

  // Restore any active foreground service session on app reopen & subscribe to live updates
  useEffect(() => {
    let mounted = true;
    (async () => {
      await refreshPermissions();
      const savedSession = await loadDriverSession();

      if (usingNativeService) {
        const nativeSnap = await getNativeDriverGpsSnapshot();
        if (!mounted) return;
        if (nativeSnap?.isTracking) {
          setIsTracking(true);
          setIndoorTestMode(nativeSnap.indoorTestMode);
          setSnapshot(mapNativeToSnapshot(nativeSnap));
          if (savedSession) {
            setSession(savedSession);
          } else if (nativeSnap.busId) {
            setSession({
              isTracking: true,
              tripId: nativeSnap.tripId || null,
              tripStartTime: Date.now(),
              busId: nativeSnap.busId,
              routeName: nativeSnap.routeName || 'Assigned Route',
              driverUid: driver.uid || '',
              driverEmail: driver.email || '',
              indoorTestMode: nativeSnap.indoorTestMode,
            });
          }
          return;
        }
      } else {
        const started = await Location.hasStartedLocationUpdatesAsync(
          DRIVER_BACKGROUND_LOCATION_TASK
        ).catch(() => false);
        if (!mounted) return;
        if (savedSession && savedSession.isTracking && started) {
          setSession(savedSession);
          setIsTracking(true);
          setIndoorTestMode(savedSession.indoorTestMode);
        }
      }

      await syncTelemetryFromStorage();
    })();

    const unsubSnap = usingNativeService
      ? subscribeNativeGpsSnapshot((payload) => {
          setSnapshot(mapNativeToSnapshot(payload));
        })
      : subscribeTelemetrySnapshotChanges(() => {
          syncTelemetryFromStorage();
        });

    const appSub = AppState.addEventListener('change', async (nextState) => {
      if (nextState !== 'active') return;
      await refreshPermissions();
      await syncTelemetryFromStorage();
      if (usingNativeService) {
        try {
          const auth = initFirebaseAuthForReactNative(AsyncStorage);
          await auth.authStateReady();
          if (auth.currentUser) {
            const idToken = await auth.currentUser.getIdToken();
            await updateNativeDriverGpsOptions({
              idToken,
              refreshToken: auth.currentUser.refreshToken || '',
            });
          }
        } catch {
          // Ignore silent token sync error
        }
      }
    });

    return () => {
      mounted = false;
      appSub.remove();
      unsubSnap();
    };
  }, [driver.email, driver.uid, refreshPermissions, syncTelemetryFromStorage, usingNativeService]);

  const flushOfflineNow = useCallback(async () => {
    if (usingNativeService) {
      await flushNativeDriverGpsQueue().catch(() => {});
      await syncTelemetryFromStorage();
      return;
    }

    const activeSession = session || (await loadDriverSession());
    if (!activeSession) return;
    const count = await driverOfflineQueue.count();
    if (count === 0) return;

    try {
      const summary = await flushQueuedPoints({
        queue: driverOfflineQueue,
        transport: firebaseTransportAdapter,
        session: activeSession,
      });
      const current = await loadTelemetrySnapshot();
      const updated: DriverTelemetrySnapshot = {
        ...current,
        queuedCount: 0,
        transmitCount: current.transmitCount + summary.flushedCount,
        totalTripDistanceKm: Number(
          (current.totalTripDistanceKm + summary.distanceKmAdded).toFixed(3)
        ),
        transmissionState: 'TRANSMITTING',
        lastError: null,
      };
      await saveTelemetrySnapshot(updated);
      setSnapshot(updated);
    } catch (err) {
      setStatusError(
        (err as Error)?.message || 'Waiting for stable network to sync queued points.'
      );
    }
  }, [session, syncTelemetryFromStorage, usingNativeService]);

  // Network + Firebase connection listeners + auto-flush on reconnect
  useEffect(() => {
    const netUnsub = NetInfo.addEventListener((state) => {
      const online = Boolean(
        state.isConnected && state.isInternetReachable !== false
      );
      setIsOnline(online);
      if (online) {
        flushOfflineNow();
      }
    });

    const fbUnsub = subscribeToConnectionState((connected) => {
      setIsFirebaseConnected(connected);
      if (connected) {
        flushOfflineNow();
      }
    });

    return () => {
      netUnsub();
      fbUnsub();
    };
  }, [flushOfflineNow]);

  // Subscribe to Admin Rush Driving Limits & sync into native foreground service
  useEffect(() => {
    const unsub = subscribeToRushDrivingSettings((next) => {
      setRushSettings(next);
      if (usingNativeService && isTracking) {
        updateNativeDriverGpsOptions({
          rushEnabled: next.enabled,
          rushLimitKmh: next.speedLimitKmh,
          rushCooldownSec: next.cooldownSeconds,
          rushAccelDeltaKmh: next.harshBrakeThresholdKmh,
          rushBrakeDeltaKmh: next.harshBrakeThresholdKmh,
        }).catch(() => {});
      }
    });
    return unsub;
  }, [isTracking, usingNativeService]);

  // JS fallback rush driving check when running without native service (e.g. dev mode)
  const prevJsFixRef = useRef<{ speedKmh: number; timeMs: number } | null>(null);
  const lastJsRushAlertRef = useRef<number>(0);
  useEffect(() => {
    if (!isTracking || usingNativeService || !session || !snapshot.lastFixTime) return;
    const prev = prevJsFixRef.current;
    const elapsedSec = prev ? (snapshot.lastFixTime - prev.timeMs) / 1000 : null;
    const evalRes = evaluateRushDrivingViolation({
      speedKmh: snapshot.lastSpeedKmh,
      previousSpeedKmh: prev?.speedKmh ?? null,
      elapsedSincePrevSec: elapsedSec,
      settings: rushSettings,
      lastAlertTimestampMs: lastJsRushAlertRef.current || null,
      nowMs: snapshot.lastFixTime,
    });
    prevJsFixRef.current = {
      speedKmh: snapshot.lastSpeedKmh,
      timeMs: snapshot.lastFixTime,
    };
    if (evalRes.triggered) {
      lastJsRushAlertRef.current = snapshot.lastFixTime;
      publishRushDrivingAlert({
        busId: session.busId,
        driverUid: session.driverUid,
        driverName: driver.name || session.driverEmail || 'Driver',
        routeName: session.routeName,
        speedKmh: evalRes.speedKmh,
        limitKmh: evalRes.limitKmh,
        alertType: evalRes.alertType,
        lat: snapshot.lastLatitude,
        lng: snapshot.lastLongitude,
        timestamp: snapshot.lastFixTime,
      }).catch(() => {});
    }
  }, [
    driver.name,
    isTracking,
    rushSettings,
    session,
    snapshot.lastFixTime,
    snapshot.lastLatitude,
    snapshot.lastLongitude,
    snapshot.lastSpeedKmh,
    usingNativeService,
  ]);

  // 1-second UI relative time & trip duration ticker (display only — never used for GPS!)
  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  // Dual-lock high-frequency foreground watch + 3s safety pulse while tracking in foreground
  const lastFixTimeRef = useRef(0);
  useEffect(() => {
    lastFixTimeRef.current = snapshot.lastFixTime;
  }, [snapshot.lastFixTime]);

  useEffect(() => {
    if (!isTracking || usingNativeService) return;

    let fgSub: Location.LocationSubscription | null = null;
    let pulseId: ReturnType<typeof setInterval> | null = null;
    let active = true;

    const startForegroundWatch = async () => {
      if (fgSub || !active) return;
      try {
        fgSub = await Location.watchPositionAsync(
          {
            accuracy: Location.Accuracy.BestForNavigation,
            timeInterval: 3000,
            distanceInterval: 0,
            mayShowUserSettingsDialog: true,
          },
          (loc) => {
            lastFixTimeRef.current = Date.now();
            enqueueDriverLocations([loc]);
          }
        );
      } catch {
        // Background TaskManager continues running even if watch fails
      }
    };

    const stopForegroundWatch = () => {
      if (fgSub) {
        fgSub.remove();
        fgSub = null;
      }
    };

    startForegroundWatch();

    pulseId = setInterval(async () => {
      if (!active || AppState.currentState !== 'active') return;
      if (Date.now() - lastFixTimeRef.current < 3500) return;
      try {
        const loc = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.BestForNavigation,
        });
        lastFixTimeRef.current = Date.now();
        await enqueueDriverLocations([loc]);
      } catch {
        // Ignore transient timeout when GNSS signal is searching
      }
    }, 3200);

    const appSub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'active') {
        startForegroundWatch();
      } else {
        stopForegroundWatch();
      }
    });

    return () => {
      active = false;
      appSub.remove();
      stopForegroundWatch();
      if (pulseId) clearInterval(pulseId);
    };
  }, [isTracking]);

  const ensurePermissions = useCallback(async (): Promise<boolean> => {
    const notifRes = await Notifications.requestPermissionsAsync();
    const fgRes = await Location.requestForegroundPermissionsAsync();
    if (fgRes.status !== 'granted') {
      setStatusError(
        'Foreground location permission is required to start GPS tracking.'
      );
      await refreshPermissions();
      return false;
    }

    const bgRes = await Location.requestBackgroundPermissionsAsync();
    await refreshPermissions();

    if (bgRes.status !== 'granted') {
      Alert.alert(
        'Allow All The Time Required',
        'To keep broadcasting bus GPS when your phone screen is locked, please select "Allow all the time" for Location in Settings.',
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Open Settings', onPress: () => Linking.openSettings() },
        ]
      );
      return false;
    }

    if (notifRes.status !== 'granted') {
      setStatusError(
        'Notification permission is recommended so Android shows the active foreground GPS service badge.'
      );
    }

    return true;
  }, [refreshPermissions]);

  const startTracking = useCallback(async (
    overrideRouteName?: string,
    targetBusId?: string,
    direction?: TripDirection,
    startStopName?: string
  ) => {
    const activeBusId = (targetBusId || driver.busId || '').trim();
    if (!driver.isRegistered || !activeBusId || !driver.uid) {
      setStatusError('Driver is not registered to a bus in Firebase /drivers.');
      return;
    }

    const activeRoute = overrideRouteName?.trim() || driver.route || 'Assigned Route';
    setBusy(true);
    setStatusError(null);

    try {
      const conflict = await checkActiveBusDriverConflict(activeBusId, driver.uid);
      if (conflict.hasConflict) {
        const msg = `${activeBusId.replace('_', ' ')} is already active with driver ${conflict.activeDriverName}. Duplicate live tracking is blocked.`;
        setStatusError(msg);
        Alert.alert('Bus Already Active', msg);
        setBusy(false);
        return;
      }

      const ok = await ensurePermissions();
      if (!ok) {
        setBusy(false);
        return;
      }

      const locationOn = await ensureNativeDeviceLocationEnabled().catch(() => false);
      if (!locationOn) {
        setStatusError(
          'Device Location (GPS) must be turned ON to start a trip. Please enable Location and tap Start Trip again.'
        );
        setBusy(false);
        return;
      }

      if (usingNativeService) {
        const batteryOk = await isBatteryOptimizationIgnored().catch(() => true);
        setBatteryUnrestricted(batteryOk);
        if (!batteryOk) {
          await new Promise<void>((resolve) => {
            Alert.alert(
              'Set Battery to "Unrestricted"',
              'To stop Android from pausing GPS tracking after ~5 minutes when the screen turns off, allow Unrestricted battery usage for JCE Driver.',
              [
                {
                  text: 'Set Unrestricted (Recommended)',
                  onPress: () => {
                    requestIgnoreBatteryOptimization().catch(() => false);
                    setTimeout(() => refreshPermissions(), 1000);
                    resolve();
                  },
                },
                {
                  text: 'Start Trip Anyway',
                  style: 'cancel',
                  onPress: () => resolve(),
                },
              ]
            );
          });
        }
      }

      const latestRush = await fetchRushDrivingSettingsOnce().catch(
        () => rushSettings
      );
      setRushSettings(latestRush);

      const trip = await startTripRecord({
        busId: activeBusId,
        driverUid: driver.uid,
        driverEmail: driver.email || '',
        routeName: activeRoute,
        direction,
        startStopName,
      }).catch(() => null);

      const newSession: DriverSessionState = {
        isTracking: true,
        tripId: trip?.tripId || `offline_trip_${Date.now()}`,
        tripStartTime: trip?.startTime || Date.now(),
        busId: activeBusId,
        routeName: activeRoute,
        driverUid: driver.uid,
        driverEmail: driver.email || '',
        indoorTestMode,
      };

      const freshSnap = createInitialTelemetrySnapshot();
      freshSnap.transmissionState = 'READY';

      await saveDriverSession(newSession);
      await saveTelemetrySnapshot(freshSnap);
      setSession(newSession);
      setSnapshot(freshSnap);

      if (usingNativeService) {
        const auth = initFirebaseAuthForReactNative(AsyncStorage);
        await auth.authStateReady();
        const idToken = auth.currentUser ? await auth.currentUser.getIdToken(true) : '';
        const refreshToken = auth.currentUser?.refreshToken || '';

        await startNativeDriverGps({
          busId: newSession.busId,
          tripId: newSession.tripId || '',
          routeName: newSession.routeName,
          driverUid: newSession.driverUid,
          driverName: driver.name || newSession.driverEmail || 'Driver',
          driverEmail: newSession.driverEmail,
          indoorTestMode: newSession.indoorTestMode,
          rushEnabled: latestRush.enabled,
          rushLimitKmh: latestRush.speedLimitKmh,
          rushCooldownSec: latestRush.cooldownSeconds,
          rushAccelDeltaKmh: latestRush.suddenAccelThresholdKmh ?? 25,
          rushBrakeDeltaKmh: latestRush.harshBrakeThresholdKmh ?? 25,
          databaseUrl: FIREBASE_CONFIG.databaseURL,
          apiKey: FIREBASE_CONFIG.apiKey,
          idToken,
          refreshToken,
        });
      } else {
        await Location.startLocationUpdatesAsync(DRIVER_BACKGROUND_LOCATION_TASK, {
          accuracy: Location.Accuracy.BestForNavigation,
          timeInterval: 3000,
          distanceInterval: 0,
          deferredUpdatesInterval: 0,
          deferredUpdatesDistance: 0,
          mayShowUserSettingsDialog: true,
          showsBackgroundLocationIndicator: true,
          pausesUpdatesAutomatically: false,
          foregroundService: {
            notificationTitle: `JCE Driver • ${activeBusId.replace('_', ' ')} LIVE`,
            notificationBody: `Broadcasting ${activeRoute} GPS every 3s (lock-screen safe)`,
            notificationColor: '#F5A900',
            killServiceOnDestroy: false,
          },
        });
      }

      await activateKeepAwakeAsync('jce-driver-cockpit').catch(() => {});
      trackAppEvent('driver', 'driver_trip_started', '/cockpit', { busId: activeBusId, route: activeRoute });
      setIsTracking(true);
    } catch (err) {
      setStatusError(
        (err as Error)?.message || 'Failed to start native background GPS service.'
      );
    } finally {
      setBusy(false);
    }
  }, [driver, ensurePermissions, indoorTestMode, usingNativeService]);

  const stopTracking = useCallback(async () => {
    setBusy(true);
    try {
      let nativeFinalSnap: DriverTelemetrySnapshot | null = null;
      if (usingNativeService) {
        const rawStop = await stopNativeDriverGps().catch(() => null);
        if (rawStop) {
          nativeFinalSnap = mapNativeToSnapshot(rawStop);
        }
      } else {
        const running = await Location.hasStartedLocationUpdatesAsync(
          DRIVER_BACKGROUND_LOCATION_TASK
        ).catch(() => false);
        if (running) {
          await Location.stopLocationUpdatesAsync(DRIVER_BACKGROUND_LOCATION_TASK);
        }
        await flushOfflineNow();
      }

      deactivateKeepAwake('jce-driver-cockpit');

      const activeSession = session || (await loadDriverSession());
      const latestSnap = nativeFinalSnap || (await loadTelemetrySnapshot());

      if (activeSession?.busId) {
        await markBusOffline(activeSession.busId).catch(() => {});
        if (
          activeSession.tripId &&
          !activeSession.tripId.startsWith('offline_trip_')
        ) {
          await completeTripRecord({
            busId: activeSession.busId,
            tripId: activeSession.tripId,
            startTime: activeSession.tripStartTime,
            distanceKm: latestSnap.totalTripDistanceKm,
            maxSpeedKmh: latestSnap.maxTripSpeedKmh,
          }).catch(() => {});
        }
      }

      await saveDriverSession(null);
      const stoppedSnap: DriverTelemetrySnapshot = {
        ...latestSnap,
        transmissionState: 'STOPPED',
      };
      await saveTelemetrySnapshot(stoppedSnap);
      setSnapshot(stoppedSnap);
      setSession(null);
      setIsTracking(false);
      trackAppEvent('driver', 'driver_trip_stopped', '/cockpit', { busId: activeSession?.busId || '' });
    } finally {
      setBusy(false);
    }
  }, [flushOfflineNow, session, usingNativeService]);

  const toggleIndoorTestMode = useCallback(async () => {
    const next = !indoorTestMode;
    setIndoorTestMode(next);
    if (usingNativeService) {
      await updateNativeDriverGpsOptions({ indoorTestMode: next }).catch(() => {});
    }
    if (session) {
      const updated = { ...session, indoorTestMode: next };
      setSession(updated);
      await saveDriverSession(updated);
    }
  }, [indoorTestMode, session, usingNativeService]);

  const requestBatteryUnrestricted = useCallback(async () => {
    await requestIgnoreBatteryOptimization().catch(() => false);
    setTimeout(() => {
      refreshPermissions();
    }, 1000);
  }, [refreshPermissions]);

  return {
    isTracking,
    indoorTestMode,
    isOnline,
    isFirebaseConnected,
    rushSettings,
    snapshot,
    session,
    permissions,
    batteryUnrestricted,
    statusError,
    busy,
    nowMs,
    startTracking,
    stopTracking,
    toggleIndoorTestMode,
    flushOfflineNow,
    refreshPermissions,
    requestBatteryUnrestricted,
  };
}
