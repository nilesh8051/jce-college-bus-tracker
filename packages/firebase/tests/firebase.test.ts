import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FIREBASE_CONFIG,
  formatFirebaseAuthError,
  formatUtcDateKey,
  mergeBusesSnapshot,
  mergeRoutesWithDefaults,
} from '../src/index';

test('FIREBASE_CONFIG preserves existing project jce-college-bus-tracker-9e092', () => {
  assert.equal(FIREBASE_CONFIG.projectId, 'jce-college-bus-tracker-9e092');
  assert.ok(FIREBASE_CONFIG.databaseURL.includes('asia-southeast1'));
});

test('mergeBusesSnapshot merges RTDB updates and excludes deleted buses', () => {
  const fallback = mergeBusesSnapshot(null);
  assert.equal(Object.keys(fallback).length, 10);

  const merged = mergeBusesSnapshot({
    BUS_01: {
      busId: 'BUS_01',
      latitude: 15.796169,
      longitude: 74.473989,
      timestamp: 1700000000000,
      status: 'live',
      speed: 24,
    },
  });

  assert.equal(Object.keys(merged).length, 1);
  assert.equal(merged.BUS_01.speed, 24);
  assert.equal(merged.BUS_01.route, 'Mahantesh Nagar');
  assert.equal(merged.BUS_02, undefined);
});

test('mergeRoutesWithDefaults preserves BUS_01..BUS_10 routes', () => {
  const routes = mergeRoutesWithDefaults(null);
  assert.equal(Object.keys(routes).length, 10);
  assert.equal(routes.BUS_10.routeName, 'Machhe');
});

test('formatUtcDateKey returns IST YYYY-MM-DD key', () => {
  // 2026-12-07 19:00 UTC => 2026-12-08 00:30 IST
  const ms = Date.UTC(2026, 11, 7, 19, 0, 0);
  assert.equal(formatUtcDateKey(ms), '2026-12-08');
});

test('formatFirebaseAuthError maps common auth errors cleanly', () => {
  assert.match(
    formatFirebaseAuthError({ code: 'auth/invalid-credential' }),
    /Invalid email or password/i
  );
  assert.match(
    formatFirebaseAuthError({ code: 'auth/network-request-failed' }),
    /Network connection failed/i
  );
});
