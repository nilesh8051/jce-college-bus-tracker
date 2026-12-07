# JCE College Bus Tracker — Native Android Ecosystem Migration Plan

**Target Architecture:** Monorepo (`apps/student`, `apps/driver`, `apps/admin`, `packages/*`, `firebase/`, `documentation/`)  
**Target Platform:** Native Android APKs via **React Native + Expo Development Builds (Prebuild / Local Gradle + GitHub Actions Free)**  
**Cost Constraint:** Strictly **₹0 / Month** (Firebase Spark Free Tier, Open-Source Mapping, Local/GitHub Free Builds, Direct APK Distribution)

---

## 1. Target Monorepo Architecture

```text
jce-bus-tracker/
├── apps/
│   ├── student/                 # com.jce.bustracker.student — "JCE Bus Tracker"
│   ├── driver/                  # com.jce.bustracker.driver  — "JCE Driver"
│   └── admin/                   # com.jce.bustracker.admin   — "JCE Fleet Admin"
├── packages/
│   ├── shared-ui/               # JCE Theme (Navy/Gold/Blue), StatusChips, BrandHeader, Splash, Error/Empty states
│   ├── firebase/                # Firebase App/Auth/RTDB client setup, typed schema, RTDB hooks & listeners
│   └── common-services/         # Haversine, Freshness Engine, Offline Queue, Route/Stop helpers, CSV formatter
├── firebase/
│   ├── database.rules.json      # Hardened role-based RTDB rules (student / driver / admin)
│   ├── firebase.json            # Firebase config pointing to firebase/database.rules.json
│   ├── .firebaserc              # Project alias: jce-college-bus-tracker-9e092
│   └── seed/                    # Seed scripts & JSON (preserving BUS_01–BUS_10)
├── documentation/               # Audit, migration plan, architecture, setup, APK build & test reports
├── backup/
│   └── pwa-original/            # Frozen 1:1 backup of original working PWA
└── (original root PWA files preserved untouched on `main` and in `backup/pwa-original/`)
```

> **Note on Workspace Tooling:** Use **npm workspaces** (`npm.cmd`) compatible with Node.js already installed on the machine, with strict TypeScript across all apps and shared packages.

---

## 2. Preserving Existing Firebase Project & Schema Compatibility

All 3 native apps connect to the existing Firebase project **`jce-college-bus-tracker-9e092`**:
- **Backward Compatibility:** Live PWA (`https://jce-college-bus-tracker.netlify.app/`) and native Android apps share the **same** `/buses/{busId}` and `/drivers/{uid}` RTDB paths so both can run side by side during transition!
- **Critical Improvement:** Native Driver app uses `.update()` on `/buses/{busId}` telemetry fields (`latitude`, `longitude`, `accuracy`, `speed`, `heading`, `timestamp`, `status`, `active`, `driverUid`, `driverEmail`, `indoorTest`, `isOfflineSync`) instead of `.set()`, preserving bus metadata (`name`, `route`, `vehicleNumber`) stored under `/buses/{busId}`.

### Planned RTDB Schema (Spark-Optimized)

| Path | Read Access | Write Access | Purpose |
| :--- | :--- | :--- | :--- |
| `/buses/{busId}` | Public / Authenticated | Assigned active Driver (`BUS_XX`) OR Active Admin | Live bus telemetry + metadata (`BUS_01`–`BUS_10`, plus admin-added buses) |
| `/drivers/{uid}` | Own driver UID OR Active Admin | Active Admin only | Driver profile, assigned `busId`, `route`, `active`, `phone`, `vehicleNumber` |
| `/students/{uid}` | Own student UID OR Active Admin | Own student UID (restricted fields, no role field) OR Active Admin | Student registration (`name`, `usn`, `email`, `preferredBusId`, `stopName`, `active`, `createdAt`) |
| `/admins/{uid}` | Own admin UID OR Active Admin | **`false` (Console / Owner Bootstrap only)** | Trusted Super Admin registry (`{ email, name, role: "super_admin", active: true }`) |
| `/routes/{busId}` | Public / Authenticated | Active Admin only | Authoritative route name & ordered stops (`order`, `name`, `latitude`, `longitude`, `coordinatesStatus`) |
| `/trips/{busId}/{tripId}` | Assigned Driver OR Active Admin | Assigned Driver (create/update own trip) OR Active Admin | Real trip summaries (`startTime`, `endTime`, `durationMs`, `distanceKm`, `maxSpeedKmh`, `pointsUploaded`, `offlineSyncedCount`, `driverUid`) |
| `/analytics/daily/{YYYY-MM-DD}/{busId}` | Active Admin | Written transactionally on trip stop by Driver OR Admin | Pre-aggregated daily stats (`tripCount`, `totalDistanceKm`, `totalDurationMs`, `maxSpeedKmh`) to avoid reading thousands of raw GPS logs |
| `/auditLogs/{logId}` | Active Admin | Active Admin (append-only validated) | Admin actions log (`actorUid`, `action`, `target`, `timestamp`, `details`) |
| `/system` | Public / Authenticated | Active Admin only | App config (`appName`, `version`, `maintenanceMode`, `liveThresholdMs`, `staleThresholdMs`, `announcement`) |

