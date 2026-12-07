# Automated Test Report & Physical Android Device Testing Checklist

**Verification Date:** 2026-12-07  
**Branch:** `feat/native-ecosystem`

---

## 1. Automated Verification Results (Executed in Workspace)

All automated TypeScript checks and unit/integration test suites ran against the final workspace code using `npm.cmd run typecheck` and `npm.cmd run test`:

| Workspace / Suite | Check Type | Result | Observed Details |
| :--- | :--- | :--- | :--- |
| `@jce/common-services` | TypeScript (`tsc --noEmit`) + Unit Tests | **PASSED (9 / 9)** | Fleet constants `BUS_01`–`BUS_10`, 10 routes/campus endpoints, Haversine distance, freshness thresholds (`live`/`stale`/`offline`), priority sorting, search filter, GPS accuracy/throttle filter, `OfflineGpsQueue`, CSV escaping |
| `@jce/firebase` | TypeScript (`tsc --noEmit`) + Unit Tests | **PASSED (5 / 5)** | Firebase project config preservation (`jce-college-bus-tracker-9e092`), `/buses` & `/routes` snapshot merging, IST date key formatting, Auth error mapping |
| `@jce/shared-ui` | TypeScript (`tsc --noEmit`) | **PASSED** | JCE theme tokens, `BrandHeader`, `StatusChip`, `MetricCard`, `JceButton`, `BusSummaryCard`, `BrandedSplashOverlay`, state views |
| `@jce/student-app` | TypeScript (`tsc --noEmit`) + Unit Tests | **PASSED (3 / 3)** | Fleet metrics aggregation, bus live transition alerts, proximity radius alerts & offline guard |
| `@jce/driver-app` | TypeScript (`tsc --noEmit`) + Unit Tests | **PASSED (3 / 3)** | `processIncomingGpsFix` live upload, offline queueing during dropout + auto-flush on reconnect, fallback queueing when Firebase write fails |
| `@jce/admin-app` | TypeScript (`tsc --noEmit`) + Unit Tests | **PASSED (7 / 7)** | Real-data overview counts, daily/trip rollups (0 on empty data), GPS accuracy classification, 7-day IST trend, student demand, all 4 CSV report generators |
| `firebase/tests/rules-security.test.js` | Security Rule Verification | **PASSED (6 / 6)** | JSON validity, catch-all `$other` deny, `/admins` `.write: false`, driver bus isolation & `driverUid` check, student anti-escalation/anti-delete-bypass, append-only `/auditLogs`, `.indexOn` indexes |

**Total Automated Tests Passed:** **33 / 33**  
**Local Gradle APK Build Status:** **NOT RUN LOCALLY** — JDK 17 and Android SDK (`ANDROID_HOME`) are not yet installed on this Windows host; use `.github/workflows/android-apks.yml` (free GitHub Actions) or install JDK 17 + Android SDK per [`05-apk-build-signing-install-guide.md`](05-apk-build-signing-install-guide.md).

---

## 2. Physical Android Device Testing Protocol (`PENDING PHYSICAL DEVICE TEST`)

> **Important:** None of the physical-device items below have been executed yet because real Android phones and GPS hardware movement are required. Run through each check with your APKs installed and mark `[x]` only after observing the real result.

### A. Driver App — Background GPS & Screen Lock (`com.jce.bustracker.driver`)
- [ ] **Auth & Assignment:** Sign in as `driver01@...` and confirm assigned bus (`BUS_01`) and route (`Mahantesh Nagar`) load from `/drivers/{uid}`. Confirm an unregistered UID is blocked cleanly.
- [ ] **Permissions:** Tap **START TRIP** → grant Notification permission, Foreground Location, and Background Location (**"Allow all the time"**). Disable Battery Optimization for **JCE Driver** in Android Battery Settings.
- [ ] **Foreground Notification:** Verify persistent notification (`JCE Driver • BUS 01 LIVE`) remains visible in the Android shade while tracking.
- [ ] **Screen-Locked GPS (Critical):** Lock the driver phone screen and walk/drive for **10–15 minutes**. Confirm on a second phone running **JCE Bus Tracker (Student)** that `BUS_01` continues moving smoothly and stays `LIVE` (`< 30s` age) the entire time.
- [ ] **App Minimized / Switch App:** Open Google Maps or Phone dialer while **JCE Driver** is tracking; verify telemetry updates continue.
- [ ] **Offline Queue & Auto-Sync:** While a trip is active, turn ON **Airplane Mode** (or disable Mobile Data + Wi-Fi) for 2 minutes while moving. Verify `Offline Sync Queue` count increases in the HUD. Turn Mobile Data back ON and verify the queued count flushes to `0`, live location jumps to current position, and trip distance updates in Firebase.
- [ ] **Stop Trip:** Tap **STOP TRIP** → confirm foreground notification disappears, `/buses/BUS_01` immediately shows `OFFLINE`, and a real completed record is saved under `/trips/BUS_01/{tripId}` and `/analytics/daily/{date}/BUS_01`.

### B. Student App — Live Tracking & Alerts (`com.jce.bustracker.student`)
- [ ] **Splash & Auth/Guest:** Verify animated JCE bus splash plays smoothly. Test both **Register Student Account** (creating `/students/{uid}`) and **Continue as Guest**.
- [ ] **MapLibre Map & Campus:** Confirm OpenFreeMap vector tiles load over Belagavi, JCE Campus pin appears at `15.796169, 74.473989`, and live/delayed/offline bus pins render cleanly.
- [ ] **Student GPS & Proximity:** Tap **My Location** → confirm blue student dot appears and Selected Bus Card updates Haversine distance (`m` / `km`). Confirm student coordinates are NOT written to Firebase.
- [ ] **Search & Route Stops:** Search for `"Peeranwadi"` or `"Gogte College"` and verify matching buses filter instantly; expand Route Stops timeline.
- [ ] **Local Alerts:** Enable alert for `BUS_01` (1 km radius) and confirm local notification fires when `BUS_01` starts or enters 1 km.

### C. Super Admin App — Fleet Control & CSV Export (`com.jce.bustracker.admin`)
- [ ] **Security Gate:** Attempt to sign in with a non-admin student/driver account → confirm **SUPER ADMIN ACCESS REQUIRED** block screen appears and no data is exposed.
- [ ] **Authorized Admin:** Sign in with your `/admins/{uid}` account → verify Overview shows real student/driver/bus counts and Live Fleet Map displays active buses.
- [ ] **Bus & Route CRUD:** Update `BUS_01` incomplete vehicle number, add/edit a test stop, and verify changes appear in Student app and `/auditLogs`.
- [ ] **Driver Assignment:** Reassign a driver UID to a bus and confirm Driver app reflects the updated assignment on next sign-in.
- [ ] **Real-Data Analytics & CSV Export:** After completing at least one real driver trip, open **System → Analytics**, confirm real trip count/distance/speed appear, tap **Export Trips CSV**, and open the exported `.csv` in Google Sheets / Excel.

### D. Full 10-Bus Fleet Verification (`BUS_01` – `BUS_10`)
Confirm each route's driver account, bus mapping, and live broadcast on physical devices:
- [ ] `BUS_01` — Mahantesh Nagar
- [ ] `BUS_02` — CBT
- [ ] `BUS_03` — Ganeshpur
- [ ] `BUS_04` — APMC
- [ ] `BUS_05` — Vadagaon
- [ ] `BUS_06` — Kapileshwar
- [ ] `BUS_07` — Angol
- [ ] `BUS_08` — R.C. Nagar
- [ ] `BUS_09` — Virat Hotel
- [ ] `BUS_10` — Machhe
