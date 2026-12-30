import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {
  JCE_CAMPUS_COORDS,
  MemoryQueueStorage,
  OfflineGpsQueue,
} from '@jce/common-services';
import {
  createInitialTelemetrySnapshot,
  DriverSessionState,
  DriverTransportAdapter,
  flushQueuedPoints,
  processIncomingGpsFix,
} from '../src/services/gpsEngine';

const sampleSession: DriverSessionState = {
  isTracking: true,
  tripId: 'trip_abc',
  tripStartTime: 1_700_000_000_000,
  busId: 'BUS_01',
  routeName: 'Mahantesh Nagar',
  driverUid: 'driver_uid_1',
  driverEmail: 'driver01@jce.ac.in',
  indoorTestMode: false,
};

test('processIncomingGpsFix transmits live fix when online and updates trip stats', async () => {
  const queue = new OfflineGpsQueue(new MemoryQueueStorage());
  const published: unknown[] = [];
  const tripUpdates: unknown[] = [];

  const transport: DriverTransportAdapter = {
    publishLiveFix: async (_busId, payload) => {
      published.push(payload);
    },
    incrementTrip: async (params) => {
      tripUpdates.push(params);
    },
  };

  const snap = await processIncomingGpsFix({
    fix: {
      latitude: JCE_CAMPUS_COORDS.latitude,
      longitude: JCE_CAMPUS_COORDS.longitude,
      accuracy: 9,
      speed: 10,
      heading: 90,
      timestamp: 100_000,
    },
    session: sampleSession,
    snapshot: createInitialTelemetrySnapshot(),
    isOnline: true,
    queue,
    transport,
  });

  assert.equal(snap.transmissionState, 'TRANSMITTING');
  assert.equal(snap.transmitCount, 1);
  assert.equal(snap.queuedCount, 0);
  assert.equal(published.length, 1);
  assert.equal(tripUpdates.length, 1);
});

test('processIncomingGpsFix queues points offline and auto-flushes when back online', async () => {
  const queue = new OfflineGpsQueue(new MemoryQueueStorage());
  const published: Array<{ isOfflineSync: boolean; timestamp: number }> = [];
  const tripUpdates: Array<{ pointsAdded: number; offlineSyncedAdded?: number }> = [];

  const transport: DriverTransportAdapter = {
    publishLiveFix: async (_busId, payload) => {
      published.push({
        isOfflineSync: payload.isOfflineSync,
        timestamp: payload.timestamp,
      });
    },
    incrementTrip: async (params) => {
      tripUpdates.push(params);
    },
  };

  // Offline fix 1
  let snap = await processIncomingGpsFix({
    fix: {
      latitude: JCE_CAMPUS_COORDS.latitude,
      longitude: JCE_CAMPUS_COORDS.longitude,
      accuracy: 10,
      speed: 8,
      heading: 100,
      timestamp: 100_000,
    },
    session: sampleSession,
    snapshot: createInitialTelemetrySnapshot(),
    isOnline: false,
    queue,
    transport,
  });

  assert.equal(snap.transmissionState, 'QUEUED_OFFLINE');
  assert.equal(snap.queuedCount, 1);

  // Offline fix 2 (5 seconds later, moved north)
  snap = await processIncomingGpsFix({
    fix: {
      latitude: JCE_CAMPUS_COORDS.latitude + 0.002,
      longitude: JCE_CAMPUS_COORDS.longitude,
      accuracy: 10,
      speed: 12,
      heading: 100,
      timestamp: 105_000,
    },
    session: sampleSession,
    snapshot: snap,
    isOnline: false,
    queue,
    transport,
  });

  assert.equal(snap.queuedCount, 2);
  assert.equal(published.length, 0);

  // Network returns on fix 3 -> flushes 2 queued points + sends fix 3
  snap = await processIncomingGpsFix({
    fix: {
      latitude: JCE_CAMPUS_COORDS.latitude + 0.004,
      longitude: JCE_CAMPUS_COORDS.longitude,
      accuracy: 10,
      speed: 11,
      heading: 100,
      timestamp: 110_000,
    },
    session: sampleSession,
    snapshot: snap,
    isOnline: true,
    queue,
    transport,
  });

  assert.equal(snap.transmissionState, 'TRANSMITTING');
  assert.equal(snap.queuedCount, 0);
  assert.equal(snap.transmitCount, 3);
  assert.equal(published.length, 2);
  assert.equal(published[0].isOfflineSync, true);
  assert.equal(published[1].isOfflineSync, false);
  assert.equal(tripUpdates[0].offlineSyncedAdded, 2);
});

test('processIncomingGpsFix falls back to offline queue if Firebase write throws', async () => {
  const queue = new OfflineGpsQueue(new MemoryQueueStorage());
  let shouldFail = true;

  const transport: DriverTransportAdapter = {
    publishLiveFix: async () => {
      if (shouldFail) throw new Error('Network timeout');
    },
    incrementTrip: async () => {},
  };

  const snap = await processIncomingGpsFix({
    fix: {
      latitude: JCE_CAMPUS_COORDS.latitude,
      longitude: JCE_CAMPUS_COORDS.longitude,
      accuracy: 8,
      speed: 5,
      heading: 0,
      timestamp: 100_000,
    },
    session: sampleSession,
    snapshot: createInitialTelemetrySnapshot(),
    isOnline: true,
    queue,
    transport,
  });

  assert.equal(snap.transmissionState, 'QUEUED_OFFLINE');
  assert.equal(snap.queuedCount, 1);

  shouldFail = false;
  const flushed = await flushQueuedPoints({
    queue,
    transport,
    session: sampleSession,
  });
  assert.equal(flushed.flushedCount, 1);
  assert.equal(await queue.count(), 0);
});

