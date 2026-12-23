import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAllBusRoutesMap,
  buildBusTelemetryUpdate,
  buildCsvReport,
  calculateBearingDegrees,
  calculateDistanceMeters,
  calculatePathDistanceKm,
  DEFAULT_RUSH_DRIVING_SETTINGS,
  evaluateGpsTransmission,
  evaluateRushDrivingViolation,
  filterBusesByQuery,
  formatDistance,
  formatRelativeTime,
  getCalculatedBusStatus,
  INITIAL_BUSES,
  INITIAL_ROUTES,
  JCE_BRANCHES,
  JCE_CAMPUS_COORDS,
  JCE_SEMESTERS,
  MemoryQueueStorage,
  OfflineGpsQueue,
  sanitizeAnalyticsData,
  sortBusesByPriority,
  speedMsToKmh,
  stabilizeGpsFix,
} from '../src/index';

test('INITIAL_BUSES and INITIAL_ROUTES preserve all 10 buses and campus endpoints', () => {
  assert.equal(INITIAL_BUSES.length, 10);
  assert.equal(Object.keys(INITIAL_ROUTES).length, 10);

  for (let i = 1; i <= 10; i++) {
    const id = `BUS_${String(i).padStart(2, '0')}`;
    const bus = INITIAL_BUSES.find((b) => b.id === id);
    assert.ok(bus, `Missing ${id}`);
    const route = INITIAL_ROUTES[id];
    assert.ok(route, `Missing route for ${id}`);
    const lastStop = route.stops[route.stops.length - 1];
    assert.equal(lastStop.name, 'JAIN College Campus');
    assert.equal(lastStop.coordinatesStatus, 'verified');
    assert.equal(lastStop.latitude, JCE_CAMPUS_COORDS.latitude);
    assert.equal(lastStop.longitude, JCE_CAMPUS_COORDS.longitude);
  }
});

test('calculateDistanceMeters and formatDistance compute realistic Belagavi distances', () => {
  const zeroDist = calculateDistanceMeters(JCE_CAMPUS_COORDS, JCE_CAMPUS_COORDS);
  assert.equal(zeroDist, 0);

  // ~1.1 km north
  const nearby = {
    latitude: JCE_CAMPUS_COORDS.latitude + 0.01,
    longitude: JCE_CAMPUS_COORDS.longitude,
  };
  const meters = calculateDistanceMeters(JCE_CAMPUS_COORDS, nearby);
  assert.ok(meters > 1050 && meters < 1150, `Unexpected meters: ${meters}`);
  assert.equal(formatDistance(450), '450 m');
  assert.equal(formatDistance(1460), '1.5 km');
});

test('getCalculatedBusStatus evaluates live, stale, and offline thresholds accurately', () => {
  const now = 1_700_000_000_000;
  const base = {
    latitude: 15.796169,
    longitude: 74.473989,
    status: 'live',
    active: true,
  };

  assert.equal(
    getCalculatedBusStatus({ ...base, timestamp: now - 10_000 }, now),
    'live'
  );
  assert.equal(
    getCalculatedBusStatus({ ...base, timestamp: now - 45_000 }, now),
    'stale'
  );
  assert.equal(
    getCalculatedBusStatus({ ...base, timestamp: now - 130_000 }, now),
    'offline'
  );
  assert.equal(
    getCalculatedBusStatus({ ...base, status: 'offline', timestamp: now - 1000 }, now),
    'offline'
  );
});

test('sortBusesByPriority orders LIVE -> DELAYED -> OFFLINE then numeric ID', () => {
  const now = 1_700_000_000_000;
  const buses = [
    { busId: 'BUS_10', latitude: 15.79, longitude: 74.47, accuracy: 10, speed: 0, heading: 0, timestamp: now - 200_000, status: 'live', active: true },
    { busId: 'BUS_03', latitude: 15.79, longitude: 74.47, accuracy: 10, speed: 20, heading: 0, timestamp: now - 5_000, status: 'live', active: true },
    { busId: 'BUS_02', latitude: 15.79, longitude: 74.47, accuracy: 10, speed: 15, heading: 0, timestamp: now - 50_000, status: 'live', active: true },
    { busId: 'BUS_01', latitude: 15.79, longitude: 74.47, accuracy: 10, speed: 30, heading: 0, timestamp: now - 2_000, status: 'live', active: true },
  ];

  const sorted = sortBusesByPriority(buses, now);
  assert.deepEqual(
    sorted.map((b) => b.busId),
    ['BUS_01', 'BUS_03', 'BUS_02', 'BUS_10']
  );
});

