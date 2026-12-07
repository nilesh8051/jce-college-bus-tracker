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

test('drivers node enforces bus isolation and admin-only writes', () => {
  assert.match(rules.drivers.$uid['.write'], /admins.*active.*=== true/);
  assert.match(rules.buses.$busId['.write'], /drivers.*busId.*=== \$busId/);
  assert.match(rules.buses.$busId['.validate'], /driverUid.*=== auth\.uid/);
});

test('students node prevents role escalation, deletion bypass, and email spoofing', () => {
  const writeRule = rules.students.$uid['.write'];
  assert.match(writeRule, /newData\.exists\(\)/);
  assert.match(writeRule, /auth\.token\.email/);
  assert.match(writeRule, /role.*=== 'student'/);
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
});
