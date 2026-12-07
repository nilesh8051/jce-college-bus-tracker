# Setup & Architecture Guide — JCE Bus Tracker Native Ecosystem

**Firebase Project:** `jce-college-bus-tracker-9e092` (Spark ₹0 Plan)  
**Branch:** `feat/native-ecosystem`  
**Monorepo Tooling:** npm Workspaces + TypeScript + Expo SDK 52

---

## 1. Monorepo Architecture Overview

| Workspace | Package Name | Purpose |
| :--- | :--- | :--- |
| [`apps/student/`](../apps/student/) | `@jce/student-app` | Student Android app (`com.jce.bustracker.student`): live MapLibre map, search, bus/route stops, student registration/guest mode, local arrival alerts |
| [`apps/driver/`](../apps/driver/) | `@jce/driver-app` | Driver Android app (`com.jce.bustracker.driver`): dark cockpit, Android Foreground Service lock-screen GPS, persistent notification, persistent offline queue & auto-sync |
| [`apps/admin/`](../apps/admin/) | `@jce/admin-app` | Super Admin Android app (`com.jce.bustracker.admin`): overview dashboard, live fleet map, bus/route/driver/student CRUD, real-data analytics, CSV export, audit logs |
| [`packages/common-services/`](../packages/common-services/) | `@jce/common-services` | Shared types, `BUS_01`–`BUS_10` & 110 stops, Haversine distance, freshness engine, GPS filter, `OfflineGpsQueue`, CSV builder |
| [`packages/firebase/`](../packages/firebase/) | `@jce/firebase` | Modular Firebase Auth & RTDB services preserving existing project & paths |
| [`packages/shared-ui/`](../packages/shared-ui/) | `@jce/shared-ui` | JCE brand colors, `logo.png` / `jce-bus-tracker-logo.png` / `college-bus.png`, `BrandHeader`, `StatusChip`, `MetricCard`, `BrandedSplashOverlay` |
| [`firebase/`](../firebase/) | — | Hardened `database.rules.json`, `firebase.json`, `.firebaserc`, `seed/ecosystem_seed.json`, security rule tests |
| [`backup/pwa-original/`](../backup/pwa-original/) | — | Frozen backup of original working PWA files |

---

## 2. First-Time Developer Setup (Windows)

### Step A: PowerShell Execution Policy (Windows Note)
During Phase 1, `npm.ps1` was blocked by Windows PowerShell policy. Either run `npm.cmd` / `npx.cmd` in PowerShell, or allow user scripts once:
```powershell
Set-ExecutionPolicy -Scope CurrentUser -ExecutionPolicy RemoteSigned
```

### Step B: Install Dependencies & Verify Codebase
From the workspace root:
```powershell
npm.cmd install
npm.cmd run typecheck
npm.cmd run test
```

### Step C: One-Time Firebase Setup (₹0 Spark Plan)
1. **Deploy Hardened Rules:**
   ```powershell
   npx.cmd firebase-tools@latest login
   npx.cmd firebase-tools@latest deploy --only database --project jce-college-bus-tracker-9e092 --config firebase/firebase.json
   ```
   *(Or paste [`firebase/database.rules.json`](../firebase/database.rules.json) into Firebase Console → Realtime Database → Rules → Publish).*
2. **Import `/routes` Seed (Optional if migrating from PWA):**
   - [`firebase/seed/ecosystem_seed.json`](../firebase/seed/ecosystem_seed.json) includes `/buses`, `/routes` (all 10 routes), `/system`, and your existing `/drivers` entry.
   - To avoid overwriting live driver records, import only the `/routes` node under Realtime Database → Data → Import JSON on `/routes`, or import the full JSON on a fresh database.
3. **Create Your Super Admin Record:**
   - Follow Section 2 of [`03-security-and-spark-optimization.md`](03-security-and-spark-optimization.md) to add `/admins/{YOUR_UID}` in Firebase Console.
4. **Create Driver Accounts (`BUS_01`–`BUS_10`):**
   - In Firebase Console → **Authentication → Users**, create accounts for each driver (`driver01@jce.ac.in` .. `driver10@jce.ac.in`) and copy each UID.
   - Open the **JCE Fleet Admin** app → **Users → Drivers → + Bind / Add Driver UID to Bus** to link each UID to `BUS_01`..`BUS_10` (or add them directly under `/drivers/{uid}` in Firebase Console).
5. **Fix `BUS_01` Incomplete Vehicle Plate:**
   - In **JCE Fleet Admin** → **Fleet → Buses**, edit `BUS_01` to replace `"KA 22 AA (incomplete)"` with the real registration plate.