---

## 3. Strict ₹0 / Spark Free Tier Strategy

| Component | Free Solution | Why It Stays ₹0 |
| :--- | :--- | :--- |
| **Database & Auth** | Firebase Spark Plan (RTDB + Email/Password Auth) | ₹0/month. Optimized via `once()` + local cache for `/routes` & `/system`, listener detach when Student app backgrounds, and pre-aggregated `/trips` & `/analytics/daily`. |
| **Maps & Tiles** | `@maplibre/maplibre-react-native` + OpenFreeMap vector style (`https://tiles.openfreemap.org/styles/liberty`) with OSM attribution | 100% open-source, zero Google Maps API key, zero GCP billing account required, hardware-accelerated native Android GL rendering + built-in disk tile cache. |
| **Background GPS** | `expo-location` + `expo-task-manager` + Android Foreground Service | Built into Expo / Android OS (`ACCESS_FINE_LOCATION`, `ACCESS_BACKGROUND_LOCATION`, `FOREGROUND_SERVICE_LOCATION`). |
| **Offline Queue** | `@react-native-async-storage/async-storage` (or `expo-sqlite`) | Local device persistence for queued GPS fixes during cellular dropouts; auto-flushes on reconnect. |
| **Notifications** | `expo-notifications` (Local Notifications + foreground service channel) + optional free FCM | Driver foreground service notification is local OS-level (₹0). Student bus arrival/status-change alerts run locally when tracking or via free FCM without Cloud Functions. |
| **APK Builds & CI** | Local Android Gradle (`./gradlew assembleRelease`) + GitHub Actions Free (2,000 min/month) | Zero EAS paid build queues needed; unlimited local APK builds and free GitHub CI builds. |

---

## 4. App Specifications

### 4.1 Student App (`apps/student` — `com.jce.bustracker.student`)
- **Branding:** Preserves JCE animated splash (`assets/jce-bus-tracker-logo.png` & `assets/college-bus.png`), Navy/Gold/Blue palette, `Connect • Track • Arrive`.
- **Auth & Access Flow:**
  - Student Registration (Name, USN/College ID, Email, Password, Preferred Bus `BUS_01`–`BUS_10`) & Sign In via Firebase Auth + `/students/{uid}` profile.
  - Also supports **"Continue as Guest / Quick Track"** mode (configurable in `/system`) so existing students who only want immediate map access aren't locked out while registered students get saved preferred bus, stop alerts, and profile management!
- **Features:**
  - Live Fleet Overview (`Total`, `Live`, `Delayed`, `Offline`) auto-sorted (`Live -> Delayed -> Offline`).
  - Interactive MapLibre map with JCE Campus landmark (`15.796169, 74.473989`), pulsing live bus markers, student GPS blue dot (`100% client-side`, never uploaded), verified route stop pins, and full-screen map mode.
  - Search & filter by bus ID, route name, or any stop name.
  - Selected Bus Card with speed, Haversine distance, driver name, last update freshness, expandable route stop timeline, and local proximity/status alert toggle (e.g., notify when favorite bus goes `LIVE` or enters `< 1 km`).
  - Clean loading skeletons, offline banner, and retry/error states.

