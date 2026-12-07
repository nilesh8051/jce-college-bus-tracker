# JCE College Bus Tracker — Phase 1 Technical Audit

**Audit Date:** 2026-12-07  
**Branch:** `feat/native-ecosystem`  
**Safe Backup Location:** [`backup/pwa-original/`](../backup/pwa-original/)  
**Live Reference URL:** `https://jce-college-bus-tracker.netlify.app/`  
**Firebase Project ID:** `jce-college-bus-tracker-9e092`  

---

## 1. Executive Summary

The existing **JCE College Bus Tracker** is a static HTML/CSS/Vanilla JS Progressive Web App (PWA) backed by **Firebase Authentication** and **Firebase Realtime Database (RTDB)** on the **Spark (₹0) Free Tier**, using **Leaflet 1.9.4 + OpenStreetMap** for live mapping.

The PWA already establishes strong domain foundations that **must be preserved**:
- Confirmed 10-bus fleet (`BUS_01` through `BUS_10`) with route names, driver names, and vehicle registration numbers.
- Authoritative pickup stop sequences for all 10 routes terminating at **JAIN College Campus** (`15.796169, 74.473989`).
- Driver-isolated RTDB write security rules (`/buses/$busId` writable only by the UID mapped in `/drivers/$uid/busId`).
- Consistent JCE visual identity (Deep Navy `#071426`/`#0b152d`, Gold `#F5A900`/`#f59e0b`, Royal Blue `#2563EB`) and brand assets (`assets/logo.png`, `assets/jce-bus-tracker-logo.png`, `assets/college-bus.png`).

However, migrating to a **native Android 3-app ecosystem** (`Student`, `Driver`, `Admin`) solves critical limitations of the browser PWA:
1. **Background GPS Suspension:** Mobile browsers throttle or kill `navigator.geolocation.watchPosition()` when the screen locks or the browser moves to the background, even with the Screen Wake Lock API.
2. **Zero Offline Queueing:** `js/driver.js` drops location updates when mobile data drops (`navigator.onLine === false` or RTDB disconnected).
3. **No Student Accounts or Notifications:** `student.html` has no registration/authentication flow and cannot deliver native background/arrival alerts.
4. **No Admin Portal:** Fleet, driver, bus, route, and analytics management currently require manual edits to `js/firebase-config.js`, `index.html`, and Firebase Console JSON.
5. **Hardcoded Duplication:** Route stops and bus metadata are duplicated between `js/firebase-config.js` (`APP_CONFIG`) and static HTML in `index.html`.

---

## 2. Repository, Git & Backup Audit

### 2.1 Git State Before Phase 1
- Original branch: `main` at commit `6c489ec` (`Initial production deployment`).
- Remote `origin`: `https://github.com/nilesh8051/jce-college-bus-tracker.git`.
- Uncommitted working-tree enhancements on disk (not yet committed to `main`):
  - Modified: `index.html`, `student.html`, `driver.html`, `css/style.css`, `css/student.css`, `css/driver.css`, `js/firebase-config.js`, `js/auth.js`, `js/student.js`, `js/driver.js`, `data/database_seed.json`.
  - Untracked: `assets/`, `css/splash.css`, `js/splash.js`, `scratch/` (gitignored).

### 2.2 Backup & Branch Actions Completed
- Created isolated Git branch `feat/native-ecosystem` directly from the working state so `main` remains untouched at `6c489ec`.
- Created verbatim local backup copy at `backup/pwa-original/` containing all 28 original workspace files (`index.html`, `student.html`, `driver.html`, `css/*`, `js/*`, `data/*`, `assets/*`, `scratch/*`, `.firebaserc`, `firebase.json`, `database.rules.json`, `README.md`, `.gitignore`).

---

## 3. Complete File Inventory & Findings

