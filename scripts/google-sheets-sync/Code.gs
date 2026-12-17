/**
 * JCE College Bus Tracker — Free Google Sheets Sync, Monthly Email Reports & Spark Cleanup
 * Zero-cost automation using Google Apps Script (no Firebase Blaze plan needed).
 *
 * Script Properties to configure in Apps Script (Project Settings -> Script Properties):
 *   FIREBASE_DATABASE_URL  = https://jce-college-bus-tracker-9e092-default-rtdb.asia-southeast1.firebasedatabase.app
 *   FIREBASE_DB_SECRET     = <your Firebase RTDB legacy database secret OR short-lived admin token>
 *   FLEET_MANAGER_EMAIL    = <optional fallback email; automatically reads /system/adminContactEmail first>
 *   RETENTION_DAYS         = 30
 */

var TAB_STUDENTS = 'Students';
var TAB_DRIVERS = 'Drivers';
var TAB_BUSES_ROUTES = 'Buses_and_Routes';
var TAB_ISSUES = 'Issues_and_Feedback';
var TAB_TRIP_ARCHIVE = 'Trip_History_Archive';

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('JCE Bus Tracker')
    .addItem('Sync Firebase Now', 'syncAllFromFirebase')
    .addItem('Archive & Cleanup Old Spark Data', 'archiveAndPruneOldTrips')
    .addItem('Send Monthly Fleet Report Now', 'sendMonthlyFleetReport')
    .addSeparator()
    .addItem('Install Auto Triggers (15m + Monthly)', 'setupTriggers')
    .addToUi();
}

function getConfig_() {
  var props = PropertiesService.getScriptProperties();
  var dbUrl = (props.getProperty('FIREBASE_DATABASE_URL') || '').replace(/\/+$/, '');
  var authSecret = props.getProperty('FIREBASE_DB_SECRET') || '';
  var retentionDays = Number(props.getProperty('RETENTION_DAYS') || '30');
  var fallbackEmail = props.getProperty('FLEET_MANAGER_EMAIL') || '';
  if (!dbUrl || !authSecret) {
    throw new Error('Set FIREBASE_DATABASE_URL and FIREBASE_DB_SECRET in Script Properties first.');
  }
  return {
    dbUrl: dbUrl,
    authSecret: authSecret,
    retentionDays: isNaN(retentionDays) || retentionDays < 7 ? 30 : retentionDays,
    fallbackEmail: fallbackEmail
  };
}

function firebaseGet_(path) {
  var cfg = getConfig_();
  var cleanPath = path.replace(/^\/+/, '');
  var url = cfg.dbUrl + '/' + cleanPath + '.json?auth=' + encodeURIComponent(cfg.authSecret);
  var res = UrlFetchApp.fetch(url, { method: 'get', muteHttpExceptions: true });
  var code = res.getResponseCode();
  if (code < 200 || code >= 300) {
    throw new Error('Firebase GET /' + cleanPath + ' failed (' + code + '): ' + res.getContentText());
  }
  var text = res.getContentText();
  return text ? JSON.parse(text) : null;
}

function firebaseDelete_(path) {
  var cfg = getConfig_();
  var cleanPath = path.replace(/^\/+/, '');
  var url = cfg.dbUrl + '/' + cleanPath + '.json?auth=' + encodeURIComponent(cfg.authSecret);
  var res = UrlFetchApp.fetch(url, { method: 'delete', muteHttpExceptions: true });
  var code = res.getResponseCode();
  if (code < 200 || code >= 300) {
    throw new Error('Firebase DELETE /' + cleanPath + ' failed (' + code + ')');
  }
}

