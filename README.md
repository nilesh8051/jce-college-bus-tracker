# JCE College Bus Tracker — Phase 1: Real-Time Smartphone GPS Bus Tracking

An open-source, ₹0-cost real-time college bus tracking website for **JCE College**. The system turns drivers' smartphones into high-accuracy GPS beacons using standard web browser APIs, synchronizes live telemetry via **Firebase Realtime Database**, and renders dynamic moving bus markers on an interactive **Leaflet + OpenStreetMap** portal.

---

## 🎯 System Highlights & ₹0 Cost Guarantee

* **₹0 Infrastructure Cost:** Built entirely on free tiers (Firebase Spark Free Tier, Leaflet, OpenStreetMap).
* **No Dedicated GPS Hardware:** Uses the smartphone browser's native `navigator.geolocation.watchPosition()`.
* **Zero Backend Servers:** Pure vanilla HTML, CSS, and JavaScript. No Node.js, Python, or paid server upkeep.
* **10-Bus Fleet Architecture:** Native support for `BUS_01` through `BUS_10`.
* **Driver Isolation Security:** Realtime Database security rules guarantee drivers can only transmit data for their assigned bus route.
* **Intelligent Freshness Engine:** Dynamic status decay transitions buses between 🟢 **LIVE** (< 30s), 🟠 **STALE** (30s–120s), and ⚫ **OFFLINE** (> 120s or trip stopped).

---

## 📁 Project File Structure

```text
jce-bus-tracker/
├── index.html               # College Landing Page with Student & Driver Portals
├── student.html             # Student Live Map View (Leaflet + OpenStreetMap)
├── driver.html              # Driver Authentication & High-Contrast Mobile Cockpit
├── database.rules.json      # Firebase Realtime Database Security Rules
├── firebase.json            # Firebase Hosting Configuration
├── css/
│   ├── style.css            # Base design system, typography, colors, and layout
│   ├── student.css          # Live map layout, bus sidebar drawer, and markers
│   └── driver.css           # Mobile cockpit HUD, large touch buttons, telemetry
├── js/
│   ├── firebase-config.js   # Centralized Firebase keys & configurable thresholds
│   ├── auth.js              # Authentication service & driver profile lookup
│   ├── student.js           # Student map controller & Realtime Database listener
│   └── driver.js            # Driver GPS engine, quality filter & RTDB transmitter
└── data/
    └── database_seed.json   # Optional seed file for 1-click database import
```

---

## 🚀 Step-by-Step Setup Guide

