/**
 * ============================================================================
 * JCE COLLEGE BUS TRACKER - FIREBASE & SYSTEM CONFIGURATION
 * ============================================================================
 * 
 * INSTRUCTIONS:
 * 1. Go to Firebase Console (https://console.firebase.google.com/)
 * 2. Create a free project (or use an existing one)
 * 3. Add a Web App ("</>") and copy your Firebase config object.
 * 4. Paste your actual keys below inside the `firebaseConfig` object.
 * 5. Enable "Email/Password" sign-in in Authentication > Sign-in method.
 * 6. Create a "Realtime Database" in test mode or with the provided database.rules.json.
 * ============================================================================
 */

const firebaseConfig = {
    apiKey: "AIzaSyBkasXixnR1XJKvpbdpbGyO3fjV78gMeak",
    authDomain: "jce-college-bus-tracker-9e092.firebaseapp.com",
    databaseURL: "https://jce-college-bus-tracker-9e092-default-rtdb.asia-southeast1.firebasedatabase.app",
    projectId: "jce-college-bus-tracker-9e092",
    storageBucket: "jce-college-bus-tracker-9e092.firebasestorage.app",
    messagingSenderId: "154356750200",
    appId: "1:154356750200:web:f1e82b39a4e35bd1501a8d",
    measurementId: "G-PZ3DRYP6BP"
};

/**
 * Global Configurable Constants for 10-Bus Fleet Tracking
 */
const APP_CONFIG = {
    // 10 Buses Fleet List
    BUS_COUNT: 10,
    BUSES: [
        { id: "BUS_01", name: "Bus 01", route: "Campus ⇄ City Central via Main Highway" },
        { id: "BUS_02", name: "Bus 02", route: "Campus ⇄ North Suburb via Ring Road" },
        { id: "BUS_03", name: "Bus 03", route: "Campus ⇄ Railway Station via Market" },
        { id: "BUS_04", name: "Bus 04", route: "Campus ⇄ South Tech Park & Metro Station" },
        { id: "BUS_05", name: "Bus 05", route: "Campus ⇄ East Residential Hub" },
        { id: "BUS_06", name: "Bus 06", route: "Campus ⇄ West Township via Express Way" },
        { id: "BUS_07", name: "Bus 07", route: "Campus ⇄ Central Bus Stand (CBS)" },
        { id: "BUS_08", name: "Bus 08", route: "Campus ⇄ Airport Road & bypass" },
        { id: "BUS_09", name: "Bus 09", route: "Campus ⇄ Green Valley & Hill Road" },
        { id: "BUS_10", name: "Bus 10", route: "Campus ⇄ Industrial Area & Hostel Route" }
    ],

    // Default map center (JCE College campus coordinates: Main Transit Hub)
    DEFAULT_MAP_CENTER: [15.796169, 74.473989],
    DEFAULT_MAP_ZOOM: 14,

    // GPS & Update Settings
    GPS_MIN_UPDATE_INTERVAL_MS: 3000,    // 3 seconds between meaningful Firebase writes
    GPS_MAX_ACCURACY_THRESHOLD_M: 80,    // Flag/warn if GPS accuracy > 80 meters
    GPS_DISTANCE_DELTA_MIN_M: 3,         // Minimum movement (3 meters) or time heartbeat to trigger update

    // Bus Freshness Timers (in milliseconds)
    STATUS_LIVE_THRESHOLD_MS: 30000,     // < 30s is LIVE (🟢)
    STATUS_STALE_THRESHOLD_MS: 120000,   // 30s - 120s is STALE (🟠)
    // > 120s or driver stopped trip is OFFLINE (⚫)
};

// Check if Firebase config has been replaced with actual values
function isFirebaseConfigured() {
    return firebaseConfig.apiKey !== "YOUR_API_KEY_HERE" &&
        firebaseConfig.projectId !== "YOUR_PROJECT_ID";
}

// Initialize Firebase App & Services safely (Single instance guarantee)
let app = null;
let auth = null;
let database = null;

try {
    if (typeof firebase !== 'undefined') {
        if (!firebase.apps.length) {
            app = firebase.initializeApp(firebaseConfig);
            console.log("[FIREBASE] App initialized");
        } else {
            app = firebase.app();
        }
        auth = firebase.auth();
        database = firebase.database();
        console.log("[FIREBASE] RTDB initialized");
        console.log("[FIREBASE] projectId:", firebaseConfig.projectId);
        console.log("[FIREBASE] databaseURL:", firebaseConfig.databaseURL);
        console.log("[FIREBASE] database instance available:", !!database);
    } else {
        console.warn("[FIREBASE] Firebase SDK not loaded in browser.");
    }
} catch (e) {
    console.error("[FIREBASE] Initialization error:", e);
}

// Expose globally for application scripts
window.APP_CONFIG = APP_CONFIG;
window.isFirebaseConfigured = isFirebaseConfigured;
window.firebaseConfig = firebaseConfig;
window.app = app;
window.auth = auth;
window.database = database;
window.db = database;
window.getAuth = () => auth || (typeof firebase !== 'undefined' ? firebase.auth() : null);
window.getDatabase = () => database || (typeof firebase !== 'undefined' ? firebase.database() : null);