| File / Directory | Purpose in Existing PWA | Key Findings & Migration Notes |
| :--- | :--- | :--- |
| [index.html](../index.html) | Landing page, splash screen, portal links, 10-route preview cards | Duplicates all 10 route stop sequences in static HTML; connects to `/buses` RTDB listener to show `Active Route` vs `Assigned Route` chips. |
| [student.html](../student.html) | Student live map & bus directory UI | Open access (no login); 2x2 metrics (`FLEET`, `LIVE`, `DELAYED`, `OFFLINE`), search bar, Leaflet map, selected bus panel with expandable stops, bottom nav (`HOME`, `BUSES`, `MAP`, `ROUTES`). Includes Umami analytics script. |
| [driver.html](../driver.html) | Driver login + dark-mode cockpit HUD | Email/password sign-in, password reset modal, big `START TRIP`/`STOP TRIP` buttons, speed/accuracy/lat/lng/heading HUD, Indoor Test Mode toggle, telemetry diagnostics card. |
| [js/firebase-config.js](../js/firebase-config.js) | Firebase SDK init + `APP_CONFIG` single source of truth | Contains Firebase web config (`jce-college-bus-tracker-9e092`), `BUSES` array (`BUS_01`–`BUS_10`), `ROUTES` dictionary with stop lists, and GPS/freshness thresholds. |
| [js/auth.js](../js/auth.js) | Driver AuthService (`onAuthStateChanged` + RTDB `/drivers/{uid}` check) | Enforces strict `/drivers/{uid}` lookup (`REGISTERED`, `NOT_REGISTERED`, `INACTIVE_DRIVER`, `INVALID_MAPPING`, `READ_ERROR`). **Note:** `README.md` mentions email inference fallback, but `js/auth.js` intentionally removed it. |
| [js/driver.js](../js/driver.js) | GPS watcher, accuracy gate, throttle, RTDB writer | Accuracy limit `80m` (or `500m` in Indoor Test Mode); min interval `3000ms`; min distance `3m` or `10s` heartbeat; uses `WakeLock` API; writes `/buses/{busId}`; sets `status: "offline"` on Stop Trip. **No offline queue**, **no foreground service**. |
| [js/student.js](../js/student.js) | Leaflet map controller, freshness engine, local student GPS | Evaluates `live` (`<= 30s`), `stale` (`30s–120s`), `offline` (`> 120s` or `status === 'offline'` or `active === false`). Computes Haversine distance locally from student GPS (never sent to Firebase). Attempts unauthenticated read on `/drivers/{driverUid}` (fails silently per rules). |
| [js/splash.js](../js/splash.js) & [css/splash.css](../css/splash.css) | 2.8s animated branded splash screen | Animates `assets/college-bus.png` across screen with yellow progress bar and `assets/jce-bus-tracker-logo.png`. |
| [css/style.css](../css/style.css), [css/student.css](../css/student.css), [css/driver.css](../css/driver.css) | Design system & responsive layouts | Defines JCE Navy, Gold, Blue, Emerald, Slate tokens and `Manrope`/`Inter` typography. |
| [data/database_seed.json](../data/database_seed.json) | Initial RTDB seed JSON | Seeds `buses` (`BUS_01`–`BUS_10`), 1 sample driver (`7gz17daNXIO03RP6SfnfvrLIkjP2` -> `BUS_01`), and `system` metadata. |
| [data/drivers_seed.json](../data/drivers_seed.json) | Driver seed snippet | Contains the single sample driver record for `BUS_01`. |
| [database.rules.json](../database.rules.json) | RTDB Security Rules | Allows public read on `/buses` and `/system`; restricts `/buses/$busId` writes to matched driver UID; allows driver self-read on `/drivers/$uid` (`write: false`). |
| [firebase.json](../firebase.json) & [.firebaserc](../.firebaserc) | Firebase Hosting & project alias | Project `jce-college-bus-tracker-9e092`; database region `asia-southeast1`. |
| [assets/](../assets/) | Brand images | `logo.png`, `jce-bus-tracker-logo.png`, `college-bus.png` (`2172x724`, 3:1 ratio). |
| [scratch/](../scratch/) | Node-based DOM/logic verification scripts | 6 JS test scripts (`test_driver_logo.js`, `test_routes_and_nav.js`, `test_routes_autoscroll.js`, `test_student_app_logic.js`, `test_student_redesign.js`, `test_visual_polish.js`). |