### 1. Create a Free Firebase Project
1. Navigate to the [Firebase Console](https://console.firebase.google.com/) and sign in with a Google account.
2. Click **Add project**, name it `jce-bus-tracker`, and click **Continue**. (Google Analytics can be enabled or disabled).
3. Click **Create project**.

---

### 2. Enable Firebase Authentication
1. In the Firebase Console left sidebar, click **Build** ➔ **Authentication**.
2. Click **Get Started**.
3. Under the **Sign-in method** tab, select **Email/Password**.
4. Toggle **Enable** to ON (leave "Email link / passwordless" disabled) and click **Save**.

---

### 3. Create Firebase Realtime Database
1. In the Firebase Console left sidebar, click **Build** ➔ **Realtime Database**.
2. Click **Create Database**.
3. Select your preferred database location (e.g., `Singapore (asia-southeast1)` or `United States (us-central1)`).
4. Choose **Start in test mode** for initial setup, then click **Enable**.

---

### 4. Apply Database Security Rules
1. Go to the **Rules** tab in the Realtime Database section.
2. Replace all existing rules with the contents of [`database.rules.json`](database.rules.json):

```json
{
  "rules": {
    "buses": {
      ".read": true,
      "$busId": {
        ".write": "auth != null && root.child('drivers').child(auth.uid).child('busId').val() === $busId",
        ".validate": "newData.hasChildren(['busId', 'latitude', 'longitude', 'timestamp', 'status']) && newData.child('busId').val() === $busId"
      }
    },
    "drivers": {
      ".read": "auth != null",
      "$uid": {
        ".write": false
      }
    }
  }
}
```
3. Click **Publish**.

---

### 5. Add Web App & Configure `js/firebase-config.js`
1. Go to **Project Settings** (gear icon next to Project Overview in top-left).
2. Under the **General** tab, scroll to "Your apps" and click the Web icon (`</>`).
3. App nickname: `JCE Bus Tracker Web`. (You can check "Also set up Firebase Hosting").
4. Click **Register app**.
5. Copy your `firebaseConfig` object and paste it into [`js/firebase-config.js`](js/firebase-config.js):

```javascript
const firebaseConfig = {
    apiKey: "AIzaSy...",
    authDomain: "jce-bus-tracker.firebaseapp.com",
    databaseURL: "https://jce-bus-tracker-default-rtdb.firebaseio.com",
    projectId: "jce-bus-tracker",
    storageBucket: "jce-bus-tracker.appspot.com",
    messagingSenderId: "1234567890",
    appId: "1:1234567890:web:abcdef"
};
```

---

## 👥 How to Create the 10 Driver Accounts & Assign Buses

### Step A: Create Accounts in Firebase Authentication
1. Go to **Authentication** ➔ **Users** tab in Firebase Console.
2. Click **Add user** and create accounts for the drivers:
   - `driver01@jce.ac.in` (Password: `Driver#01Pass`)
   - `driver02@jce.ac.in` (Password: `Driver#02Pass`)
   - `driver03@jce.ac.in` (Password: `Driver#03Pass`)
   - `driver04@jce.ac.in` (Password: `Driver#04Pass`)
   - `driver05@jce.ac.in` (Password: `Driver#05Pass`)
   - `driver06@jce.ac.in` (Password: `Driver#06Pass`)
   - `driver07@jce.ac.in` (Password: `Driver#07Pass`)
   - `driver08@jce.ac.in` (Password: `Driver#08Pass`)
   - `driver09@jce.ac.in` (Password: `Driver#09Pass`)
   - `driver10@jce.ac.in` (Password: `Driver#10Pass`)
3. Note each driver's **User UID** generated in the table (e.g., `dK72xLm...`).

### Step B: Map Driver UIDs in Realtime Database
In **Realtime Database** ➔ **Data** tab, create or import the `/drivers` node mapping each driver's `User UID` to their assigned `busId`:

```json
{
  "drivers": {
    "PASTE_UID_OF_DRIVER_01": {
      "busId": "BUS_01",
      "email": "driver01@jce.ac.in",
      "name": "Driver 01"
    },
    "PASTE_UID_OF_DRIVER_02": {
      "busId": "BUS_02",
      "email": "driver02@jce.ac.in",
      "name": "Driver 02"
    },
    "PASTE_UID_OF_DRIVER_03": {
      "busId": "BUS_03",
      "email": "driver03@jce.ac.in",
      "name": "Driver 03"
    },
    "PASTE_UID_OF_DRIVER_10": {
      "busId": "BUS_10",
      "email": "driver10@jce.ac.in",
      "name": "Driver 10"
    }
  }
}
```

> 💡 **Built-in Inference Fallback:** If you have not created the `/drivers/{uid}` node yet, the system's smart auth service will automatically infer `driver01@...` ➔ `BUS_01`, `driver02@...` ➔ `BUS_02`, etc., allowing instant testing without manual database entry during initial trials!

---

## 🧪 Real-World Verification Protocols

| Test Case | Scenario & Actions | Expected Result |
| :--- | :--- | :--- |
| **TEST 1: Single Bus Live Tracking** | 1. Open `driver.html` on smartphone/device.<br>2. Log in as `driver01@jce.ac.in`.<br>3. Click **START TRIP** and grant browser location permission.<br>4. Open `student.html` on a separate laptop or phone. | `BUS_01` appears on the Leaflet map with a green live pulsating pin. The fleet header shows `1 LIVE`. |
| **TEST 2: Dynamic GPS Movement** | Move with the driver phone (e.g., walk 10–20 meters or drive). | `BUS_01` marker on `student.html` glides to new coordinates every 2–5 seconds without needing a page refresh. Speed and accuracy update in real-time. |
| **TEST 3: Multi-Bus Independent Tracking** | 1. Keep `BUS_01` tracking active.<br>2. On a second phone/browser, log in as `driver02@jce.ac.in` and click **START TRIP**. | `BUS_01` and `BUS_02` appear on the student map simultaneously at their distinct locations with independent telemetry. |
| **TEST 4: Trip Stop & Offline Decay** | On the `BUS_01` driver cockpit, click **STOP TRIP**. | `BUS_01` immediately broadcasts `status: offline`. On `student.html`, the badge changes to ⚫ **OFFLINE** and the marker pulse stops. |
| **TEST 5: Network Disconnection Resilience** | Disconnect Wi-Fi / Mobile Data on the driver phone while tracking. | Driver Cockpit indicates `🔴 Internet Disconnected`. After 30 seconds without updates, student map automatically changes badge to 🟠 **STALE**, and after 120 seconds to ⚫ **OFFLINE**. When reconnected, live status resumes immediately. |
| **TEST 6: Security Rule Enforcement** | Attempt to execute `firebase.database().ref('buses/BUS_02').set(...)` from the browser console while logged in as `driver01`. | Firebase Realtime Database strictly rejects the write with `PERMISSION_DENIED`. Driver 01 cannot modify any bus other than `BUS_01`. |
| **TEST 7: Full 10-Bus Fleet Scaling** | Configure all 10 buses (`BUS_01` to `BUS_10`). | Student directory displays all 10 buses with filtering. Multiple drivers broadcast simultaneously without crosstalk or rate limiting. |

---

## 🌐 Free Deployment via Firebase Hosting

1. Ensure the Firebase CLI is installed:
   ```bash
   npm install -g firebase-tools
   ```
2. Login to your Firebase account:
   ```bash
   firebase login
   ```
3. Initialize hosting in the project directory:
   ```bash
   firebase init
   ```
   - Select **Hosting: Configure files for Firebase Hosting**.
   - Choose **Use an existing project** and select `jce-bus-tracker`.
   - What do you want to use as your public directory? Enter `.` (current directory).
   - Configure as a single-page app? Enter `N`.
   - Set up automatic builds and deploys with GitHub? Enter `N`.
4. Deploy to the global CDN:
   ```bash
   firebase deploy
   ```
5. Your website will be live globally at `https://<YOUR_PROJECT_ID>.web.app`!

---

## ⚠️ Important Browser GPS & Mobile OS Guidelines

1. **Foreground Browser Tab:** Mobile operating systems (iOS Safari and Android Chrome) aggressively throttle or suspend JavaScript timers and GPS listeners when a web page is placed in the background or the screen is locked.
2. **Mounting on Dashboard:** Drivers should keep the browser tab open in the foreground while driving.
3. **Screen WakeLock:** The driver portal automatically enables the **Screen Wake Lock API** so the smartphone display will not sleep or lock automatically during an active trip.
4. **Power Supply:** Because high-accuracy GPS antenna polling uses extra battery power, drivers are instructed to keep their phone connected to a vehicle USB charger during transit.

---

## 📄 License & Attribution
Developed for **JCE College**. Built with Leaflet.js, OpenStreetMap, and Firebase Realtime Database.
