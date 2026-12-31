import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  computeAdminOverviewCounts,
  getGpsQualityLabel,
  summarizeDailyAnalytics,
  summarizeTrips,
} from '../src/utils/adminMetrics';

test('computeAdminOverviewCounts aggregates real bus, driver, and student counts', () => {
  const now = 1_700_000_000_000;
  const counts = computeAdminOverviewCounts({
    buses: [
      { busId: 'BUS_01', latitude: 15.79, longitude: 74.47, accuracy: 12, speed: 25, heading: 0, timestamp: now - 5_000, status: 'live', active: true },
      { busId: 'BUS_02', latitude: 15.79, longitude: 74.47, accuracy: 25, speed: 10, heading: 0, timestamp: now - 60_000, status: 'live', active: true },
      { busId: 'BUS_03', latitude: null, longitude: null, accuracy: null, speed: null, heading: null, timestamp: null, status: 'offline', active: false },
    ],
    drivers: [
      { uid: 'd1', name: 'D1', email: 'd1@jce.ac.in', busId: 'BUS_01', role: 'driver', active: true },
      { uid: 'd2', name: 'D2', email: 'd2@jce.ac.in', busId: 'BUS_02', role: 'driver', active: false },
    ],
    students: [
      { uid: 's1', name: 'S1', email: 's1@jce.ac.in', role: 'student', active: true, createdAt: 1 },
    ],
    nowMs: now,
  });

  assert.deepEqual(counts, {
    totalBuses: 3,
    enabledBuses: 2,
    liveBuses: 1,
    delayedBuses: 1,
    offlineBuses: 1,
    totalDrivers: 2,
    activeDrivers: 1,
    totalStudents: 1,
    activeStudents: 1,
  });
});

test('summarizeDailyAnalytics and summarizeTrips return 0 for empty real datasets and sum accurately', () => {
  assert.deepEqual(summarizeDailyAnalytics([]), {
    totalTrips: 0,
    totalDistanceKm: 0,
    totalDurationMinutes: 0,
    peakSpeedKmh: 0,
  });

  const daily = summarizeDailyAnalytics([
    { date: '2026-12-07', busId: 'BUS_01', tripCount: 2, totalDistanceKm: 18.4, totalDurationMs: 2400000, maxSpeedKmh: 52, lastTripAt: 1 },
    { date: '2026-12-07', busId: 'BUS_02', tripCount: 1, totalDistanceKm: 9.2, totalDurationMs: 1200000, maxSpeedKmh: 45, lastTripAt: 2 },
  ]);
  assert.deepEqual(daily, {
    totalTrips: 3,
    totalDistanceKm: 27.6,
    totalDurationMinutes: 60,
    peakSpeedKmh: 52,
  });

  const trips = summarizeTrips([
    { tripId: 't1', busId: 'BUS_01', driverUid: 'u1', startTime: 1000, endTime: 601000, durationMs: 600000, distanceKm: 6.5, maxSpeedKmh: 48, pointsUploaded: 40, offlineSyncedCount: 2, status: 'completed' },
  ]);
  assert.deepEqual(trips, {
    totalTrips: 1,
    totalDistanceKm: 6.5,
    totalDurationMinutes: 10,
    peakSpeedKmh: 48,
  });
});

test('getGpsQualityLabel classifies accuracy bands', () => {
  assert.equal(getGpsQualityLabel(10), 'GOOD');
  assert.equal(getGpsQualityLabel(55), 'FAIR');
  assert.equal(getGpsQualityLabel(150), 'POOR');
  assert.equal(getGpsQualityLabel(null), 'NO FIX');
});

test('apps/admin app.json preserves standalone debug APK bundling, security hardening, and existing assets', () => {
  const adminRoot = path.resolve(__dirname, '../..');
  const appJson = JSON.parse(fs.readFileSync(path.join(adminRoot, 'app.json'), 'utf8'));
  const plugins = appJson.expo?.plugins || [];
  assert.ok(plugins.includes('../../scripts/withStandaloneDebugApk'));
  assert.ok(plugins.includes('../../scripts/withSecurityHardening'));
  assert.ok(plugins.includes('../../scripts/withOptionalRnFirebase'));

  const assetPaths = [
    appJson.expo?.icon,
    appJson.expo?.splash?.image,
    appJson.expo?.android?.adaptiveIcon?.foregroundImage,
  ].filter(Boolean) as string[];
  for (const rel of assetPaths) {
    assert.ok(fs.existsSync(path.join(adminRoot, rel)), `Missing asset file: ${rel}`);
  }
});