test('native GPS service plugin enforces WakeLock, START_STICKY, dual provider, and rush driving alerts', () => {
  const rootDir = path.resolve(__dirname, '../../../..');
  const pluginSrc = fs.readFileSync(
    path.join(rootDir, 'scripts/withDriverNativeGpsService.js'),
    'utf8'
  );
  assert.ok(pluginSrc.includes('PARTIAL_WAKE_LOCK'));
  assert.ok(pluginSrc.includes('return START_STICKY'));
  assert.ok(pluginSrc.includes("'android:foregroundServiceType': 'location'"));
  assert.ok(pluginSrc.includes('android.permission.WAKE_LOCK'));
  assert.ok(pluginSrc.includes('android.permission.INTERNET'));
  assert.ok(pluginSrc.includes('android.permission.ACCESS_NETWORK_STATE'));
  assert.ok(pluginSrc.includes('android.permission.FOREGROUND_SERVICE_LOCATION'));
  assert.ok(pluginSrc.includes('android.permission.ACCESS_BACKGROUND_LOCATION'));
  assert.ok(pluginSrc.includes('LocationManager.GPS_PROVIDER'));
  assert.ok(pluginSrc.includes('ACTION_LOCATION_RESULT'));
  assert.ok(pluginSrc.includes('ACTION_WATCHDOG_ALARM'));
  assert.ok(pluginSrc.includes('ACTION_SCREEN_OFF'));
  assert.ok(pluginSrc.includes('JceDriverAlarmReceiver'));
  assert.ok(pluginSrc.includes('LocationServices.getSettingsClient'));
  assert.ok(pluginSrc.includes('ResolvableApiException'));
  assert.ok(pluginSrc.includes('startResolutionForResult'));
  assert.ok(pluginSrc.includes('sanitizeLogMessage'));
  assert.ok(pluginSrc.includes('IMPORTANCE_DEFAULT'));
  assert.ok(pluginSrc.includes('appendDebugLog'));
  assert.ok(pluginSrc.includes('debugLogRingJson'));
  assert.ok(pluginSrc.includes('evaluateAndReportRushDriving'));
  assert.ok(pluginSrc.includes('/alerts/rushDriving/'));
  assert.ok(pluginSrc.includes('/settings/rushDriving.json'));

  const securityPlugin = fs.readFileSync(
    path.join(rootDir, 'scripts/withSecurityHardening.js'),
    'utf8'
  );
  assert.ok(securityPlugin.includes('android:allowBackup'));
  assert.ok(securityPlugin.includes('android:usesCleartextTraffic'));

  const driverPkg = JSON.parse(
    fs.readFileSync(path.join(rootDir, 'apps/driver/package.json'), 'utf8')
  );
  assert.ok(driverPkg.expo.autolinking.exclude.includes('expo-dev-client'));

  // Validate generated Kotlin files have no broken multi-line string literals or unbalanced braces
  const svcStart = pluginSrc.indexOf('function buildServiceKotlin');
  const modStart = pluginSrc.indexOf('function buildModuleKotlin');
  const alarmStart = pluginSrc.indexOf('function buildAlarmReceiverKotlin');
  const pkgStart = pluginSrc.indexOf('function buildPackageKotlin');
  const jsDocStart = pluginSrc.indexOf('/**', pkgStart);
  const generated = [
    vm.runInNewContext(`${pluginSrc.slice(svcStart, modStart)}; buildServiceKotlin('com.jce.bustracker.driver');`) as string,
    vm.runInNewContext(`${pluginSrc.slice(modStart, alarmStart)}; buildModuleKotlin('com.jce.bustracker.driver');`) as string,
    vm.runInNewContext(`${pluginSrc.slice(alarmStart, pkgStart)}; buildAlarmReceiverKotlin('com.jce.bustracker.driver');`) as string,
    vm.runInNewContext(`${pluginSrc.slice(pkgStart, jsDocStart)}; buildPackageKotlin('com.jce.bustracker.driver');`) as string,
  ];
  for (const kt of generated) {
    let depth = 0;
    for (const line of kt.split('\n')) {
      const clean = line.replace(/\\"/g, '');
      const quotes = (clean.match(/"/g) || []).length;
      assert.equal(quotes % 2, 0, `Unclosed string literal in generated Kotlin: ${line}`);

      // Strip strings & // line comments before counting braces
      const noStrings = clean.replace(/"[^"]*"/g, '').replace(/\/\/.*$/, '');
      for (const ch of noStrings) {
        if (ch === '{') depth++;
        else if (ch === '}') depth--;
      }
    }
    assert.equal(depth, 0, 'Unbalanced braces in generated Kotlin');
  }
});