test('filterBusesByQuery matches bus ID, route name, or stop name', () => {
  const buses = INITIAL_BUSES.map((b) => ({
    busId: b.id,
    name: b.name,
    route: b.route,
    latitude: null,
    longitude: null,
    accuracy: null,
    speed: null,
    heading: null,
    timestamp: null,
    status: 'offline',
  }));

  const peeranwadi = filterBusesByQuery(buses, 'Peeranwadi', INITIAL_ROUTES);
  assert.equal(peeranwadi.length, 10);

  const vadagaon = filterBusesByQuery(buses, 'Gogte College', INITIAL_ROUTES);
  assert.deepEqual(vadagaon.map((b) => b.busId), ['BUS_05']);
});

test('evaluateGpsTransmission enforces accuracy gate, 3s throttle, movement, and heartbeat', () => {
  const baseFix = {
    latitude: 15.796169,
    longitude: 74.473989,
    accuracy: 12,
    speed: 10,
    heading: 90,
    timestamp: 100_000,
  };

  // Poor accuracy blocked in production mode
  const badAcc = evaluateGpsTransmission(
    { ...baseFix, accuracy: 150 },
    { lastTransmitTime: 0, lastPosition: null, transmitCount: 0, indoorTestMode: false }
  );
  assert.equal(badAcc.shouldTransmit, false);
  assert.equal(badAcc.reason, 'ACCURACY_EXCEEDED');

  // Same accuracy allowed in indoor test mode
  const testAcc = evaluateGpsTransmission(
    { ...baseFix, accuracy: 150 },
    { lastTransmitTime: 0, lastPosition: null, transmitCount: 0, indoorTestMode: true }
  );
  assert.equal(testAcc.shouldTransmit, true);
  assert.equal(testAcc.reason, 'INITIAL_FIX');

  // Throttled within 3000ms
  const throttled = evaluateGpsTransmission(
    { ...baseFix, timestamp: 102_000 },
    { lastTransmitTime: 100_000, lastPosition: baseFix, transmitCount: 1, indoorTestMode: false }
  );
  assert.equal(throttled.shouldTransmit, false);
  assert.equal(throttled.reason, 'THROTTLED_INTERVAL');

  // Heartbeat after 10s even when stationary
  const heartbeat = evaluateGpsTransmission(
    { ...baseFix, timestamp: 111_000 },
    { lastTransmitTime: 100_000, lastPosition: baseFix, transmitCount: 1, indoorTestMode: false }
  );
  assert.equal(heartbeat.shouldTransmit, true);
  assert.equal(heartbeat.reason, 'HEARTBEAT');
});

test('OfflineGpsQueue persists points, computes path distance, and clears only after upload', async () => {
  const storage = new MemoryQueueStorage();
  const queue = new OfflineGpsQueue(storage);

  await queue.enqueue({
    id: '1',
    busId: 'BUS_01',
    tripId: 'trip_1',
    driverUid: 'uid1',
    driverEmail: 'driver01@jce.ac.in',
    latitude: 15.796169,
    longitude: 74.473989,
    accuracy: 8,
    speedKmh: 28,
    heading: 180,
    timestamp: 1000,
    indoorTest: false,
  });
  await queue.enqueue({
    id: '2',
    busId: 'BUS_01',
    tripId: 'trip_1',
    driverUid: 'uid1',
    driverEmail: 'driver01@jce.ac.in',
    latitude: 15.798169,
    longitude: 74.473989,
    accuracy: 10,
    speedKmh: 42,
    heading: 180,
    timestamp: 4000,
    indoorTest: false,
  });

  assert.equal(await queue.count(), 2);

  // Simulate failed upload -> queue must stay intact
  await assert.rejects(
    queue.flush(async () => {
      throw new Error('Offline');
    })
  );
  assert.equal(await queue.count(), 2);

  // Successful upload -> flushes summary & clears queue
  const summary = await queue.flush(async (s) => {
    assert.equal(s.flushedCount, 2);
    assert.equal(s.maxSpeedKmh, 42);
    assert.equal(s.latestPoint?.id, '2');
    assert.ok(s.distanceKmAdded > 0.2);
  });

  assert.equal(summary.flushedCount, 2);
  assert.equal(await queue.count(), 0);
});