---

## 4. Firebase & Data Model Audit

### 4.1 Existing Firebase Project Configuration
- **Project ID:** `jce-college-bus-tracker-9e092`
- **RTDB URL:** `https://jce-college-bus-tracker-9e092-default-rtdb.asia-southeast1.firebasedatabase.app`
- **Auth Domain:** `jce-college-bus-tracker-9e092.firebaseapp.com`
- **Storage Bucket:** `jce-college-bus-tracker-9e092.firebasestorage.app`
- **Auth Provider Enabled:** Email/Password.

### 4.2 Existing RTDB Paths & Payload Schemas
1. **`/buses/{busId}`** (`BUS_01`–`BUS_10`)
   - **Seed keys:** `busId`, `name`, `route`, `latitude`, `longitude`, `accuracy`, `speed`, `heading`, `timestamp`, `status`
   - **Driver live write keys (`js/driver.js`):** `busId`, `latitude`, `longitude`, `accuracy`, `speed` (km/h), `heading` (`number | null`), `timestamp` (epoch ms), `status` (`"live" | "offline"`), `active` (`boolean`), `driverUid`, `driverEmail`, `indoorTest` (`boolean`).
2. **`/drivers/{uid}`**
   - **Keys observed:** `name`, `email`, `busId`, `role` (`"driver"`), `active` (`boolean`), optional `route`.
3. **`/system`**
   - **Keys observed:** `appName`, `version`, `lastUpdated`.

### 4.3 Fleet & Route Inventory (`BUS_01`–`BUS_10`)
From `js/firebase-config.js`:

| Bus ID | Route Name | Driver Name | Vehicle Number | Stop Count | Verified Stop Coords |
| :--- | :--- | :--- | :--- | :---: | :--- |
| `BUS_01` | Mahantesh Nagar | Balu | `KA 22 AA (incomplete)` | 19 | Only Stop 19 (JAIN College Campus) |
| `BUS_02` | CBT | Shridhar | `KA 22 C 3082` | 13 | Only Stop 13 (JAIN College Campus) |
| `BUS_03` | Ganeshpur | Rohit | `KA 22 C 2811` | 13 | Only Stop 13 (JAIN College Campus) |
| `BUS_04` | APMC | Bharat | `KA 17 C 1801` | 15 | Only Stop 15 (JAIN College Campus) |
| `BUS_05` | Vadagaon | Maruti | `KA 22 B 9236` | 11 | Only Stop 11 (JAIN College Campus) |
| `BUS_06` | Kapileshwar | Atul | `KA 22 AA 8993` | 7 | Only Stop 7 (JAIN College Campus) |
| `BUS_07` | Angol | Nagaraj | `KA 22 C 0904` | 9 | Only Stop 9 (JAIN College Campus) |
| `BUS_08` | R.C. Nagar | Manju | `KA 22 AA 5188` | 11 | Only Stop 11 (JAIN College Campus) |
| `BUS_09` | Virat Hotel | Rudrayya | `KA 22 C 0902` | 6 | Only Stop 6 (JAIN College Campus) |
| `BUS_10` | Machhe | Arjun | `KA 22 C 6519` | 6 | Only Stop 6 (JAIN College Campus) |

