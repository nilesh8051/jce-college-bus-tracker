# Free Google Sheets Sync, Monthly Email Reports & Spark Cleanup Guide (₹0 Cost)

Because the **Firebase Spark Free Tier** does not allow outbound server cron jobs via Cloud Functions, this repository includes a 100% free **Google Apps Script** ([Code.gs](../scripts/google-sheets-sync/Code.gs)) that connects Google Sheets directly to your existing Firebase Realtime Database.

## Features Included (₹0/Month)
1. **Continuous 15-Minute Sync** into 5 Google Sheet tabs:
   - `Students` (Profile, USN, Branch, Semester, Transit Preferences, Alert Settings, Approval Status)
   - `Drivers` (Profile, Phone, Assigned Bus, Route, Authorized Routes, Approval Status)
   - `Buses_and_Routes` (Fixed Bus ID, Vehicle Number, Driver, Route Stops, Live Speed & Status)
   - `Issues_and_Feedback` (Student-reported complaints & resolution tracking)
   - `Trip_History_Archive` (Archived trip history moved out of Spark RTDB)
2. **Automatic Monthly Email Report** (1st of every month at 8:00 AM IST):
   - Summarizes fleet metrics, trips, km traveled, registrations, and open issues.
   - Attaches a formatted PDF export of your Google Sheet and emails it automatically to your Fleet Manager email (`/system/adminContactEmail`) via free `MailApp`.
3. **Spark Storage Auto-Cleanup**:
   - Moves completed trips and daily analytics older than `RETENTION_DAYS` (default `30` days) into the `Trip_History_Archive` sheet first, verifies the write, and safely deletes old records from Firebase RTDB so your Spark 1 GB limit never fills up.

---

## Step-by-Step Setup (5 Minutes)

1. **Create a Google Sheet:**
   - Open [sheets.new](https://sheets.new) in your Google account (`nileshmakanavar8051@gmail.com` or transport office Gmail).
   - Name the spreadsheet **JCE College Bus Tracker — Live Operations**.

2. **Open Apps Script:**
   - In the menu bar click **Extensions → Apps Script**.
   - Delete any placeholder code in `Code.gs` and paste the entire contents of `scripts/google-sheets-sync/Code.gs`.
   - Press **Ctrl+S** to save.

3. **Get Your Firebase Database Secret:**
   - Go to **Firebase Console → Project Settings → Service accounts → Database secrets** (for `jce-college-bus-tracker-9e092`).
   - Reveal & copy the Database Secret. *(Keep it strictly inside Google Apps Script Properties — never put it in mobile apps or frontend code.)*

4. **Set Script Properties:**
   - In Apps Script, click the **Project Settings** gear icon on the left → scroll to **Script Properties** → click **Add script property** for each:
     - `FIREBASE_DATABASE_URL`: `https://jce-college-bus-tracker-9e092-default-rtdb.asia-southeast1.firebasedatabase.app`
     - `FIREBASE_DB_SECRET`: *(paste your Database Secret)*
     - `FLEET_MANAGER_EMAIL`: `your-fleet-manager-email@example.com`
     - `RETENTION_DAYS`: `30`

5. **Run First Sync & Enable Auto Triggers:**
   - Return to the Apps Script **Editor** tab (`<>`).
   - From the top function selector, choose `syncAllFromFirebase` → click **Run** → approve the Google Sheet & external URL permissions when prompted.
   - Next, select `setupTriggers` → click **Run**.
   - Your Google Sheet will now auto-sync every 15 minutes and email a monthly PDF report on the 1st of every month at ₹0 monthly cost!