test('buildCsvReport escapes commas, quotes, and newlines properly', () => {
  const csv = buildCsvReport(
    [
      { key: 'busId', label: 'Bus ID' },
      { key: 'notes', label: 'Notes' },
    ],
    [{ busId: 'BUS_01', notes: 'Stop "A", Belagavi' }]
  );
  assert.equal(csv, 'Bus ID,Notes\r\nBUS_01,"Stop ""A"", Belagavi"');
});

test('helpers formatRelativeTime, speedMsToKmh, calculatePathDistanceKm, buildBusTelemetryUpdate', () => {
  assert.equal(speedMsToKmh(10), 36);
  assert.equal(speedMsToKmh(null), 0);
  assert.equal(formatRelativeTime(100_000, 102_000), 'Just now');
  assert.equal(formatRelativeTime(100_000, 125_000), '25s ago');
  assert.equal(calculatePathDistanceKm([JCE_CAMPUS_COORDS]), 0);

  const payload = buildBusTelemetryUpdate({
    busId: 'BUS_01',
    fix: {
      latitude: 15.7961694,
      longitude: 74.4739894,
      accuracy: 9.6,
      speed: 10,
      heading: 45.2,
      timestamp: 123456,
    },
    driverUid: 'uid123',
    driverEmail: 'driver01@jce.ac.in',
    indoorTest: false,
  });
  assert.equal(payload.speed, 36);
  assert.equal(payload.accuracy, 10);
  assert.equal(payload.heading, 45);
  assert.equal(payload.status, 'live');
});

test('stabilizeGpsFix, calculateBearingDegrees, and 3s heartbeat prevent stationary drift and gaps', () => {
  const anchor = { latitude: 15.796169, longitude: 74.473989 };
  const east = { latitude: 15.796169, longitude: 74.474989 };

  const bearing = calculateBearingDegrees(anchor, east);
  assert.equal(bearing, 90);

  // Stationary drift within ~3m should remain anchored at zero speed
  const anchored = stabilizeGpsFix(
    {
      latitude: 15.79619,
      longitude: 74.474005,
      accuracy: 15,
      speed: 0.2,
      heading: null,
      timestamp: 200_000,
    },
    { lastPosition: anchor, lastAccuracy: 12, lastHeading: 90 }
  );
  assert.equal(anchored.latitude, anchor.latitude);
  assert.equal(anchored.longitude, anchor.longitude);
  assert.equal(anchored.speed, 0);

  // 3-second heartbeat triggers reliably even when stationary
  const threeSecHeartbeat = evaluateGpsTransmission(
    {
      latitude: anchor.latitude,
      longitude: anchor.longitude,
      accuracy: 10,
      speed: 0,
      heading: 0,
      timestamp: 103_000,
    },
    { lastTransmitTime: 100_000, lastPosition: anchor, transmitCount: 1, indoorTestMode: false }
  );
  assert.equal(threeSecHeartbeat.shouldTransmit, true);
  assert.equal(threeSecHeartbeat.reason, 'HEARTBEAT');
});

