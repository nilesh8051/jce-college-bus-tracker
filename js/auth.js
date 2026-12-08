/**
 * ============================================================================
 * JCE COLLEGE BUS TRACKER - DRIVER AUTHENTICATION SERVICE (PHASE 1 AUTHORITATIVE)
 * ============================================================================
 */

console.log("🔥 [AUTH] AUTH.JS LOADED — 2026-09-05");

class AuthService {
    constructor() {
        this.currentUser = null;
        this.assignedBusId = null;
        this.assignedBusName = null;
        this.assignedRoute = null;
        this.isRegisteredInDb = null;
        this.registrationStatus = "NOT_AUTHENTICATED";
        this.registrationError = null;
        this.errorType = null;
        this.authStateListeners = [];
        this.isChecking = false;
    }

    /**
     * Initialize Auth listener
     */
    init() {
        const auth = window.getAuth ? window.getAuth() : (typeof firebase !== 'undefined' ? firebase.auth() : null);
        if (!auth) {
            console.warn("[AUTH] Firebase Auth SDK not initialized.");
            return;
        }

        auth.onAuthStateChanged(async (user) => {
            this.currentUser = user;
            if (user) {
                const uid = String(user.uid).trim();
                this.isChecking = true;
                this.registrationStatus = "CHECKING";
                this.assignedRoute = null;
                this.isRegisteredInDb = null;
                this.registrationError = null;
                this.errorType = null;

                // 1. Emit CHECKING state immediately before async RTDB lookup
                this.notifyListeners({
                    user,
                    uid: uid,
                    email: user.email,
                    busId: null,
                    busName: null,
                    route: null,
                    isRegisteredInDb: null,
                    registrationStatus: "CHECKING",
                    registrationError: null,
                    errorType: null
                });

                console.group("🔥 [AUTH] DRIVER REGISTRATION CHARACTER INVESTIGATION");
                console.log("AUTH UID:", uid);
                console.log("AUTH UID JSON:", JSON.stringify(uid));
                console.log("AUTH UID LENGTH:", uid.length);
                console.log("AUTH EMAIL:", user.email);
                console.log("Firebase project:", (window.app && window.app.options) ? window.app.options.projectId : (typeof firebase !== 'undefined' ? firebase.app().options.projectId : 'N/A'));
                console.log("Database URL:", (window.app && window.app.options) ? window.app.options.databaseURL : (typeof firebase !== 'undefined' ? firebase.app().options.databaseURL : 'N/A'));
                
                if (console.table) {
                    console.table(
                        [...uid].map((character, index) => ({
                            index,
                            character,
                            code: character.charCodeAt(0),
                            hex: character.charCodeAt(0).toString(16)
                        }))
                    );
                }
                console.groupEnd();

                // 2. Perform authoritative RTDB lookup
                try {
                    const busInfo = await this.fetchDriverBusAssignment(uid, user.email);
                    this.isChecking = false;
                    this.assignedBusId = busInfo.busId;
                    this.assignedBusName = busInfo.name;
                    this.assignedRoute = busInfo.route || null;
                    this.isRegisteredInDb = busInfo.isRegisteredInDb;
                    this.registrationStatus = busInfo.registrationStatus;
                    this.registrationError = busInfo.registrationError;
                    this.errorType = busInfo.errorType;

                    console.group("🔥 [AUTH] DRIVER LOOKUP RESULT");
                    console.log("REGISTRATION STATE:", this.registrationStatus);
                    console.log("ASSIGNED BUS:", this.assignedBusId);
                    console.log("ASSIGNED ROUTE:", this.assignedRoute);
                    console.log("IS REGISTERED IN DB:", this.isRegisteredInDb);
                    console.groupEnd();

                    this.notifyListeners({
                        user,
                        uid: uid,
                        email: user.email,
                        busId: this.assignedBusId,
                        busName: this.assignedBusName,
                        route: this.assignedRoute,
                        isRegisteredInDb: this.isRegisteredInDb,
                        registrationStatus: this.registrationStatus,
                        registrationError: this.registrationError,
                        errorType: this.errorType
                    });
                } catch (error) {
                    this.isChecking = false;
                    console.error("[AUTH] Error during driver lookup:", error);
                    this.assignedBusId = null;
                    this.assignedBusName = null;
                    this.assignedRoute = null;
                    this.isRegisteredInDb = false;
                    this.registrationStatus = "READ_ERROR";
                    this.registrationError = error.message;
                    this.errorType = "READ_ERROR";

                    this.notifyListeners({
                        user,
                        uid: uid,
                        email: user.email,
                        busId: null,
                        busName: null,
                        route: null,
                        isRegisteredInDb: false,
                        registrationStatus: "READ_ERROR",
                        registrationError: error.message,
                        errorType: "READ_ERROR"
                    });
                }
            } else {
                console.log("[AUTH] Driver not authenticated / signed out.");
                this.isChecking = false;
                this.currentUser = null;
                this.assignedBusId = null;
                this.assignedBusName = null;
                this.assignedRoute = null;
                this.isRegisteredInDb = false;
                this.registrationStatus = "NOT_AUTHENTICATED";
                this.registrationError = null;
                this.errorType = null;

                this.notifyListeners({
                    user: null,
                    uid: null,
                    email: null,
                    busId: null,
                    busName: null,
                    route: null,
                    isRegisteredInDb: false,
                    registrationStatus: "NOT_AUTHENTICATED",
                    registrationError: null,
                    errorType: null
                });
            }
        });
    }