function ensureSheet_(name, headers) {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
  }
  if (sheet.getLastRow() === 0 && headers && headers.length) {
    sheet.appendRow(headers);
    sheet.getRange(1, 1, 1, headers.length).setFontWeight('bold').setBackground('#0B152D').setFontColor('#F5A900');
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function overwriteSheet_(name, headers, rows) {
  var sheet = ensureSheet_(name, headers);
  sheet.clearContents();
  sheet.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold').setBackground('#0B152D').setFontColor('#F5A900');
  sheet.setFrozenRows(1);
  if (rows.length > 0) {
    sheet.getRange(2, 1, rows.length, headers.length).setValues(rows);
  }
  return sheet;
}

function fmtTime_(ms) {
  if (!ms || isNaN(Number(ms))) return '';
  return Utilities.formatDate(new Date(Number(ms)), 'Asia/Kolkata', 'yyyy-MM-dd HH:mm:ss');
}

function syncAllFromFirebase() {
  var studentsRaw = firebaseGet_('students') || {};
  var driversRaw = firebaseGet_('drivers') || {};
  var busesRaw = firebaseGet_('buses') || {};
  var routesRaw = firebaseGet_('routes') || {};
  var feedbackRaw = firebaseGet_('feedback') || {};

  // 1. Students tab
  var studentHeaders = [
    'UID', 'Name', 'USN', 'Branch', 'Semester', 'Phone', 'Email',
    'Preferred Bus', 'Preferred Stop', 'Alerts Enabled', 'Alert Radius (m)',
    'Approval Status', 'Active', 'Approved By', 'Approved At', 'Created At', 'Updated At'
  ];
  var studentRows = Object.keys(studentsRaw).map(function (uid) {
    var s = studentsRaw[uid] || {};
    return [
      uid,
      s.name || '',
      s.usn || '',
      s.department || s.branch || '',
      s.semester || '',
      s.phone || '',
      s.email || '',
      s.preferredBusId || '',
      s.preferredStop || '',
      s.alertEnabled === true ? 'YES' : 'NO',
      s.alertRadiusMeters || 1000,
      s.approvalStatus || 'approved',
      s.active !== false ? 'YES' : 'NO',
      s.approvedBy || '',
      fmtTime_(s.approvedAt),
      fmtTime_(s.createdAt),
      fmtTime_(s.updatedAt)
    ];
  });
  overwriteSheet_(TAB_STUDENTS, studentHeaders, studentRows);

  // 2. Drivers tab
  var driverHeaders = [
    'UID', 'Name', 'Phone', 'Email', 'License ID', 'Primary Bus',
    'Assigned Route', 'Authorized Routes', 'Approval Status', 'Active',
    'Approved By', 'Approved At', 'Updated At'
  ];
  var driverRows = Object.keys(driversRaw).map(function (uid) {
    var d = driversRaw[uid] || {};
    var authList = d.authorizedRoutes
      ? Object.keys(d.authorizedRoutes).filter(function (k) { return d.authorizedRoutes[k] === true; }).join(', ')
      : (d.busId || '');
    return [
      uid,
      d.name || '',
      d.phone || '',
      d.email || '',
      d.licenseId || '',
      d.busId || '',
      d.route || '',
      authList,
      d.approvalStatus || 'approved',
      d.active !== false ? 'YES' : 'NO',
      d.approvedBy || '',
      fmtTime_(d.approvedAt),
      fmtTime_(d.updatedAt)
    ];
  });
  overwriteSheet_(TAB_DRIVERS, driverHeaders, driverRows);

  // 3. Buses_and_Routes tab
  var busHeaders = [
    'Bus ID', 'Bus Name', 'Vehicle Number (Fixed)', 'Assigned Route', 'Assigned Driver',
    'Stops Count', 'Stops List', 'Live Status', 'Enabled', 'Speed (km/h)', 'Last GPS Update'
  ];
  var allBusKeys = {};
  Object.keys(busesRaw).forEach(function (k) { allBusKeys[k] = true; });
  Object.keys(routesRaw).forEach(function (k) { allBusKeys[k] = true; });

  var busRows = Object.keys(allBusKeys).sort().map(function (busId) {
    var b = busesRaw[busId] || {};
    var r = routesRaw[busId] || {};
    var stops = Array.isArray(r.stops) ? r.stops : [];
    var stopsText = stops.map(function (st) { return (st.order || '') + '. ' + (st.name || ''); }).join(' | ');
    return [
      busId,
      b.name || busId,
      b.vehicleNumber || '',
      b.route || r.routeName || '',
      b.driverName || '',
      stops.length,
      stopsText,
      b.status || 'offline',
      b.active !== false ? 'YES' : 'NO',
      b.speed != null ? b.speed : 0,
      fmtTime_(b.timestamp)
    ];
  });
  overwriteSheet_(TAB_BUSES_ROUTES, busHeaders, busRows);

  // 4. Issues_and_Feedback tab
  var issueHeaders = [
    'Issue ID', 'Category', 'Student Name', 'USN', 'Email', 'Bus ID',
    'Message', 'Status', 'Resolved By', 'Resolved At', 'Created At'
  ];
  var issueRows = Object.keys(feedbackRaw).map(function (id) {
    var f = feedbackRaw[id] || {};
    return [
      id,
      f.category || 'other',
      f.name || '',
      f.usn || '',
      f.email || '',
      f.busId || '',
      f.message || '',
      f.status || 'open',
      f.resolvedBy || '',
      fmtTime_(f.resolvedAt),
      fmtTime_(f.createdAt)
    ];
  });
  overwriteSheet_(TAB_ISSUES, issueHeaders, issueRows);

  SpreadsheetApp.flush();
}

function archiveAndPruneOldTrips() {
  var cfg = getConfig_();
  var cutoffMs = Date.now() - cfg.retentionDays * 24 * 60 * 60 * 1000;
  var tripsRaw = firebaseGet_('trips') || {};
  var archiveHeaders = [
    'Bus ID', 'Trip ID', 'Driver UID', 'Driver Email', 'Route', 'Direction',
    'Start Stop', 'Start Time', 'End Time', 'Duration (min)', 'Distance (km)',
    'Max Speed (km/h)', 'Points Uploaded', 'Offline Synced', 'Status', 'Archived At'
  ];
  var archiveSheet = ensureSheet_(TAB_TRIP_ARCHIVE, archiveHeaders);

  // Deduplicate existing archived tripIds
  var existingIds = {};
  var lastRow = archiveSheet.getLastRow();
  if (lastRow > 1) {
    var idVals = archiveSheet.getRange(2, 2, lastRow - 1, 1).getValues();
    idVals.forEach(function (r) { if (r[0]) existingIds[String(r[0])] = true; });
  }

  var toAppend = [];
  var pathsToDelete = [];

  Object.keys(tripsRaw).forEach(function (busId) {
    var busTrips = tripsRaw[busId] || {};
    Object.keys(busTrips).forEach(function (tripId) {
      var t = busTrips[tripId] || {};
      var ts = Number(t.endTime || t.startTime || 0);
      if (t.status === 'completed' && ts > 0 && ts < cutoffMs) {
        if (!existingIds[tripId]) {
          toAppend.push([
            busId,
            tripId,
            t.driverUid || '',
            t.driverEmail || '',
            t.routeName || '',
            t.direction || 'to_campus',
            t.startStopName || '',
            fmtTime_(t.startTime),
            fmtTime_(t.endTime),
            Math.round(Number(t.durationMs || 0) / 60000),
            Number(t.distanceKm || 0),
            Number(t.maxSpeedKmh || 0),
            Number(t.pointsUploaded || 0),
            Number(t.offlineSyncedCount || 0),
            t.status || 'completed',
            fmtTime_(Date.now())
          ]);
        }
        pathsToDelete.push('trips/' + busId + '/' + tripId);
      }
    });
  });

  if (toAppend.length > 0) {
    archiveSheet.getRange(archiveSheet.getLastRow() + 1, 1, toAppend.length, archiveHeaders.length).setValues(toAppend);
    SpreadsheetApp.flush();
  }

  // Only delete old Firebase trip nodes AFTER archival has succeeded in Google Sheets
  pathsToDelete.forEach(function (p) {
    firebaseDelete_(p);
  });

  // Also prune /analytics/daily/{YYYY-MM-DD} older than retention period
  var dailyRaw = firebaseGet_('analytics/daily') || {};
  var cutoffDateStr = Utilities.formatDate(new Date(cutoffMs), 'Asia/Kolkata', 'yyyy-MM-dd');
  Object.keys(dailyRaw).forEach(function (dateKey) {
    if (dateKey < cutoffDateStr) {
      firebaseDelete_('analytics/daily/' + dateKey);
    }
  });

  return toAppend.length;
}

function sendMonthlyFleetReport() {
  syncAllFromFirebase();
  var archivedCount = archiveAndPruneOldTrips();

  var cfg = getConfig_();
  var sys = firebaseGet_('system') || {};
  var recipient = sys.adminContactEmail || cfg.fallbackEmail;
  if (!recipient) {
    throw new Error('No recipient email found in /system/adminContactEmail or FLEET_MANAGER_EMAIL.');
  }

  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var studentsCount = Math.max(0, ss.getSheetByName(TAB_STUDENTS).getLastRow() - 1);
  var driversCount = Math.max(0, ss.getSheetByName(TAB_DRIVERS).getLastRow() - 1);
  var busesCount = Math.max(0, ss.getSheetByName(TAB_BUSES_ROUTES).getLastRow() - 1);
  var issuesSheet = ss.getSheetByName(TAB_ISSUES);
  var issuesData = issuesSheet.getLastRow() > 1 ? issuesSheet.getRange(2, 8, issuesSheet.getLastRow() - 1, 1).getValues() : [];
  var openIssues = issuesData.filter(function (r) { return String(r[0]).toLowerCase() === 'open'; }).length;

  var tripsRaw = firebaseGet_('trips') || {};
  var monthStart = new Date();
  monthStart.setDate(1);
  monthStart.setHours(0, 0, 0, 0);
  var prevMonthStart = new Date(monthStart.getTime());
  prevMonthStart.setMonth(prevMonthStart.getMonth() - 1);

  var recentTrips = 0;
  var totalDistKm = 0;
  Object.keys(tripsRaw).forEach(function (busId) {
    var m = tripsRaw[busId] || {};
    Object.keys(m).forEach(function (tid) {
      var t = m[tid] || {};
      var st = Number(t.startTime || 0);
      if (st >= prevMonthStart.getTime()) {
        recentTrips++;
        totalDistKm += Number(t.distanceKm || 0);
      }
    });
  });

  var monthLabel = Utilities.formatDate(new Date(), 'Asia/Kolkata', 'MMMM yyyy');
  var subject = 'JCE Bus Tracker Monthly Fleet Report — ' + monthLabel;
  var htmlBody =
    '<h2>JCE College Bus Tracker — Monthly Fleet Summary (' + monthLabel + ')</h2>' +
    '<ul>' +
    '<li><strong>Fleet Buses Configured:</strong> ' + busesCount + '</li>' +
    '<li><strong>Registered Drivers:</strong> ' + driversCount + '</li>' +
    '<li><strong>Registered Students:</strong> ' + studentsCount + '</li>' +
    '<li><strong>Trips Tracked (Recent Window):</strong> ' + recentTrips + ' (' + totalDistKm.toFixed(1) + ' km)</li>' +
    '<li><strong>Open Student Issues:</strong> ' + openIssues + '</li>' +
    '<li><strong>Old Trips Archived &amp; Pruned from Spark RTDB:</strong> ' + archivedCount + '</li>' +
    '</ul>' +
    '<p>Attached: Full PDF snapshot of your JCE Bus Tracker Google Sheet.</p>' +
    '<p style="color:#64748B;font-size:12px;">Engineered by Nilesh Makannavar &bull; Civil Engineering Student, JCE Belagavi</p>';

  var pdfBlob = ss.getAs('application/pdf').setName('JCE_Fleet_Report_' + monthLabel.replace(/\s+/g, '_') + '.pdf');

  MailApp.sendEmail({
    to: recipient,
    subject: subject,
    htmlBody: htmlBody,
    attachments: [pdfBlob]
  });
}

function setupTriggers() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    ScriptApp.deleteTrigger(t);
  });

  ScriptApp.newTrigger('syncAllFromFirebase')
    .timeBased()
    .everyMinutes(15)
    .create();

  ScriptApp.newTrigger('sendMonthlyFleetReport')
    .timeBased()
    .onMonthDay(1)
    .atHour(8)
    .create();
}