test('calculateBearingDegrees aligns cleanly with N(0), E(90), S(180), W(270)', () => {
  const origin = { latitude: 15.8000, longitude: 74.5000 };
  const north = { latitude: 15.8050, longitude: 74.5000 };
  const east = { latitude: 15.8000, longitude: 74.5050 };
  const south = { latitude: 15.7950, longitude: 74.5000 };
  const west = { latitude: 15.8000, longitude: 74.4950 };

  assert.equal(calculateBearingDegrees(origin, north), 0);
  assert.equal(calculateBearingDegrees(origin, east), 90);
  assert.equal(calculateBearingDegrees(origin, south), 180);
  assert.equal(calculateBearingDegrees(origin, west), 270);
});

test('sanitizeAnalyticsData enforces app separation and strips PII & GPS', () => {
  const clean = sanitizeAnalyticsData('student', {
    busId: 'BUS_01',
    email: 'nilesh@jce.ac.in',
    phone: '9999999999',
    usn: '2JI23CS045',
    latitude: 15.79,
    longitude: 74.47,
    name: 'Nilesh',
    category: 'Route',
  });

  assert.equal(clean.app, 'student');
  assert.equal(clean.busId, 'BUS_01');
  assert.equal(clean.category, 'Route');
  assert.equal(clean.email, undefined);
  assert.equal(clean.phone, undefined);
  assert.equal(clean.usn, undefined);
  assert.equal(clean.latitude, undefined);
  assert.equal(clean.longitude, undefined);
  assert.equal(clean.name, undefined);
});

test('JCE_BRANCHES includes CV..MCA and removes ISE and OTHER', () => {
  assert.deepEqual([...JCE_BRANCHES], ['CV', 'ME', 'EE', 'EC', 'CS', 'AI & ML', 'MBA', 'MCA']);
  assert.equal((JCE_BRANCHES as readonly string[]).includes('ISE'), false);
  assert.equal((JCE_BRANCHES as readonly string[]).includes('OTHER'), false);
  assert.equal(JCE_SEMESTERS.length, 8);
});

test('buildAllBusRoutesMap includes all fleet buses even when /routes has only partial entries', () => {
  const buses: Record<string, any> = {};
  for (let i = 1; i <= 10; i++) {
    const id = `BUS_${String(i).padStart(2, '0')}`;
    buses[id] = { busId: id, route: INITIAL_ROUTES[id].routeName, status: 'offline' };
  }
  const merged = buildAllBusRoutesMap(buses, {
    BUS_01: { busId: 'BUS_01', routeName: 'Custom M-Nagar', stops: [{ order: 1, name: 'Ramdev', latitude: null, longitude: null, coordinatesStatus: 'unconfigured' }] },
  });
  assert.equal(Object.keys(merged).length, 10);
  assert.equal(merged.BUS_01.routeName, 'Custom M-Nagar');
  assert.equal(merged.BUS_05.routeName, 'Vadagaon');
  assert.ok(merged.BUS_10.stops.length > 0);
});

test('evaluateRushDrivingViolation enforces speed limit, sudden accel/brake deltas, and cooldown', () => {
  const settings = { ...DEFAULT_RUSH_DRIVING_SETTINGS, speedLimitKmh: 60, cooldownSeconds: 60 };
  const over = evaluateRushDrivingViolation({
    speedKmh: 72,
    settings,
    nowMs: 1_000_000,
  });
  assert.equal(over.triggered, true);
  assert.equal(over.alertType, 'overspeed');

  const cooled = evaluateRushDrivingViolation({
    speedKmh: 75,
    settings,
    lastAlertTimestampMs: 970_000,
    nowMs: 1_000_000,
  });
  assert.equal(cooled.triggered, false);

  const disabled = evaluateRushDrivingViolation({
    speedKmh: 90,
    settings: { ...settings, enabled: false },
    nowMs: 1_000_000,
  });
  assert.equal(disabled.triggered, false);

  const suddenBrake = evaluateRushDrivingViolation({
    speedKmh: 10,
    previousSpeedKmh: 45,
    elapsedSincePrevSec: 3,
    settings,
    nowMs: 1_000_000,
  });
  assert.equal(suddenBrake.triggered, true);
  assert.equal(suddenBrake.alertType, 'harsh_brake');
});