    /**
     * Subscribe to authentication state changes
     */
    onAuthStateChange(callback) {
        this.authStateListeners.push(callback);
        callback({
            user: this.currentUser,
            uid: this.currentUser ? String(this.currentUser.uid).trim() : null,
            email: this.currentUser ? this.currentUser.email : null,
            busId: this.assignedBusId,
            busName: this.assignedBusName,
            route: this.assignedRoute,
            isRegisteredInDb: this.isRegisteredInDb,
            registrationStatus: this.registrationStatus,
            registrationError: this.registrationError,
            errorType: this.errorType
        });
    }

    notifyListeners(state) {
        this.authStateListeners.forEach(cb => {
            try {
                cb(state);
            } catch (err) {
                console.error("[AUTH] Listener error:", err);
            }
        });
    }

    /**
     * Sign in with Email and Password
     */
    async login(email, password) {
        const auth = window.getAuth ? window.getAuth() : (typeof firebase !== 'undefined' ? firebase.auth() : null);
        if (!auth) {
            throw new Error("Firebase Authentication is not configured. Please check js/firebase-config.js.");
        }

        const trimmedEmail = email.trim().toLowerCase();
        const userCredential = await auth.signInWithEmailAndPassword(trimmedEmail, password);
        return userCredential.user;
    }

    /**
     * Sign out current driver
     */
    async logout() {
        const auth = window.getAuth ? window.getAuth() : (typeof firebase !== 'undefined' ? firebase.auth() : null);
        if (auth) {
            await auth.signOut();
        }
        this.currentUser = null;
        this.assignedBusId = null;
        this.assignedBusName = null;
        this.assignedRoute = null;
        this.isRegisteredInDb = false;
        this.registrationStatus = "NOT_AUTHENTICATED";
        this.registrationError = null;
        this.errorType = null;
    }

    /**
     * Send password reset email
     */
    async resetPassword(email) {
        const auth = window.getAuth ? window.getAuth() : (typeof firebase !== 'undefined' ? firebase.auth() : null);
        if (!auth) {
            throw new Error("Authentication service is unavailable.");
        }
        const cleanEmail = email.trim().toLowerCase();
        await auth.sendPasswordResetEmail(cleanEmail);
    }

    /**
     * Fetch the driver's assigned bus strictly from Firebase Realtime Database (/drivers/{uid})
     */
    async fetchDriverBusAssignment(uid, email) {
        const db = window.getDatabase ? window.getDatabase() : (typeof firebase !== 'undefined' ? firebase.database() : null);
        if (!db) {
            console.warn("[AUTH] Database instance unavailable for driver lookup.");
            return {
                busId: null,
                name: null,
                isRegisteredInDb: false,
                registrationStatus: "READ_ERROR",
                registrationError: "Firebase Realtime Database is unavailable.",
                errorType: "NO_DB"
            };
        }

        // Byte-for-byte exact UID as returned by Firebase Auth
        const cleanUid = String(uid).trim();
        const path = "drivers/" + cleanUid;
        const ref = db.ref(path);

        console.log("QUERY PATH:", ref.toString());
        console.log("QUERY KEY:", JSON.stringify(cleanUid));

        try {
            const snapshot = await ref.once("value");

            console.log("SNAPSHOT EXISTS:", snapshot.exists());
            console.log("SNAPSHOT VALUE:", snapshot.val());

            if (snapshot.exists()) {
                const driverData = snapshot.val();

                // Enforce admin approval status before allowing driver access
                if (driverData && driverData.approvalStatus === "pending") {
                    return {
                        busId: null,
                        name: driverData.name || null,
                        route: null,
                        isRegisteredInDb: false,
                        registrationStatus: "PENDING_APPROVAL",
                        registrationError: "Your driver registration is pending approval by the JCE Fleet Administrator.",
                        errorType: "PENDING_APPROVAL"
                    };
                }

                if (driverData && driverData.approvalStatus === "rejected") {
                    return {
                        busId: null,
                        name: driverData.name || null,
                        route: null,
                        isRegisteredInDb: false,
                        registrationStatus: "REJECTED_DRIVER",
                        registrationError: driverData.rejectionReason || "Your driver registration request was declined by the Fleet Administrator.",
                        errorType: "REJECTED_DRIVER"
                    };
                }

                // Check if account is deactivated
                if (driverData && driverData.active === false) {
                    return {
                        busId: null,
                        name: driverData.name || null,
                        route: null,
                        isRegisteredInDb: false,
                        registrationStatus: "INACTIVE_DRIVER",
                        registrationError: `Driver account for UID ${cleanUid} is marked as inactive in database.`,
                        errorType: "INACTIVE_DRIVER"
                    };
                }

                if (driverData && driverData.busId && String(driverData.busId).trim() !== "") {
                    const assignedBusId = String(driverData.busId).trim();
                    const busObj = window.APP_CONFIG && window.APP_CONFIG.BUSES 
                        ? window.APP_CONFIG.BUSES.find(b => b.id === assignedBusId) 
                        : null;
                    const displayName = busObj ? busObj.name : (driverData.name || assignedBusId);
                    
                    // Authoritative route from Firebase /drivers/{uid} record
                    const assignedRoute = (driverData.route && String(driverData.route).trim() !== "")
                        ? String(driverData.route).trim()
                        : (busObj && busObj.route ? busObj.route : null);

                    return {
                        busId: assignedBusId,
                        authorizedRoutes: driverData.authorizedRoutes || { [assignedBusId]: true },
                        name: displayName,
                        route: assignedRoute,
                        isRegisteredInDb: true,
                        registrationStatus: "REGISTERED",
                        registrationError: null,
                        errorType: null
                    };
                } else {
                    return {
                        busId: null,
                        name: null,
                        route: null,
                        isRegisteredInDb: false,
                        registrationStatus: "INVALID_MAPPING",
                        registrationError: `Driver record found under /drivers/${cleanUid} but 'busId' is missing or empty.`,
                        errorType: "INVALID_MAPPING"
                    };
                }
            } else {
                return {
                    busId: null,
                    name: null,
                    route: null,
                    isRegisteredInDb: false,
                    registrationStatus: "NOT_REGISTERED",
                    registrationError: `Driver registration record not found under /drivers/${cleanUid} in Firebase Realtime Database.`,
                    errorType: "NOT_REGISTERED"
                };
            }
        } catch (err) {
            console.error("[AUTH] RTDB READ ERROR:", err);
            return {
                busId: null,
                name: null,
                route: null,
                isRegisteredInDb: false,
                registrationStatus: "READ_ERROR",
                registrationError: err.message || "Failed to read driver record from Firebase.",
                errorType: "READ_ERROR"
            };
        }
    }
}