### 4.2 Driver App (`apps/driver` — `com.jce.bustracker.driver`)
- **Branding:** High-contrast dark cockpit (`#070e1e`) for glare-free dashboard mounting.
- **Auth & Authorization:** Email/Password login + strict `/drivers/{uid}` check (`active !== false`, valid `busId`) + Password Reset.
- **Native Background GPS Engine (No `setInterval`, No WebView):**
  - Uses `Location.startLocationUpdatesAsync(TASK_NAME, ...)` backed by `TaskManager.defineTask(...)` and a native **Android Foreground Service** with a persistent non-dismissible notification showing bus ID, live speed, and queue status.
  - Works reliably when **screen is locked**, **app is minimized**, or **another app (e.g., navigation) is in foreground**.
  - Requests `FOREGROUND` then `BACKGROUND` location permissions with clear beginner-friendly rationale dialogs + battery optimization guidance.
  - Preserves accuracy gate (`<= 80m` production / `<= 500m` Indoor Test Mode), `3s` minimum transmit interval, `3m` movement / `10s` heartbeat rules.
- **Offline Queue & Auto-Sync:**
  - Monitors connectivity via `@react-native-community/netinfo` + RTDB `.info/connected`.
  - When offline, queues GPS points locally (persisted across app restarts) with timestamps and trip metadata.
  - On reconnect, immediately pushes the latest live fix to `/buses/{busId}` (if trip active) and computes accurate distance/duration stats for `/trips/{busId}/{tripId}` before clearing the queue.
- **Diagnostics HUD:** Displays GPS lock state, accuracy, network/Firebase connection, queued offline point count, last fix time, last upload time, and UID.

### 4.3 Super Admin App (`apps/admin` — `com.jce.bustracker.admin`)
- **Security:** Strict Super Admin gate verifying Firebase Auth + `/admins/{uid}/active === true`. Zero client-side self-registration as admin.
- **Features:**
  1. **Overview Dashboard:** Real-time counts for Total Students, Total Drivers, Total Buses, Active/Live vs Delayed vs Offline buses, and today's real-data trip summary.
  2. **Live Fleet Map:** View all buses simultaneously on MapLibre with tap-to-inspect telemetry & GPS freshness status.
  3. **Bus & Route Management:** Add/Edit/Deactivate buses (preserving `BUS_01`–`BUS_10`), update vehicle numbers (e.g., fix `BUS_01` incomplete plate), manage route names & ordered stops, and optionally pin verified stop coordinates on map.
  4. **Driver Management & Assignment:** View/edit driver profiles, assign/reassign `busId` & route, activate/deactivate drivers, and view provisioning instructions/helper for creating Auth credentials safely without putting Admin SDK secrets in the app.
  5. **Student Management:** Search, inspect, activate/deactivate registered students and view preferred bus distribution.
  6. **Trip History, Real Analytics & CSV Export:** Inspect real recorded trips (`/trips`), daily fleet utilization (`/analytics/daily`), GPS health/accuracy diagnostics, system config (`/system` thresholds & announcements), immutable admin `/auditLogs`, and export real trip/fleet/student reports as `.csv` via native Android Share Sheet (`expo-sharing`).

---

## 5. Phased Execution Roadmap & Verification Gates

| Phase | Scope | Exit Verification Gate |
| :--- | :--- | :--- |
| **Phase 1 (Complete)** | Audit PWA, create `backup/pwa-original/`, branch `feat/native-ecosystem`, write audit & migration plan | Backup verified (28 files), branch active, docs written in `documentation/` |
| **Phase 2** | Monorepo setup (`npm` workspaces), `packages/shared-ui`, `packages/firebase`, `packages/common-services`, `firebase/` config & initial rules | TypeScript compiles cleanly (`tsc --noEmit`), shared unit tests pass |
| **Phase 3** | Build `apps/student/` | Student auth/guest flow, live map, search, bus details, stops timeline, local alerts verified |
| **Phase 4** | Build `apps/driver/` | Native foreground service GPS task, persistent notification, offline queue & reconnect flush unit/integration tested |
| **Phase 5** | Build `apps/admin/` | Admin auth gate, fleet map, bus/route/driver/student CRUD, assignment, logs, system config verified |
| **Phase 6** | Real-data analytics & CSV export | Analytics aggregation verified against real trip records (zero mock data); CSV export validated |
| **Phase 7** | Hardened RTDB security rules & read/connection optimization | Rules tested for student/driver/admin isolation & anti-escalation; Spark connection/read efficiency audited |
| **Phase 8** | Local Gradle + GitHub Actions Free APK builds, signing guide, full test suite, physical Android testing guide | Release/debug APK configs validated, automated tests passing, physical 10-bus & lock-screen test checklist ready |
