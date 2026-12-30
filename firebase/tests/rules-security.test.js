const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const rulesPath = path.resolve(__dirname, '../database.rules.json');
const rulesJson = JSON.parse(fs.readFileSync(rulesPath, 'utf8'));
const rules = rulesJson.rules;

test('firebase/database.rules.json is valid and denies unknown root paths', () => {
  assert.ok(rules);
  assert.deepEqual(rules.$other, { '.read': false, '.write': false });
});

test('admins node forbids all client writes to prevent self-promotion', () => {
  assert.equal(rules.admins['.write'], false);
  assert.equal(rules.admins.$uid['.write'], false);
  assert.match(rules.admins['.read'], /admins.*active.*=== true/);
});

test('drivers node enforces bus isolation, approval gate, and admin-only approval writes', () => {
  const driverWrite = rules.drivers.$uid['.write'];
  assert.match(driverWrite, /admins.*active.*=== true/);
  assert.match(driverWrite, /approvalStatus.*=== 'pending'/);
  assert.match(rules.buses.$busId['.write'], /drivers.*busId.*=== \$busId/);
  assert.match(rules.buses.$busId['.write'], /approvalStatus.*!== 'pending'/);
  assert.match(rules.buses.$busId['.validate'], /driverUid.*=== auth\.uid/);
});

test('students node prevents self-approval, role escalation, deletion bypass, and email spoofing', () => {
  const writeRule = rules.students.$uid['.write'];
  assert.match(writeRule, /newData\.exists\(\)/);
  assert.match(writeRule, /auth\.token\.email/);
  assert.match(writeRule, /role.*=== 'student'/);
  assert.match(writeRule, /approvalStatus.*=== 'pending'/);
  assert.match(writeRule, /data\.child\('active'\)\.val\(\)/);
});

test('auditLogs are strictly append-only and trips cannot be deleted by drivers', () => {
  const auditWrite = rules.auditLogs.$logId['.write'];
  assert.match(auditWrite, /!data\.exists\(\)/);
  assert.match(auditWrite, /newData\.exists\(\)/);
  assert.match(auditWrite, /actorUid.*=== auth\.uid/);

  const tripWrite = rules.trips.$busId.$tripId['.write'];
  assert.match(tripWrite, /newData\.exists\(\)/);
  assert.match(tripWrite, /driverUid.*=== auth\.uid/);
});

test('indexes are configured for queries to avoid unindexed scans', () => {
  assert.ok(Array.isArray(rules.buses['.indexOn']));
  assert.ok(rules.trips.$busId['.indexOn'].includes('startTime'));
  assert.ok(rules.auditLogs['.indexOn'].includes('timestamp'));
  assert.ok(rules.drivers.$uid['.write'].includes("approvalStatus').val() === 'pending'"));
  assert.ok(rules.drivers.$uid['.write'].includes("!newData.hasChild('authorizedRoutes')"));
  assert.ok(rules.buses.$busId['.write'].includes('authorizedRoutes'));
  assert.ok(rules.students.$uid.department['.write'].includes("approvalStatus').val() !== 'pending'"));
  assert.ok(rules.students.$uid.alertEnabled['.write'].includes("approvalStatus').val() !== 'rejected'"));
  assert.ok(rules.feedback && rules.feedback.$feedbackId['.write'].includes("status').val() === 'open'"));
  assert.ok(rules.deletedUsers && rules.deletedUsers.$uid['.write'].includes('admins'));
  assert.ok(rules.students.$uid['.read'].includes('deletedUsers'));
  assert.ok(rules.buses.$busId['.write'].includes("driverUid').val() === auth.uid"));
});

test('rushDriving settings and alerts enforce admin-only reads/settings and approved-driver alert creation', () => {
  assert.ok(rules.settings && rules.settings.rushDriving);
  assert.match(rules.settings.rushDriving['.read'], /auth != null/);
  assert.match(rules.settings.rushDriving['.write'], /admins.*active.*=== true/);

  assert.ok(rules.alerts && rules.alerts.rushDriving);
  assert.match(rules.alerts.rushDriving['.read'], /admins.*active.*=== true/);
  assert.match(rules.alerts.rushDriving['.write'], /admins.*active.*=== true/);
  assert.ok(Array.isArray(rules.alerts.rushDriving['.indexOn']));
  const alertWrite = rules.alerts.rushDriving.$alertId['.write'];
  assert.match(alertWrite, /drivers.*approvalStatus.*!== 'pending'/);
  assert.match(alertWrite, /status.*=== 'unread'/);
  assert.match(alertWrite, /!data\.exists\(\)/);
  assert.match(rules.alerts.rushDriving.$alertId['.validate'], /<= 150/);
});

test('buses enforce speed <= 150 bounds and adminTokens restrict tokens to owning active admin', () => {
  assert.match(rules.buses.$busId['.validate'], /<= 150/);
  assert.ok(rules.adminTokens);
  assert.equal(rules.adminTokens['.read'], false);
  assert.match(rules.adminTokens.$uid['.read'], /auth\.uid === \$uid/);
  assert.match(rules.adminTokens.$uid.$deviceId['.write'], /admins.*active.*=== true/);
});
