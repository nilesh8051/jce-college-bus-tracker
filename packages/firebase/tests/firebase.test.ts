import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  FIREBASE_CONFIG,
  formatFirebaseAuthError,
  formatUtcDateKey,
  getAuthorizedBusIdsForDriver,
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

test('getAuthorizedBusIdsForDriver returns only admin-authorized bus IDs', () => {
  const ids = getAuthorizedBusIdsForDriver({
    uid: 'd1',
    name: 'Balu',
    email: 'balu@jce.ac.in',
    busId: 'BUS_01',
    authorizedRoutes: { BUS_01: true, BUS_02: false, BUS_04: true },
    role: 'driver',
    active: true,
    approvalStatus: 'approved',
  });
  assert.deepEqual(ids, ['BUS_01', 'BUS_04']);
  assert.equal(ids.includes('BUS_02'), false);
  assert.deepEqual(getAuthorizedBusIdsForDriver(null), []);
});

test('PWA HTML & JS pages preserve fixed links, Umami Cloud script, and Makannavar credit', () => {
  const rootDir = path.resolve(__dirname, '../../../..');
  const indexHtml = fs.readFileSync(path.join(rootDir, 'index.html'), 'utf8');
  const studentHtml = fs.readFileSync(path.join(rootDir, 'student.html'), 'utf8');
  const driverHtml = fs.readFileSync(path.join(rootDir, 'driver.html'), 'utf8');
  const authJs = fs.readFileSync(path.join(rootDir, 'js/auth.js'), 'utf8');

  assert.equal(indexHtml.includes('href="#routes"'), false);
  assert.equal(indexHtml.includes('href="#campus-routes-section"'), true);
  assert.equal(driverHtml.includes('2acdfe33-08f4-457b-9ae2-9bbba2f98a4d'), true);
  assert.equal(studentHtml.includes('2acdfe33-08f4-457b-9ae2-9bbba2f98a4d'), true);
  assert.equal(indexHtml.includes('Engineered by Nilesh Makannavar.'), true);
  assert.equal(studentHtml.includes('Engineered by Nilesh Makannavar.'), true);
  assert.equal(driverHtml.includes('Engineered by Nilesh Makannavar.'), true);
  assert.equal(authJs.includes('PENDING_APPROVAL'), true);

  const adminHtml = fs.readFileSync(path.join(rootDir, 'admin.html'), 'utf8');
  const studentJs = fs.readFileSync(path.join(rootDir, 'js/student.js'), 'utf8');
  const sheetsGs = fs.readFileSync(path.join(rootDir, 'scripts/google-sheets-sync/Code.gs'), 'utf8');
  const rootRules = fs.readFileSync(path.join(rootDir, 'database.rules.json'), 'utf8');
  const fbRules = fs.readFileSync(path.join(rootDir, 'firebase/database.rules.json'), 'utf8');

  assert.equal(studentHtml.includes('manifest.json'), true);
  assert.equal(studentHtml.includes('ios-install-banner'), true);
  assert.equal(studentHtml.includes('value="EEE"'), true);
  assert.equal(studentHtml.includes('value="ISE"'), false);
  assert.equal(studentHtml.includes('value="OTHER"'), false);
  assert.equal(studentJs.includes('this.initStudentLocation();'), false);
  assert.equal(studentJs.includes("db.ref('routes').on('value'"), true);
  assert.equal(adminHtml.includes('manifest-admin.json'), true);
  assert.equal(sheetsGs.includes('sendMonthlyFleetReport'), true);
  assert.equal(sheetsGs.includes('archiveAndPruneOldTrips'), true);
  assert.equal(rootRules, fbRules);

  const swJs = fs.readFileSync(path.join(rootDir, 'sw.js'), 'utf8');
  const manifest = JSON.parse(fs.readFileSync(path.join(rootDir, 'manifest.json'), 'utf8'));
  const portalJs = fs.readFileSync(path.join(rootDir, 'js/student-pwa-portal.js'), 'utf8');
  assert.equal(fs.existsSync(path.join(rootDir, 'assets/apple-touch-icon.png')), true);
  assert.equal(fs.existsSync(path.join(rootDir, 'assets/pwa-icon-192.png')), true);
  assert.equal(fs.existsSync(path.join(rootDir, 'assets/pwa-icon-512.png')), true);
  assert.equal(manifest.icons[0].src, 'assets/pwa-icon-192.png');
  assert.equal(manifest.icons[1].src, 'assets/pwa-icon-512.png');
  assert.equal(swJs.includes('student-pwa-portal.js'), true);
  assert.equal(portalJs.includes('beforeinstallprompt'), true);
  assert.equal(portalJs.includes('student-maintenance-overlay'), true);
  assert.equal(studentHtml.includes('apple-touch-icon.png'), true);
  assert.equal(studentHtml.includes('pwa-tab-routes'), true);
});
