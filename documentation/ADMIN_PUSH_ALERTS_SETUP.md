# Admin Real-Time Push Alerts (Even When App Is Closed)

## How It Works
- **Default Spark Mode (₹0):** When `JCE Fleet Admin` is open or running in memory, it subscribes directly to `/alerts/rushDriving` and immediately fires a high-priority local Android notification on the `rush-driving-alerts` channel (sound + vibration).
- **Killed / Closed App Mode (Cloud Function):** When an Admin signs into `apps/admin`, their Expo Push Token is registered securely under `/adminTokens/{uid}/{deviceId}`. The Cloud Function in [`functions/index.js`](../functions/index.js) (`dispatchRushDrivingPushToAdmins`) triggers on `/alerts/rushDriving/{alertId}` creation and delivers high-priority notifications via Expo Push / FCM even if the Admin app is completely closed.

> **Billing Note:** Deploying Cloud Functions (`functions/index.js`) with outbound network calls requires upgrading your Firebase project from the free **Spark** plan to **Blaze (pay-as-you-go)**. Small campus fleets generally stay within Blaze's generous monthly free invocation allowance, OR you can skip deploying `functions/` to keep the project strictly at ₹0 on Spark.

## Deployment Steps (When Ready)
1. Install function dependencies once:
   ```bash
   cd functions && npm install && cd ..
   ```
2. Update your RTDB security rules first (`firebase/database.rules.json`) so `/adminTokens` and `/alerts/rushDriving` clear-all rules are active:
   ```bash
   firebase deploy --only database
   ```
3. Deploy the push dispatcher Cloud Function (one line):
   ```bash
   firebase deploy --only functions
   ```
4. Verify your Firebase RTDB region in `functions/index.js` (`region: 'asia-southeast1'`) matches your Realtime Database instance region (`us-central1` vs `asia-southeast1`).
