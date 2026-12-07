import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDailyTrendSummary,
  buildPerBusAnalyticsBreakdown,
  buildStudentBusDemand,
  generateDailyAnalyticsCsv,
  generateFleetRosterCsv,
  generateStudentsCsv,
  generateTripsCsv,
  getRecentIstDateKeys,
} from '../src/utils/analyticsReports';

test('getRecentIstDateKeys generates descending IST date keys', () => {
  const anchor = Date.UTC(2026, 11, 7, 12, 0, 0);
  const keys = getRecentIstDateKeys(3, anchor);
  assert.deepEqual(keys, ['2026-12-07', '2026-12-06', '2026-12-05']);
});

test('buildPerBusAnalyticsBreakdown and buildDailyTrendSummary aggregate real data accurately', () => {
  const buses = [
    { busId: 'BUS_01', name: 'Bus 01', route: 'Mahantesh Nagar', latitude: null, longitude: null, accuracy: null, speed: null, heading: null, timestamp: null, status: 'offline' },
    { busId: 'BUS_02', name: 'Bus 02', route: 'CBT', latitude: null, longitude: null, accuracy: null, speed: null, heading: null, timestamp: null, status: 'offline' },
  ];
  const daily = [
    { date: '2026-12-07', busId: 'BUS_01', tripCount: 2, totalDistanceKm: 20.5, totalDurationMs: 3600000, maxSpeedKmh: 54, lastTripAt: 1000 },
    { date: '2026-12-06', busId: 'BUS_01', tripCount: 1, totalDistanceKm: 9.5, totalDurationMs: 1800000, maxSpeedKmh: 48, lastTripAt: 900 },
  ];

  const perBus = buildPerBusAnalyticsBreakdown(buses, daily);
  assert.equal(perBus[0].tripCount, 3);
  assert.equal(perBus[0].totalDistanceKm, 30);
  assert.equal(perBus[0].avgDistancePerTripKm, 10);
  assert.equal(perBus[0].maxSpeedKmh, 54);
  assert.equal(perBus[1].tripCount, 0);

  const trend = buildDailyTrendSummary(['2026-12-07', '2026-12-06'], daily);
  assert.equal(trend[0].activeBusCount, 1);
  assert.equal(trend[0].totalDistanceKm, 20.5);
  assert.equal(trend[1].tripCount, 1);
});

test('buildStudentBusDemand counts only active students by preferredBusId', () => {
  const buses = [
    { busId: 'BUS_01', route: 'Mahantesh Nagar', latitude: null, longitude: null, accuracy: null, speed: null, heading: null, timestamp: null, status: 'offline' },
  ];
  const demand = buildStudentBusDemand(buses, [
    { uid: 's1', name: 'A', email: 'a@jce.ac.in', preferredBusId: 'BUS_01', role: 'student', active: true, createdAt: 1 },
    { uid: 's2', name: 'B', email: 'b@jce.ac.in', preferredBusId: 'BUS_01', role: 'student', active: false, createdAt: 1 },
  ]);
  assert.equal(demand[0].studentCount, 1);
});

test('CSV generators produce valid RFC-4180 CSV headers and rows', () => {
  const tripsCsv = generateTripsCsv([
    {
      tripId: 't1',
      busId: 'BUS_01',
      driverUid: 'u1',
      driverEmail: 'driver01@jce.ac.in',
      routeName: 'Mahantesh Nagar',
      startTime: 1733550000000,
      endTime: 1733551800000,
      durationMs: 1800000,
      distanceKm: 12.345,
      maxSpeedKmh: 50,
      pointsUploaded: 120,
      offlineSyncedCount: 5,
      status: 'completed',
    },
  ]);
  assert.ok(tripsCsv.startsWith('Trip ID,Bus ID,Route,Driver,'));
  assert.ok(tripsCsv.includes('BUS_01,Mahantesh Nagar,driver01@jce.ac.in'));

  const dailyCsv = generateDailyAnalyticsCsv([
    { date: '2026-12-07', busId: 'BUS_01', tripCount: 2, totalDistanceKm: 20, totalDurationMs: 1200000, maxSpeedKmh: 45, lastTripAt: 1733550000000 },
  ]);
  assert.ok(dailyCsv.startsWith('Date (IST),Bus ID,Trips Completed,'));

  const rosterCsv = generateFleetRosterCsv(
    [{ busId: 'BUS_01', name: 'Bus 01', route: 'Mahantesh Nagar', vehicleNumber: 'KA 22 AA 1234', latitude: null, longitude: null, accuracy: null, speed: null, heading: null, timestamp: null, status: 'offline', active: true }],
    [{ uid: 'd1', name: 'Balu', email: 'balu@jce.ac.in', busId: 'BUS_01', role: 'driver', active: true }]
  );
  assert.ok(rosterCsv.includes('BUS_01,Bus 01,Mahantesh Nagar,KA 22 AA 1234,Active,Balu,balu@jce.ac.in,d1,Active'));

  const studentsCsv = generateStudentsCsv([
    { uid: 's1', name: 'Riya', email: 'riya@jce.ac.in', usn: '2JI23CS010', preferredBusId: 'BUS_03', role: 'student', active: true, createdAt: 1733550000000 },
  ]);
  assert.ok(studentsCsv.includes('s1,Riya,riya@jce.ac.in,2JI23CS010,BUS_03,Active'));
});
