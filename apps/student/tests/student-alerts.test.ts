import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeFleetMetrics,
  shouldTriggerBusLiveAlert,
  shouldTriggerProximityAlert,
} from '../src/utils/studentAlerts';
import { JCE_CAMPUS_COORDS } from '@jce/common-services';

test('computeFleetMetrics counts live, stale, and offline buses accurately', () => {
  const now = 1_700_000_000_000;
  const metrics = computeFleetMetrics(
    [
      { busId: 'BUS_01', latitude: 15.79, longitude: 74.47, accuracy: 10, speed: 20, heading: 0, timestamp: now - 5_000, status: 'live', active: true },
      { busId: 'BUS_02', latitude: 15.79, longitude: 74.47, accuracy: 10, speed: 10, heading: 0, timestamp: now - 45_000, status: 'live', active: true },
      { busId: 'BUS_03', latitude: null, longitude: null, accuracy: null, speed: null, heading: null, timestamp: null, status: 'offline', active: false },
    ],
    now
  );
  assert.deepEqual(metrics, { total: 3, live: 1, stale: 1, offline: 1 });
});

test('shouldTriggerBusLiveAlert fires once on transition to live', () => {
  assert.equal(shouldTriggerBusLiveAlert('offline', 'live', false), true);
  assert.equal(shouldTriggerBusLiveAlert('live', 'live', false), false);
  assert.equal(shouldTriggerBusLiveAlert('offline', 'live', true), false);
});

test('shouldTriggerProximityAlert detects bus within radius and ignores offline bus', () => {
  const nearby = shouldTriggerProximityAlert({
    studentCoords: JCE_CAMPUS_COORDS,
    bus: {
      busId: 'BUS_01',
      latitude: JCE_CAMPUS_COORDS.latitude + 0.002,
      longitude: JCE_CAMPUS_COORDS.longitude,
      accuracy: 8,
      speed: 25,
      heading: 0,
      timestamp: Date.now(),
      status: 'live',
      active: true,
    },
    busStatus: 'live',
    radiusMeters: 1000,
    alreadyNotifiedNearby: false,
  });
  assert.equal(nearby.trigger, true);
  assert.ok((nearby.distanceMeters ?? 9999) < 500);

  const offlineBus = shouldTriggerProximityAlert({
    studentCoords: JCE_CAMPUS_COORDS,
    bus: {
      busId: 'BUS_01',
      latitude: JCE_CAMPUS_COORDS.latitude,
      longitude: JCE_CAMPUS_COORDS.longitude,
      accuracy: 8,
      speed: 0,
      heading: 0,
      timestamp: Date.now(),
      status: 'offline',
      active: false,
    },
    busStatus: 'offline',
    radiusMeters: 1000,
    alreadyNotifiedNearby: false,
  });
  assert.equal(offlineBus.trigger, false);

  const disabledRadius = shouldTriggerProximityAlert({
    studentCoords: JCE_CAMPUS_COORDS,
    bus: {
      busId: 'BUS_01',
      latitude: JCE_CAMPUS_COORDS.latitude,
      longitude: JCE_CAMPUS_COORDS.longitude,
      accuracy: 8,
      speed: 20,
      heading: 0,
      timestamp: Date.now(),
      status: 'live',
      active: true,
    },
    busStatus: 'live',
    radiusMeters: 0,
    alreadyNotifiedNearby: false,
  });
  assert.equal(disabledRadius.trigger, false);

  const cooledDown = shouldTriggerProximityAlert({
    studentCoords: JCE_CAMPUS_COORDS,
    bus: {
      busId: 'BUS_01',
      latitude: JCE_CAMPUS_COORDS.latitude,
      longitude: JCE_CAMPUS_COORDS.longitude,
      accuracy: 8,
      speed: 20,
      heading: 0,
      timestamp: 1000_000,
      status: 'live',
      active: true,
    },
    busStatus: 'live',
    radiusMeters: 2000,
    alreadyNotifiedNearby: false,
    lastNotifiedAt: 900_000,
    nowMs: 1000_000,
  });
  assert.equal(cooledDown.insideRadius, true);
  assert.equal(cooledDown.trigger, false);
});