### 4.4 Security & Data Gaps Identified
1. **Admin Role Missing:** No `/admins/{uid}` node or admin authorization check exists in `database.rules.json`.
2. **Driver Accounts Incomplete in Seed:** Only 1 UID (`7gz17daNXIO03RP6SfnfvrLIkjP2`) is in `database_seed.json`; `BUS_02`–`BUS_10` need Auth accounts + `/drivers/{uid}` records provisioned via Admin app or Firebase Console.
3. **Unauthenticated `/drivers/{uid}` Read Attempt:** `js/student.js` attempts `db.ref('drivers/' + driverUid).once('value')` which fails against `auth != null && auth.uid === $uid`. The native Student app should read public bus/route fields (`/buses`, `/routes`, `/busDirectory`) rather than `/drivers/{uid}` to avoid permission errors and preserve privacy.
4. **Destructive `.set()` vs `.update()` on `/buses/{busId}`:** `js/driver.js` calls `.set(payload)` on every GPS update, which overwrites `name`, `route`, and `vehicleNumber` if they were stored under `/buses/{busId}`. Native Driver app should use `.update()` on telemetry fields (`latitude`, `longitude`, `accuracy`, `speed`, `heading`, `timestamp`, `status`, `active`, `driverUid`, `driverEmail`, `indoorTest`) or preserve metadata cleanly!
5. **Missing Stop Coordinates:** 100 of 110 stops have `latitude: null, longitude: null, coordinatesStatus: "unconfigured"`. Do **not** fabricate coordinates; preserve `"unconfigured"` status until an Admin pins/updates real coordinates via the Admin app.
6. **Student Account & Registration Node Missing:** Need `/students/{uid}` with strict self-read/write rules (no role escalation) and Admin read/manage access.
7. **Incomplete Vehicle Plate:** `BUS_01` has `"KA 22 AA (incomplete)"`—flag for Admin update.

---

## 5. Local Development Environment Audit

Checked on Windows host during Phase 1:
- **Node.js:** `v26.12.1` (installed)
- **npm:** `11.20.0` (note: PowerShell `npm.ps1` is blocked by Windows Execution Policy; use `npm.cmd` or `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`).
- **Git:** `2.44.0.windows.1` (installed; note: `feat/native-ecosystem` branch created successfully).
- **Python:** `3.11` (installed).
- **Java JDK / Android SDK / `adb`:** **Not currently detected** (`ANDROID_HOME` and `ANDROID_SDK_ROOT` unset; `%LOCALAPPDATA%\Android\Sdk` absent; `java` and `adb` not on `PATH`).
  - **Impact:** JavaScript/TypeScript code, Expo config, Jest unit/integration tests, and GitHub Actions (GitHub Free) APK builds can run immediately; **local Gradle Android APK compilation** in Phase 8 will require installing **JDK 17** and **Android Studio / Android SDK Command-Line Tools** (free). Both local Gradle and free GitHub Actions APK workflows will be documented in `documentation/`.

---

## 6. Risk Register & Guardrails

| Risk | Impact | Mitigation in Native Ecosystem |
| :--- | :--- | :--- |
| Exceeding Firebase Spark 100-connection limit | Students/drivers disconnected | Detach student `/buses` live listener on `AppState` background; load static `/routes` & `/system` with `once()` + local AsyncStorage cache; write only aggregated trip summaries for analytics. |
| Google Maps SDK billing requirement | Violates ₹0 constraint | Use **MapLibre (`@maplibre/maplibre-react-native`)** with free OpenFreeMap vector styles / OSM-compliant raster fallback + tile cache (zero API key, zero credit card). |
| Android Doze / Background GPS kill | Bus pin freezes when driver locks phone | Use native Android **Foreground Service** (`expo-location` + `expo-task-manager` + persistent notification + battery optimization exemption prompt). |
| Driver cellular dead zones (e.g., Peeranwadi/Machhe outskirts) | Lost location updates & broken trip logs | Persist queued GPS fixes locally in SQLite/AsyncStorage (`offlineQueue`) and auto-flush latest live point + trip breadcrumb summary on reconnect. |
| Privilege escalation to Admin | Unauthorized fleet/driver edits | Enforce `/admins/{uid}` read-only from clients (`.write: false`), provisioned only via Firebase Console or trusted owner bootstrap script; never include Admin SDK service account keys in any mobile bundle. |