// Global instance & debug helper
window.authService = new AuthService();

window.debugDriverMapping = async function () {
    const auth = window.getAuth ? window.getAuth() : (typeof firebase !== 'undefined' ? firebase.auth() : null);
    const user = auth ? auth.currentUser : null;

    if (!user) {
        console.error("[AUTH DEBUG] No authenticated user found. Sign in first.");
        return;
    }

    const uid = String(user.uid).trim();
    const db = window.getDatabase ? window.getDatabase() : (typeof firebase !== 'undefined' ? firebase.database() : null);
    if (!db) {
        console.error("[AUTH DEBUG] Database instance unavailable.");
        return;
    }

    const path = "drivers/" + uid;
    const ref = db.ref(path);

    console.group("🔥 [AUTH] DRIVER FIREBASE LIVE DEBUG");
    console.log("AUTH UID:", uid);
    console.log("AUTH UID JSON:", JSON.stringify(uid));
    console.log("AUTH UID LENGTH:", uid.length);
    console.log("AUTH EMAIL:", user.email);
    console.log("Firebase project:", (db.app && db.app.options) ? db.app.options.projectId : 'N/A');
    console.log("Database URL:", (db.app && db.app.options) ? db.app.options.databaseURL : 'N/A');
    console.log("QUERY PATH:", ref.toString());
    console.log("QUERY KEY:", JSON.stringify(uid));

    if (console.table) {
        console.table(
            [...uid].map((character, index) => ({
                index,
                character,
                code: character.charCodeAt(0),
                hex: character.charCodeAt(0).toString(16)
            }))
        );
    }

    try {
        const snapshot = await ref.once("value");
        console.log("SNAPSHOT EXISTS:", snapshot.exists());
        console.log("SNAPSHOT VALUE:", snapshot.val());

        if (snapshot.exists()) {
            const data = snapshot.val();
            const busId = data ? data.busId : null;
            const route = data ? data.route : null;
            console.log("REGISTRATION STATE: REGISTERED");
            console.log("ASSIGNED BUS:", busId);
            console.log("ASSIGNED ROUTE:", route);
            console.log("✅ [AUTH] DRIVER FOUND & VERIFIED IN DB");
        } else {
            console.warn("REGISTRATION STATE: NOT_REGISTERED");
            console.warn("ASSIGNED BUS: null");
            console.error("❌ [AUTH] DRIVER NOT FOUND AT PATH:", path);
        }
        return snapshot;
    } catch (error) {
        console.error("REGISTRATION STATE: READ_ERROR");
        console.error("❌ [AUTH] FIREBASE READ ERROR:", error);
        console.error("Code:", error.code);
        console.error("Message:", error.message);
        throw error;
    } finally {
        console.groupEnd();
    }
};
