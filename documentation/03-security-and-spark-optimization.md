# Security Architecture & Firebase Spark Optimization

**Rules File:** [`firebase/database.rules.json`](../firebase/database.rules.json)  
**Verification Suite:** [`firebase/tests/rules-security.test.js`](../firebase/tests/rules-security.test.js)

---

## 1. Role Separation & Anti-Escalation Model

| Role | Registry Path | How Provisioned | Enforced Permissions |
| :--- | :--- | :--- | :--- |
| **Student** | `/students/{uid}` | Self-registration in `apps/student` (`role: "student"`) | Can read public `/buses`, `/routes`, `/system`; can read/update only own `/students/{uid}` profile; cannot change `role`, spoof `email`, reactivate a suspended account, or delete own node to bypass suspension. |
| **Driver** | `/drivers/{uid}` | Firebase Auth user created in Console + bound to `busId` by Super Admin | Can read own `/drivers/{uid}`; can write only `/buses/{assignedBusId}` with `driverUid === auth.uid`, bounded lat/lng/speed/accuracy, and can record own `/trips/{busId}/{tripId}` and `/analytics/daily/{date}/{busId}` rollups. Cannot delete trips or write other buses. |
| **Super Admin** | `/admins/{uid}` | **Owner-only via Firebase Console** (`.write: false` in RTDB rules) | Full read/write across `/buses`, `/drivers`, `/students`, `/routes`, `/trips`, `/analytics`, `/system`, plus append-only writes to `/auditLogs`. |

### Zero Client Secrets & No Self-Promotion
- Mobile apps (`apps/student`, `apps/driver`, `apps/admin`) contain **only** standard Firebase Web/Client config (`apiKey`, `projectId`, `databaseURL`).
- **Never** embed a `serviceAccountKey.json` or Firebase Admin SDK credentials in any React Native app or Git commit.
- `/admins` has `.write: false` at both `/admins` and `/admins/$uid`, making client-side privilege escalation impossible.

---

## 2. How to Bootstrap Your First Super Admin UID (One-Time Setup)

1. Open [Firebase Console](https://console.firebase.google.com/) → project **`jce-college-bus-tracker-9e092`**.
2. Go to **Authentication → Users** → **Add user** (or use your own existing email/password account) and copy its **User UID**.
3. Go to **Realtime Database → Data**, click `+` on the root node, and add:
   ```json
   "admins": {
     "YOUR_COPIED_UID": {
       "name": "Nilesh (Super Admin)",
       "email": "your-email@jce.ac.in",
       "role": "super_admin",
       "active": true
     }
   }
   ```
4. Deploy the hardened rules (from `firebase/`):
   ```bash
   npx firebase-tools@latest deploy --only database --project jce-college-bus-tracker-9e092
   ```

---

## 3. Firebase Spark (₹0) Free-Tier Optimization Audit

1. **Simultaneous Connection Efficiency:**
   - **Student App:** Uses `AppState` in `useStudentTransitData.ts` to detach the `/buses` listener whenever the app goes to background, and re-attaches on foreground.
   - **Admin App:** Uses `AppState` in `useAdminDashboardData.ts` to detach all 5 management listeners when minimized.
   - **Driver App:** Writes telemetry only when needed (`>= 3s`, `>= 3m` movement or `10s` heartbeat) and uses non-destructive `update()` instead of `set()`.
2. **Bandwidth & Read Reduction:**
   - Static `/routes` and `/system` are fetched with **`get()` (`once`)** and cached locally in `AsyncStorage` rather than holding persistent listeners in the Student app.
   - Analytics use pre-aggregated `/analytics/daily/{YYYY-MM-DD}/{busId}` rollups written transactionally at trip end instead of scanning raw GPS points.
   - Indexed queries (`".indexOn": ["startTime", "driverUid"]` on `/trips/$busId` and `["timestamp", "actorUid"]` on `/auditLogs`) prevent unindexed full-node downloads.
3. **Catch-All Denial:**
   - `"$other": { ".read": false, ".write": false }` prevents unauthorized writes to arbitrary RTDB paths.
