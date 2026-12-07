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
    BUS_COUNT: 10,

    // 10 Buses Fleet List with Confirmed Route & Driver Assignments
    BUSES: [
        { id: "BUS_01", name: "Bus 01", route: "Mahantesh Nagar", driverName: "Balu", vehicleNumber: "KA 22 AA (incomplete)" },
        { id: "BUS_02", name: "Bus 02", route: "CBT", driverName: "Shridhar", vehicleNumber: "KA 22 C 3082" },
        { id: "BUS_03", name: "Bus 03", route: "Ganeshpur", driverName: "Rohit", vehicleNumber: "KA 22 C 2811" },
        { id: "BUS_04", name: "Bus 04", route: "APMC", driverName: "Bharat", vehicleNumber: "KA 17 C 1801" },
        { id: "BUS_05", name: "Bus 05", route: "Vadagaon", driverName: "Maruti", vehicleNumber: "KA 22 B 9236" },
        { id: "BUS_06", name: "Bus 06", route: "Kapileshwar", driverName: "Atul", vehicleNumber: "KA 22 AA 8993" },
        { id: "BUS_07", name: "Bus 07", route: "Angol", driverName: "Nagaraj", vehicleNumber: "KA 22 C 0904" },
        { id: "BUS_08", name: "Bus 08", route: "R.C. Nagar", driverName: "Manju", vehicleNumber: "KA 22 AA 5188" },
        { id: "BUS_09", name: "Bus 09", route: "Virat Hotel", driverName: "Rudrayya", vehicleNumber: "KA 22 C 0902" },
        { id: "BUS_10", name: "Bus 10", route: "Machhe", driverName: "Arjun", vehicleNumber: "KA 22 C 6519" }
    ],

    // Authoritative Route Pickup-Point Sequences (Single Source of Truth)
    ROUTES: {
        "BUS_01": {
            routeName: "Mahantesh Nagar",
            stops: [
                { order: 1, name: "Ramdev Hotel", latitude: null, longitude: null, coordinatesStatus: "unconfigured" },
                { order: 2, name: "Shreenagar Garden (Double Road)", latitude: null, longitude: null, coordinatesStatus: "unconfigured" },
                { order: 3, name: "Vantamure Sai Mandir", latitude: null, longitude: null, coordinatesStatus: "unconfigured" },
                { order: 4, name: "More", latitude: null, longitude: null, coordinatesStatus: "unconfigured" },
                { order: 5, name: "Nandini Dairy", latitude: null, longitude: null, coordinatesStatus: "unconfigured" },
                { order: 6, name: "Sidnal Cross", latitude: null, longitude: null, coordinatesStatus: "unconfigured" },
                { order: 7, name: "Karnataka Circle", latitude: null, longitude: null, coordinatesStatus: "unconfigured" },
                { order: 8, name: "Supriya Hotel", latitude: null, longitude: null, coordinatesStatus: "unconfigured" },
                { order: 9, name: "Killa", latitude: null, longitude: null, coordinatesStatus: "unconfigured" },
                { order: 10, name: "RTO", latitude: null, longitude: null, coordinatesStatus: "unconfigured" },
                { order: 11, name: "Chanamma Circle", latitude: null, longitude: null, coordinatesStatus: "unconfigured" },
                { order: 12, name: "College Road", latitude: null, longitude: null, coordinatesStatus: "unconfigured" },
                { order: 13, name: "Bogarwes Circle", latitude: null, longitude: null, coordinatesStatus: "unconfigured" },
                { order: 14, name: "Station Circle", latitude: null, longitude: null, coordinatesStatus: "unconfigured" },
                { order: 15, name: "1st Railway Gate", latitude: null, longitude: null, coordinatesStatus: "unconfigured" },
                { order: 16, name: "2nd Railway Gate", latitude: null, longitude: null, coordinatesStatus: "unconfigured" },
                { order: 17, name: "3rd Railway Gate", latitude: null, longitude: null, coordinatesStatus: "unconfigured" },
                { order: 18, name: "Peeranwadi", latitude: null, longitude: null, coordinatesStatus: "unconfigured" },
                { order: 19, name: "JAIN College Campus", latitude: 15.796169, longitude: 74.473989, coordinatesStatus: "verified" }
            ]
        },
        "BUS_02": {
            routeName: "CBT",
            stops: [
                { order: 1, name: "C B T", latitude: null, longitude: null, coordinatesStatus: "unconfigured" },
                { order: 2, name: "Killa Circle", latitude: null, longitude: null, coordinatesStatus: "unconfigured" },
                { order: 3, name: "R T O Circle", latitude: null, longitude: null, coordinatesStatus: "unconfigured" },
                { order: 4, name: "Chanamma Circle", latitude: null, longitude: null, coordinatesStatus: "unconfigured" },
                { order: 5, name: "College Road", latitude: null, longitude: null, coordinatesStatus: "unconfigured" },
                { order: 6, name: "Bogarwes Circle", latitude: null, longitude: null, coordinatesStatus: "unconfigured" },
                { order: 7, name: "Fish Market", latitude: null, longitude: null, coordinatesStatus: "unconfigured" },
                { order: 8, name: "Station Circle", latitude: null, longitude: null, coordinatesStatus: "unconfigured" },
                { order: 9, name: "1st Railway Gate", latitude: null, longitude: null, coordinatesStatus: "unconfigured" },
                { order: 10, name: "2nd Railway Gate", latitude: null, longitude: null, coordinatesStatus: "unconfigured" },
                { order: 11, name: "3rd Railway Gate", latitude: null, longitude: null, coordinatesStatus: "unconfigured" },
                { order: 12, name: "Peeranwadi", latitude: null, longitude: null, coordinatesStatus: "unconfigured" },
                { order: 13, name: "JAIN College Campus", latitude: 15.796169, longitude: 74.473989, coordinatesStatus: "verified" }
            ]
        },
        "BUS_03": {
            routeName: "Ganeshpur",
            stops: [
                { order: 1, name: "Ganeshpur (More)", latitude: null, longitude: null, coordinatesStatus: "unconfigured" },
                { order: 2, name: "Vinayka Nagar", latitude: null, longitude: null, coordinatesStatus: "unconfigured" },
                { order: 3, name: "Ganapathi Temple", latitude: null, longitude: null, coordinatesStatus: "unconfigured" },
                { order: 4, name: "Hanuman Nagar Circle", latitude: null, longitude: null, coordinatesStatus: "unconfigured" },
                { order: 5, name: "Chanamma Circle", latitude: null, longitude: null, coordinatesStatus: "unconfigured" },
                { order: 6, name: "College Road", latitude: null, longitude: null, coordinatesStatus: "unconfigured" },
                { order: 7, name: "Bogarves", latitude: null, longitude: null, coordinatesStatus: "unconfigured" },
                { order: 8, name: "Station Circle", latitude: null, longitude: null, coordinatesStatus: "unconfigured" },
                { order: 9, name: "1st Railway Gate", latitude: null, longitude: null, coordinatesStatus: "unconfigured" },
                { order: 10, name: "2nd Railway Gate", latitude: null, longitude: null, coordinatesStatus: "unconfigured" },
                { order: 11, name: "3rd Railway Gate", latitude: null, longitude: null, coordinatesStatus: "unconfigured" },
                { order: 12, name: "Peeranwadi", latitude: null, longitude: null, coordinatesStatus: "unconfigured" },
                { order: 13, name: "JAIN College Campus", latitude: 15.796169, longitude: 74.473989, coordinatesStatus: "verified" }
            ]
        },
        "BUS_04": {
            routeName: "APMC",
            stops: [
                { order: 1, name: "Sadashiv Nagar", latitude: null, longitude: null, coordinatesStatus: "unconfigured" },
                { order: 2, name: "Lakshmi Complex", latitude: null, longitude: null, coordinatesStatus: "unconfigured" },
                { order: 3, name: "Ayodhya Nagar Cross", latitude: null, longitude: null, coordinatesStatus: "unconfigured" },
                { order: 4, name: "APMC Cross", latitude: null, longitude: null, coordinatesStatus: "unconfigured" },
                { order: 5, name: "Azam Nagar Cross", latitude: null, longitude: null, coordinatesStatus: "unconfigured" },
                { order: 6, name: "Chanamma Circle", latitude: null, longitude: null, coordinatesStatus: "unconfigured" },
                { order: 7, name: "College Road", latitude: null, longitude: null, coordinatesStatus: "unconfigured" },
                { order: 8, name: "Bogarwes", latitude: null, longitude: null, coordinatesStatus: "unconfigured" },
                { order: 9, name: "Fish Market", latitude: null, longitude: null, coordinatesStatus: "unconfigured" },
                { order: 10, name: "Station Circle", latitude: null, longitude: null, coordinatesStatus: "unconfigured" },
                { order: 11, name: "1st Railway Gate", latitude: null, longitude: null, coordinatesStatus: "unconfigured" },
                { order: 12, name: "2nd Railway Gate", latitude: null, longitude: null, coordinatesStatus: "unconfigured" },
                { order: 13, name: "3rd Railway Gate", latitude: null, longitude: null, coordinatesStatus: "unconfigured" },
                { order: 14, name: "Peeranwadi", latitude: null, longitude: null, coordinatesStatus: "unconfigured" },
                { order: 15, name: "JAIN College Campus", latitude: 15.796169, longitude: 74.473989, coordinatesStatus: "verified" }
            ]
        },
        "BUS_05": {
            routeName: "Vadagaon",
            stops: [
                { order: 1, name: "Goavas (Dak Bungalow)", latitude: null, longitude: null, coordinatesStatus: "unconfigured" },
                { order: 2, name: "Suraj Cold Drinks", latitude: null, longitude: null, coordinatesStatus: "unconfigured" },
                { order: 3, name: "Nath Pai Circle", latitude: null, longitude: null, coordinatesStatus: "unconfigured" },
                { order: 4, name: "Vadgoan", latitude: null, longitude: null, coordinatesStatus: "unconfigured" },
                { order: 5, name: "Gomtesh High School", latitude: null, longitude: null, coordinatesStatus: "unconfigured" },
                { order: 6, name: "Gogte College", latitude: null, longitude: null, coordinatesStatus: "unconfigured" },
                { order: 7, name: "R P D Cross", latitude: null, longitude: null, coordinatesStatus: "unconfigured" },
                { order: 8, name: "3rd Gate", latitude: null, longitude: null, coordinatesStatus: "unconfigured" },
                { order: 9, name: "Bemco Stop", latitude: null, longitude: null, coordinatesStatus: "unconfigured" },
                { order: 10, name: "Peeranwadi", latitude: null, longitude: null, coordinatesStatus: "unconfigured" },
                { order: 11, name: "JAIN College Campus", latitude: 15.796169, longitude: 74.473989, coordinatesStatus: "verified" }
            ]
        },
        "BUS_06": {
            routeName: "Kapileshwar",
            stops: [
                { order: 1, name: "Kapileshwar Temple", latitude: null, longitude: null, coordinatesStatus: "unconfigured" },
                { order: 2, name: "Shivaji Garden", latitude: null, longitude: null, coordinatesStatus: "unconfigured" },
                { order: 3, name: "Goavas", latitude: null, longitude: null, coordinatesStatus: "unconfigured" },
                { order: 4, name: "RPD", latitude: null, longitude: null, coordinatesStatus: "unconfigured" },
                { order: 5, name: "3rd Railway Gate", latitude: null, longitude: null, coordinatesStatus: "unconfigured" },
                { order: 6, name: "Peeranwadi", latitude: null, longitude: null, coordinatesStatus: "unconfigured" },
                { order: 7, name: "JAIN College Campus", latitude: 15.796169, longitude: 74.473989, coordinatesStatus: "verified" }
            ]
        },
        "BUS_07": {
            routeName: "Angol",
            stops: [
                { order: 1, name: "Marathi School", latitude: null, longitude: null, coordinatesStatus: "unconfigured" },
                { order: 2, name: "Bhagya Nagar Cross", latitude: null, longitude: null, coordinatesStatus: "unconfigured" },
                { order: 3, name: "Harimandir", latitude: null, longitude: null, coordinatesStatus: "unconfigured" },
                { order: 4, name: "3rd Gate", latitude: null, longitude: null, coordinatesStatus: "unconfigured" },
                { order: 5, name: "Bemco Stop", latitude: null, longitude: null, coordinatesStatus: "unconfigured" },
                { order: 6, name: "Majagaon Cross", latitude: null, longitude: null, coordinatesStatus: "unconfigured" },
                { order: 7, name: "Khadarwadi", latitude: null, longitude: null, coordinatesStatus: "unconfigured" },
                { order: 8, name: "Peeranwadi", latitude: null, longitude: null, coordinatesStatus: "unconfigured" },
                { order: 9, name: "JAIN College Campus", latitude: 15.796169, longitude: 74.473989, coordinatesStatus: "verified" }
            ]
        },
        "BUS_08": {
            routeName: "R.C. Nagar",
            stops: [
                { order: 1, name: "Narayan Hotel", latitude: null, longitude: null, coordinatesStatus: "unconfigured" },
                { order: 2, name: "SBI", latitude: null, longitude: null, coordinatesStatus: "unconfigured" },
                { order: 3, name: "Madoli Road", latitude: null, longitude: null, coordinatesStatus: "unconfigured" },
                { order: 4, name: "Park", latitude: null, longitude: null, coordinatesStatus: "unconfigured" },
                { order: 5, name: "2nd Gate", latitude: null, longitude: null, coordinatesStatus: "unconfigured" },
                { order: 6, name: "3rd Gate", latitude: null, longitude: null, coordinatesStatus: "unconfigured" },
                { order: 7, name: "Bemco Stop", latitude: null, longitude: null, coordinatesStatus: "unconfigured" },
                { order: 8, name: "Majagaon", latitude: null, longitude: null, coordinatesStatus: "unconfigured" },
                { order: 9, name: "Khadarwadi", latitude: null, longitude: null, coordinatesStatus: "unconfigured" },
                { order: 10, name: "Peeranwadi", latitude: null, longitude: null, coordinatesStatus: "unconfigured" },
                { order: 11, name: "JAIN College Campus", latitude: 15.796169, longitude: 74.473989, coordinatesStatus: "verified" }
            ]
        },
        "BUS_09": {
            routeName: "Virat Hotel",
            stops: [
                { order: 1, name: "Virat Hotel", latitude: null, longitude: null, coordinatesStatus: "unconfigured" },
                { order: 2, name: "Bemco Cross", latitude: null, longitude: null, coordinatesStatus: "unconfigured" },
                { order: 3, name: "Majagaon Cross", latitude: null, longitude: null, coordinatesStatus: "unconfigured" },
                { order: 4, name: "Khadarwadi Cross", latitude: null, longitude: null, coordinatesStatus: "unconfigured" },
                { order: 5, name: "Peeranwadi", latitude: null, longitude: null, coordinatesStatus: "unconfigured" },
                { order: 6, name: "JAIN College Campus", latitude: 15.796169, longitude: 74.473989, coordinatesStatus: "verified" }
            ]
        },
        "BUS_10": {
            routeName: "Machhe",
            stops: [
                { order: 1, name: "Sai Garage", latitude: null, longitude: null, coordinatesStatus: "unconfigured" },
                { order: 2, name: "Machhe Hostel", latitude: null, longitude: null, coordinatesStatus: "unconfigured" },
                { order: 3, name: "Majagaon Cross", latitude: null, longitude: null, coordinatesStatus: "unconfigured" },
                { order: 4, name: "Khadarwadi", latitude: null, longitude: null, coordinatesStatus: "unconfigured" },
                { order: 5, name: "Peeranwadi", latitude: null, longitude: null, coordinatesStatus: "unconfigured" },
                { order: 6, name: "JAIN College Campus", latitude: 15.796169, longitude: 74.473989, coordinatesStatus: "verified" }
            ]
        }
    },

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
