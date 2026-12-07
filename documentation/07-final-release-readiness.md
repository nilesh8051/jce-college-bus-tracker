# Final Release Readiness & Deployment Runbook

**Branch:** `feat/native-ecosystem` (`main` untouched at `6c489ec`)  
**Remote:** `origin` → `https://github.com/nilesh8051/jce-college-bus-tracker.git`  
**Firebase Project:** `jce-college-bus-tracker-9e092` (Spark ₹0 Free Tier)  
**Recurring Cost:** ₹0

---

## 1. Final Release-Readiness Audit Summary

| Area | Status | Audit Outcome & Fixes Applied |
| :--- | :--- | :--- |
| **Git & PWA Safety** | Ready | Original PWA files (`index.html`, `student.html`, `driver.html`, `js/*`, `css/*`, `data/*`, `assets/*`) preserved intact; verbatim backup at `backup/pwa-original/`; work isolated on `feat/native-ecosystem`. |
| **Expo Apps (`student`, `driver`, `admin`)** | Validated | All 3 `app.json` configs pass `npx expo config --type public --json`. **Fix applied:** set `"newArchEnabled": false` across all 3 apps for full compatibility with `@maplibre/maplibre-react-native@10.4.2`, and cleaned `"start": "expo start"`. |
| **TypeScript & Automated Tests** | Passed | `npm run typecheck` passed across all 6 workspaces; `npm test` passed **33 / 33** automated unit/rule tests. |
| **Firebase Rules & Spark Optimization** | Hardened | `firebase/database.rules.json` enforces RBAC (`student` / `driver` / `admin`), `.write: false` on `/admins`, append-only `/auditLogs`, catch-all `$other` deny, and `.indexOn` indexes. `AppState` detaches Student & Admin RTDB listeners in background. |
| **GitHub Actions Free CI** | Fixed & Ready | `.github/workflows/android-apks.yml` runs `typecheck` + `test`, prebuilds Android, builds `debug` (or secret-signed `release`) APKs via shared `scripts/apply-release-signing.js`, and uploads `jce-student-debug-apk`, `jce-driver-debug-apk`, and `jce-admin-debug-apk`. **Fix applied:** eliminated inline Python/heredoc indentation issues. |
| **Local Windows Gradle Builds** | Scripted (Host SDK Missing) | `scripts/build-android-apks.ps1` and `scripts/generate-release-keystore.ps1` are ready; JDK 17 and Android SDK (`ANDROID_HOME`) are not installed on this PC yet, so **GitHub Actions Free** is the fastest zero-install way to generate APKs right now. |
| **Physical Device & Live Firebase Deploy** | Pending User Action | Requires your GitHub push approval, Firebase Console rules/Super Admin UID setup, and physical Android phones. |

---

## 2. Exact Firebase Production Setup (Spark ₹0 — No Blaze Upgrade)

1. Open [Firebase Console](https://console.firebase.google.com/) and select **`jce-college-bus-tracker-9e092`**. Do **not** upgrade to Blaze.
2. **Publish Hardened Security Rules:**
   - Go to **Build → Realtime Database → Rules**.
   - Copy the full contents of [`firebase/database.rules.json`](../firebase/database.rules.json) and click **Publish**.
3. **Bootstrap Your Super Admin UID (Never Invented in Code):**
   - Go to **Build → Authentication → Users** and locate (or create via **Add user**) your own Admin Email/Password account. Copy its **User UID**.
   - Go to **Build → Realtime Database → Data**, click `+` on root, and create:
     ```json
     "admins": {
       "PASTE_YOUR_REAL_UID_HERE": {
         "name": "Nilesh",
         "email": "YOUR_ADMIN_EMAIL",
         "role": "super_admin",
         "active": true
       }
     }
     ```
4. **Seed Routes (Preserving Existing `/buses` & `/drivers`):**
   - Check **Realtime Database → Data**. If `/routes` does not exist yet, open [`firebase/seed/ecosystem_seed.json`](../firebase/seed/ecosystem_seed.json), copy the `"routes"` object, and import it under `/routes` (never overwrite existing live `/drivers`!).
5. **Provision Remaining Drivers (`BUS_01`–`BUS_10`):**
   - Create Email/Password users for `BUS_02`–`BUS_10` drivers in **Authentication → Users** and copy their UIDs.
   - Sign in to **JCE Fleet Admin** app → **Users → Drivers → + Bind / Add Driver UID to Bus** to map each driver UID to their bus.

---

## 3. Free GitHub Actions APK Build & Download

1. Push `feat/native-ecosystem` to GitHub:
   ```powershell
   git push -u origin feat/native-ecosystem
   ```
2. Go to GitHub → **Actions** tab → **Build JCE Android APKs (Free CI)**.
3. Click **Run workflow**:
   - Branch: `feat/native-ecosystem`
   - `app`: `all`
   - `build_type`: `debug` (installs directly on Android phones; switch to `release` only after adding the 4 keystore secrets).
4. Once complete, scroll down to **Artifacts** and download all 3 zip files containing the `.apk` installers:
   - `jce-student-debug-apk` → `jce-student-debug.apk`
   - `jce-driver-debug-apk` → `jce-driver-debug.apk`
   - `jce-admin-debug-apk` → `jce-admin-debug.apk`

---

## 4. Physical Android Device Testing Checklist (`PENDING`)

See [`06-test-report-and-device-checklist.md`](06-test-report-and-device-checklist.md) for the full checkbox protocol covering:
- **Student:** Splash, registration & guest mode, MapLibre tiles, local student GPS distance, search, route stops, local proximity alerts.
- **Driver:** Login + `/drivers/{uid}` gate, **Allow all the time** + battery exemption, persistent foreground notification, **10–15 min screen-locked GPS test**, background app switch, **Airplane Mode offline queue + reconnect auto-sync**, and Stop Trip finalization.
- **Admin:** Non-admin block screen, authorized Super Admin dashboard, live fleet map, bus/route/driver/student management, real-data analytics, and CSV export.
- **Security & All 10 Buses:** Verify `BUS_01`–`BUS_10` and cross-bus write isolation.
