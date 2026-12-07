/**
 * ============================================================================
 * JCE COLLEGE BUS TRACKER - DRIVER COCKPIT & GPS ENGINE (PHASE 1 FIXED)
 * ============================================================================
 */

class DriverCockpitApp {
    constructor() {
        this.watchId = null;
        this.isTracking = false;
        this.isOnline = navigator.onLine;
        this.isFirebaseConnected = false;
        this.wakeLock = null;

        this.assignedBusId = null;
        this.assignedBusName = null;
        this.assignedRoute = null;
        this.driverEmail = null;
        this.driverUid = null;
        this.isRegisteredInDb = null;
        this.registrationStatus = "NOT_AUTHENTICATED";
        this.registrationError = null;
        this.errorType = null;

        // GPS state
        this.lastGpsFixTime = 0;
        this.lastGpsCoords = null;
        this.isIndoorTestMode = false;
        this.customAccuracyThreshold = window.APP_CONFIG.GPS_MAX_ACCURACY_THRESHOLD_M; // default 80m

        // Transmission state
        this.lastTransmitTime = 0;
        this.lastPosition = null;
        this.transmitCount = 0;
        this.transmissionState = "IDLE"; // IDLE, CHECKING, READY, WAITING_ACCURACY, TRANSMITTING, FAILED, STOPPED, UNREGISTERED

        this.tickerIntervalId = null;
    }

    /**
     * Initialize Driver App
     */
    init() {
        this.setupAuthObserver();
        this.setupNetworkListeners();
        this.setupUIEventListeners();
        this.updateNetworkUI();
        this.startTickerTimer();
    }

    /**
     * Listen to Auth Service state
     */
    setupAuthObserver() {
        window.authService.init();
        window.authService.onAuthStateChange((state) => {
            const authCard = document.getElementById('auth-view');
            const cockpitCard = document.getElementById('cockpit-view');
            const navLogoutBtn = document.getElementById('btn-nav-logout');
            const mobileAuthCard = document.getElementById('mobile-auth-status-card');
            const mobileLogoutSection = document.getElementById('mobile-logout-section');

            if (state.user) {
                // Driver is authenticated
                this.driverEmail = state.email || state.user.email;
                this.driverUid = state.uid || state.user.uid;
                this.assignedBusId = state.busId;
                this.assignedBusName = state.busName;
                this.assignedRoute = state.route || null;
                this.isRegisteredInDb = state.isRegisteredInDb;
                this.registrationStatus = state.registrationStatus;
                this.errorType = state.errorType;
                this.registrationError = state.registrationError;

                if (authCard) authCard.classList.add('hidden');
                if (cockpitCard) cockpitCard.classList.remove('hidden');
                if (navLogoutBtn) navLogoutBtn.classList.remove('hidden');
                if (mobileAuthCard) mobileAuthCard.classList.remove('hidden');
                if (mobileLogoutSection) mobileLogoutSection.classList.remove('hidden');

                this.updateDriverHeader();
                this.updateDiagnosticHUD();

                if (this.registrationStatus === "REGISTERED" && this.isRegisteredInDb === true && this.assignedBusId) {
                    this.hideError();
                    this.transmissionState = "READY";
                    this.updateTransmissionStatusUI('ready', '🟢 READY TO TRANSMIT');
                } else if (this.registrationStatus === "CHECKING" || this.isRegisteredInDb === null) {
                    this.hideError();
                    this.transmissionState = "CHECKING";
                    this.updateTransmissionStatusUI('paused', '🟡 Checking driver registration in Firebase...');
                } else if (this.registrationStatus === "INACTIVE_DRIVER") {
                    this.transmissionState = "UNREGISTERED";
                    this.showError(`🔴 ${this.registrationError || "Driver account is deactivated in database."}`);
                    this.updateTransmissionStatusUI('error', '🔴 DRIVER DEACTIVATED');
                } else if (this.registrationStatus === "READ_ERROR") {
                    this.transmissionState = "FAILED";
                    this.showError(`🔴 ${this.registrationError || "Firebase error reading driver mapping."}`);
                    this.updateTransmissionStatusUI('error', '🔴 DRIVER MAPPING READ ERROR');
                } else if (this.registrationStatus === "INVALID_MAPPING") {
                    this.transmissionState = "UNREGISTERED";
                    this.showError(`⚠️ ${this.registrationError || `Driver registration exists but busId is missing under /drivers/${this.driverUid}`}`);
                    this.updateTransmissionStatusUI('error', '🔴 INVALID DRIVER MAPPING');
                } else {
                    // NOT_REGISTERED
                    this.transmissionState = "UNREGISTERED";
                    this.showError(`⚠️ Driver registration record not found under /drivers/${this.driverUid} in Firebase Realtime Database.`);
                    this.updateTransmissionStatusUI('error', '🔴 DRIVER NOT REGISTERED IN DATABASE');
                }
            } else {
                // Driver is logged out (NOT_AUTHENTICATED)
                this.driverEmail = null;
                this.driverUid = null;
                this.assignedBusId = null;
                this.assignedBusName = null;
                this.assignedRoute = null;
                this.isRegisteredInDb = false;
                this.registrationStatus = "NOT_AUTHENTICATED";
                this.registrationError = null;
                this.errorType = null;
                this.transmissionState = "IDLE";

                if (this.isTracking) {
                    this.stopTracking();
                }

                if (authCard) authCard.classList.remove('hidden');
                if (cockpitCard) cockpitCard.classList.add('hidden');
                if (navLogoutBtn) navLogoutBtn.classList.add('hidden');
                if (mobileAuthCard) mobileAuthCard.classList.add('hidden');
                if (mobileLogoutSection) mobileLogoutSection.classList.add('hidden');
            }
        });
    }

    /**
     * Update Cockpit Banner with Driver Details
     */
    updateDriverHeader() {
        const busBadge = document.getElementById('cockpit-bus-badge');
        const driverEmailEl = document.getElementById('cockpit-driver-email');
        const busRouteEl = document.getElementById('cockpit-bus-route');
        const mobileEmailEl = document.getElementById('mobile-driver-email');
        const mobileBusBadge = document.getElementById('mobile-assigned-bus-badge');

        if (this.registrationStatus === "REGISTERED" && this.isRegisteredInDb && this.assignedBusId) {
            if (busBadge) busBadge.textContent = `🚌 ${this.assignedBusName || this.assignedBusId} (${this.assignedBusId})`;
            
            // Prioritize dynamic route from driver's Firebase RTDB record (/drivers/{uid})
            let displayRoute = this.assignedRoute;
            if (!displayRoute && window.APP_CONFIG && window.APP_CONFIG.BUSES) {
                const busInfo = window.APP_CONFIG.BUSES.find(b => b.id === this.assignedBusId);
                if (busInfo && busInfo.route) {
                    displayRoute = busInfo.route;
                }
            }

            if (busRouteEl) {
                busRouteEl.textContent = displayRoute ? `Route: ${displayRoute}` : `Route: Assigned Route`;
            }
            if (mobileBusBadge) mobileBusBadge.textContent = `🚌 ${this.assignedBusName || this.assignedBusId}`;
        } else if (this.registrationStatus === "CHECKING" || this.isRegisteredInDb === null) {
            if (busBadge) busBadge.textContent = `🚌 Checking Registration...`;
            if (busRouteEl) busRouteEl.textContent = `Route: Loading...`;
            if (mobileBusBadge) mobileBusBadge.textContent = `🚌 Verifying...`;
        } else if (this.registrationStatus === "INACTIVE_DRIVER") {
            if (busBadge) busBadge.textContent = `🚌 Deactivated`;
            if (busRouteEl) busRouteEl.textContent = `Account status: Inactive in /drivers/${this.driverUid || 'N/A'}`;
            if (mobileBusBadge) mobileBusBadge.textContent = `🚌 Deactivated`;
        } else if (this.registrationStatus === "READ_ERROR") {
            if (busBadge) busBadge.textContent = `🚌 Read Error`;
            if (busRouteEl) busRouteEl.textContent = `Error reading /drivers/${this.driverUid || 'N/A'}`;
            if (mobileBusBadge) mobileBusBadge.textContent = `🚌 Read Error`;
        } else {
            if (busBadge) busBadge.textContent = `🚌 Not Registered`;
            if (busRouteEl) busRouteEl.textContent = `Status: Add UID (${this.driverUid || 'N/A'}) under /drivers in Firebase`;
            if (mobileBusBadge) mobileBusBadge.textContent = `🚌 Not Registered`;
        }

        if (driverEmailEl) driverEmailEl.textContent = this.driverEmail || 'Driver Account';
        if (mobileEmailEl) mobileEmailEl.textContent = this.driverEmail || 'Driver Account';
    }

    /**
     * Start Real-Time Smartphone GPS Tracking
     */
    async startTracking() {
        if (!navigator.geolocation) {
            this.showError("Geolocation API is not supported by your mobile browser.");
            return;
        }

        if (!this.isRegisteredInDb || !this.assignedBusId) {
            this.showError(`⚠️ Cannot start trip: Driver UID (${this.driverUid}) is not registered under /drivers in Realtime Database. Please add this UID in Firebase Console.`);
            return;
        }

        this.hideError();
        this.updateGPSStateUI('waiting', 'Requesting GPS Permission...');

        const geoOptions = {
            enableHighAccuracy: true,  // Requests hardware GPS module
            timeout: 15000,            // 15 second timeout per fix
            maximumAge: 0              // Do not use cached readings
        };

        try {
            await this.requestScreenWakeLock();

            this.watchId = navigator.geolocation.watchPosition(
                (position) => this.handleGPSPosition(position),
                (error) => this.handleGPSError(error),
                geoOptions
            );

            this.isTracking = true;
            this.updateControlsUI(true);
            this.updateGPSStateUI('active', '🟢 GPS ACTIVE - RECEIVING FIXES');
            console.log(`[GPS] Trip started for ${this.assignedBusId}. Watch ID: ${this.watchId}`);

        } catch (err) {
            this.showError("Failed to initiate GPS tracking: " + err.message);
            this.updateGPSStateUI('error', 'GPS Init Failed');
        }
    }

    /**
     * Stop Tracking and update Bus status to offline
     */
    async stopTracking() {
        if (this.watchId !== null) {
            navigator.geolocation.clearWatch(this.watchId);
            this.watchId = null;
        }

        this.isTracking = false;
        this.transmissionState = "STOPPED";
        this.updateControlsUI(false);
        this.updateGPSStateUI('waiting', '⚫ TRIP STOPPED');
        this.releaseScreenWakeLock();

        // Broadcast offline status to Firebase Realtime Database if assigned
        if (this.isRegisteredInDb && this.assignedBusId) {
            await this.broadcastOfflineStatus();
        }
        this.updateDiagnosticHUD();
        console.log(`[GPS] Trip stopped for ${this.assignedBusId}`);
    }

    /**
     * Handle incoming GPS position from smartphone
     */
    handleGPSPosition(position) {
        const coords = position.coords;
        const now = Date.now();

        this.lastGpsFixTime = now;
        this.lastGpsCoords = coords;

        const accuracy = coords.accuracy;
        const threshold = this.customAccuracyThreshold;
        const accuracyAllowed = accuracy <= threshold;

        console.group("📡 [TELEMETRY DEBUG] GPS FIX RECEIVED");
        console.log("[TELEMETRY DEBUG] Assigned Bus:", this.assignedBusId);
        console.log("[TELEMETRY DEBUG] GPS:", {
            latitude: coords.latitude,
            longitude: coords.longitude,
            speed: coords.speed,
            accuracy: coords.accuracy
        });
        console.log("[TELEMETRY DEBUG] Accuracy Allowed:", accuracyAllowed, `(Accuracy: ±${Math.round(accuracy)}m, Limit: ±${threshold}m, Mode: ${this.isIndoorTestMode ? 'INDOOR TEST' : 'PRODUCTION'})`);
        console.groupEnd();

        // 1. Always update Telemetry HUD with real-time phone GPS readings
        this.updateTelemetryHUD(coords);

        // 2. Check Database Registration Guard
        if (!this.isRegisteredInDb || !this.assignedBusId) {
            this.transmissionState = "UNREGISTERED";
            this.updateTransmissionStatusUI('error', '🔴 DRIVER NOT REGISTERED IN DATABASE');
            this.updateDiagnosticHUD();
            return;
        }

        // 3. Accuracy Validation Gate
        if (!accuracyAllowed) {
            // Display location locally on screen, but hold Firebase write until accuracy improves
            this.transmissionState = "WAITING_ACCURACY";
            this.updateTransmissionStatusUI('paused', `⏳ WAITING FOR BETTER ACCURACY (±${Math.round(accuracy)}m > ±${threshold}m limit)`);
            this.updateDiagnosticHUD();
            console.warn(`[TELEMETRY DEBUG] Accuracy ±${Math.round(accuracy)}m exceeds threshold ±${threshold}m. Upload held.`);
            return; // Continue watching for a better fix
        }

        // 4. Smart Throttling: Check minimum elapsed time between writes
        const minInterval = window.APP_CONFIG.GPS_MIN_UPDATE_INTERVAL_MS; // 3 seconds
        const timeElapsed = now - this.lastTransmitTime;

        if (this.transmitCount > 0 && timeElapsed < minInterval) {
            // Throttled locally to avoid flooding Realtime Database
            return;
        }

        // 5. Movement or Heartbeat check
        const distanceDelta = this.calculateDistanceMeters(this.lastPosition, coords);
        const isSignificantMovement = distanceDelta >= window.APP_CONFIG.GPS_DISTANCE_DELTA_MIN_M;
        const isHeartbeat = timeElapsed >= 10000; // Force heartbeat write every 10s even if stationary

        if (isSignificantMovement || isHeartbeat || this.transmitCount === 0) {
            this.transmitLocationToFirebase(coords, now);
        }
    }

    /**
     * Send sanitized GPS payload to Firebase Realtime Database
     */
    async transmitLocationToFirebase(coords, timestamp) {
        const db = window.getDatabase();
        if (!db) {
            this.showError("Firebase Realtime Database instance is unavailable.");
            return;
        }

        if (!this.isRegisteredInDb || !this.assignedBusId) {
            this.showError(`⚠️ Cannot transmit: Driver UID (${this.driverUid}) is not registered in /drivers in Realtime Database.`);
            return;
        }

        // Convert speed m/s -> km/h if present
        let speedKmH = 0;
        if (coords.speed !== null && coords.speed !== undefined && !isNaN(coords.speed) && coords.speed > 0) {
            speedKmH = Math.round(coords.speed * 3.6);
        }

        const payload = {
            busId: this.assignedBusId,
            latitude: Number(coords.latitude.toFixed(6)),
            longitude: Number(coords.longitude.toFixed(6)),
            accuracy: Math.round(coords.accuracy),
            speed: speedKmH,
            heading: (coords.heading !== null && coords.heading !== undefined && !isNaN(coords.heading))
                ? Math.round(coords.heading)
                : null,
            timestamp: timestamp,
            status: "live",
            active: true,
            driverUid: this.driverUid,
            driverEmail: this.driverEmail,
            indoorTest: this.isIndoorTestMode ? true : false
        };

        const writePath = `/buses/${this.assignedBusId}`;

        console.group("🚀 [TELEMETRY DEBUG] FIREBASE TRANSMISSION");
        console.log("[TELEMETRY DEBUG] Assigned Bus:", this.assignedBusId);
        console.log("[TELEMETRY DEBUG] Write Path:", writePath);
        console.log("[TELEMETRY DEBUG] Payload:", payload);
        console.groupEnd();

        try {
            await db.ref(`buses/${this.assignedBusId}`).set(payload);

            console.log("✅ [TELEMETRY DEBUG] Firebase Upload: SUCCESS");

            this.transmitCount++;
            this.lastTransmitTime = timestamp;
            this.lastPosition = { latitude: coords.latitude, longitude: coords.longitude };
            this.transmissionState = "TRANSMITTING";

            this.hideError();
            this.updateGPSStateUI('active', '🟢 GPS ACTIVE - TRANSMITTING');
            const uploadLabel = `${this.transmitCount} successful upload${this.transmitCount === 1 ? '' : 's'}`;
            if (this.isIndoorTestMode) {
                this.updateTransmissionStatusUI('live', `🧪 TEST MODE — UPLOADING (${uploadLabel})`);
            } else {
                this.updateTransmissionStatusUI('live', `🟢 LIVE TRANSMITTED (${uploadLabel})`);
            }
            this.updateDiagnosticHUD();

        } catch (err) {
            console.error("❌ [TELEMETRY DEBUG] Firebase Upload: FAILED", err.code, err.message);
            this.transmissionState = "FAILED";
            this.updateTransmissionStatusUI('error', `🔴 FIREBASE WRITE FAILED`);

            if (err.message && err.message.includes("PERMISSION_DENIED")) {
                this.showError(`🔴 Permission Denied: Driver UID (${this.driverUid}) is not registered in /drivers in Realtime Database. Database rules require: /drivers/${this.driverUid}/busId = "${this.assignedBusId}".`);
            } else {
                this.showError(`🔴 Firebase Write Failed: ${err.message}`);
            }
            this.updateDiagnosticHUD();
        }
    }

    /**
     * Broadcast OFFLINE status on Trip Stop (Atomic Update)
     */
    async broadcastOfflineStatus() {
        const db = window.getDatabase();
        if (!db || !this.assignedBusId) return;

        try {
            console.log(`[TX] Broadcasting offline status to /buses/${this.assignedBusId}`);
            await db.ref(`buses/${this.assignedBusId}`).update({
                status: 'offline',
                active: false,
                timestamp: Date.now()
            });
            this.updateTransmissionStatusUI('stopped', '⚫ TRIP STOPPED (Offline broadcasted)');
        } catch (err) {
            console.warn("[TX] Failed to broadcast offline status:", err.message);
        }
    }

    /**
     * Geolocation Error Handler
     */
    handleGPSError(error) {
        let errorMsg = "An unknown GPS error occurred.";

        switch (error.code) {
            case error.PERMISSION_DENIED:
                errorMsg = "Location permission denied. Please allow location access in your browser settings to track this bus.";
                this.stopTracking();
                break;
            case error.POSITION_UNAVAILABLE:
                errorMsg = "GPS location unavailable. Please check that your device's Location/GPS services are turned ON.";
                break;
            case error.TIMEOUT:
                errorMsg = "GPS location request timed out. Retrying satellite lock...";
                break;
        }

        console.error("[GPS] Error:", error);
        this.showError(errorMsg);
        this.updateGPSStateUI('error', '🔴 GPS ERROR');
        this.updateDiagnosticHUD();
    }

    /**
     * Update Telemetry Values in UI
     */
    updateTelemetryHUD(coords) {
        const latEl = document.getElementById('hud-lat');
        const lngEl = document.getElementById('hud-lng');
        const accEl = document.getElementById('hud-accuracy');
        const speedEl = document.getElementById('hud-speed');
        const headingEl = document.getElementById('hud-heading');

        if (latEl) latEl.textContent = coords.latitude.toFixed(5);
        if (lngEl) lngEl.textContent = coords.longitude.toFixed(5);

        if (accEl) {
            const acc = Math.round(coords.accuracy);
            accEl.textContent = `±${acc} m`;
            accEl.className = 'hud-cell-value';
            if (acc < 15) accEl.classList.add('accuracy-good');
            else if (acc <= this.customAccuracyThreshold) accEl.classList.add('accuracy-warn');
            else accEl.classList.add('accuracy-bad');
        }

        if (speedEl) {
            const speed = coords.speed ? Math.round(coords.speed * 3.6) : 0;
            speedEl.textContent = `${speed} km/h`;
        }

        if (headingEl) {
            const heading = coords.heading ? `${Math.round(coords.heading)}°` : 'N/A';
            headingEl.textContent = heading;
        }
    }

    /**
     * Update Transmission Status UI element
     */
    updateTransmissionStatusUI(statusType, message) {
        const statusEl = document.getElementById('hud-last-update-time');
        const countEl = document.getElementById('hud-transmit-count');

        if (statusEl) {
            statusEl.textContent = message;
            if (statusType === 'live') statusEl.style.color = '#34d399';
            else if (statusType === 'paused') statusEl.style.color = '#fbbf24';
            else if (statusType === 'error') statusEl.style.color = '#f87171';
            else statusEl.style.color = '#94a3b8';
        }

        if (countEl) {
            const uploadText = `${this.transmitCount} successful upload${this.transmitCount === 1 ? '' : 's'}`;
            countEl.textContent = uploadText;
        }
    }

    /**
     * Update Diagnostic Box (Phase 1 Real-Time Diagnostics)
     */
    updateDiagnosticHUD() {
        const diagGps = document.getElementById('diag-gps-status');
        const diagAcc = document.getElementById('diag-gps-accuracy');
        const diagLimit = document.getElementById('diag-accuracy-limit');
        const diagDb = document.getElementById('diag-db-status');
        const diagLastGps = document.getElementById('diag-last-gps-fix');
        const diagLastWrite = document.getElementById('diag-last-write');
        const diagCount = document.getElementById('diag-transmit-count');
        const diagBus = document.getElementById('diag-assigned-bus');
        const diagMapping = document.getElementById('diag-mapping-status');
        const diagUid = document.getElementById('diag-driver-uid');
        const diagState = document.getElementById('diag-transmission-state');

        if (diagGps) {
            diagGps.textContent = this.isTracking ? (this.lastGpsCoords ? "🟢 RECEIVING FIXES" : "🟡 WAITING") : "⚫ IDLE";
        }
        if (diagAcc) {
            diagAcc.textContent = this.lastGpsCoords ? `±${Math.round(this.lastGpsCoords.accuracy)}m` : "N/A";
        }
        if (diagLimit) {
            diagLimit.textContent = this.isIndoorTestMode ? `±500m (TEST MODE)` : `±80m (PRODUCTION)`;
            diagLimit.style.color = this.isIndoorTestMode ? "#f59e0b" : "inherit";
        }
        if (diagDb) {
            diagDb.textContent = this.isFirebaseConnected ? "🟢 CONNECTED" : (this.isOnline ? "🟡 CONNECTING" : "🔴 DISCONNECTED");
            diagDb.style.color = this.isFirebaseConnected ? "#10b981" : (this.isOnline ? "#f59e0b" : "#ef4444");
        }
        if (diagLastGps) {
            diagLastGps.textContent = this.lastGpsFixTime > 0 ? this.formatRelativeTime(this.lastGpsFixTime) : "Never";
        }
        if (diagLastWrite) {
            diagLastWrite.textContent = this.transmitCount > 0 ? this.formatRelativeTime(this.lastTransmitTime) : "Never";
        }
        if (diagCount) {
            diagCount.textContent = `${this.transmitCount} writes`;
        }
        if (diagBus) {
            if (this.registrationStatus === "REGISTERED" && this.isRegisteredInDb && this.assignedBusId) {
                diagBus.textContent = this.assignedBusId;
            } else if (this.registrationStatus === "CHECKING" || this.isRegisteredInDb === null) {
                diagBus.textContent = "Checking...";
            } else {
                diagBus.textContent = "None";
            }
        }
        if (diagMapping) {
            if (this.registrationStatus === "REGISTERED" && this.isRegisteredInDb) {
                diagMapping.textContent = "🟢 VERIFIED IN DB";
                diagMapping.style.color = "#10b981";
            } else if (this.registrationStatus === "CHECKING" || this.isRegisteredInDb === null) {
                diagMapping.textContent = "🟡 CHECKING IN DB";
                diagMapping.style.color = "#f59e0b";
            } else if (this.registrationStatus === "INACTIVE_DRIVER") {
                diagMapping.textContent = "🔴 DRIVER DEACTIVATED";
                diagMapping.style.color = "#ef4444";
            } else if (this.registrationStatus === "READ_ERROR") {
                diagMapping.textContent = "🔴 DRIVER MAPPING READ ERROR";
                diagMapping.style.color = "#ef4444";
            } else if (this.registrationStatus === "INVALID_MAPPING") {
                diagMapping.textContent = "🔴 INVALID DRIVER MAPPING";
                diagMapping.style.color = "#ef4444";
            } else {
                diagMapping.textContent = "🔴 DRIVER NOT REGISTERED";
                diagMapping.style.color = "#ef4444";
            }
        }
        if (diagUid) {
            diagUid.textContent = this.driverUid || "Not logged in";
        }
        if (diagState) {
            if (this.transmissionState === "TRANSMITTING") {
                diagState.textContent = `🟢 TRANSMITTING (${this.transmitCount} sent)`;
                diagState.style.color = "#10b981";
            } else if (this.transmissionState === "WAITING_ACCURACY") {
                diagState.textContent = `🟡 WAITING FOR BETTER ACCURACY`;
                diagState.style.color = "#f59e0b";
            } else if (this.transmissionState === "READY") {
                diagState.textContent = `🟢 READY`;
                diagState.style.color = "#10b981";
            } else if (this.transmissionState === "CHECKING") {
                diagState.textContent = `🟡 CHECKING DRIVER DB`;
                diagState.style.color = "#f59e0b";
            } else if (this.transmissionState === "UNREGISTERED") {
                diagState.textContent = `🔴 NOT REGISTERED IN DB`;
                diagState.style.color = "#ef4444";
            } else if (this.transmissionState === "FAILED") {
                diagState.textContent = `🔴 WRITE FAILED`;
                diagState.style.color = "#ef4444";
            } else {
                diagState.textContent = `⚫ IDLE`;
                diagState.style.color = "#94a3b8";
            }
        }
    }

    /**
     * Distance between two coordinate points in meters (Haversine formula)
     */
    calculateDistanceMeters(p1, p2) {
        if (!p1 || !p2) return 999;
        const R = 6371e3; // Earth radius in meters
        const φ1 = (p1.latitude * Math.PI) / 180;
        const φ2 = (p2.latitude * Math.PI) / 180;
        const Δφ = ((p2.latitude - p1.latitude) * Math.PI) / 180;
        const Δλ = ((p2.longitude - p1.longitude) * Math.PI) / 180;

        const a = Math.sin(Δφ / 2) * Math.sin(Δφ / 2) +
            Math.cos(φ1) * Math.cos(φ2) *
            Math.sin(Δλ / 2) * Math.sin(Δλ / 2);
        const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

        return R * c;
    }

    /**
     * Screen Wake Lock to keep phone display alive during transit
     */
    async requestScreenWakeLock() {
        if ('wakeLock' in navigator) {
            try {
                this.wakeLock = await navigator.wakeLock.request('screen');
                const wakeBadge = document.getElementById('wakelock-status-badge');
                if (wakeBadge) wakeBadge.textContent = '🔒 Screen Kept Awake';
            } catch (err) {
                console.info("[GPS] WakeLock not granted:", err.message);
            }
        }
    }

    releaseScreenWakeLock() {
        if (this.wakeLock) {
            this.wakeLock.release().catch(() => { });
            this.wakeLock = null;
            const wakeBadge = document.getElementById('wakelock-status-badge');
            if (wakeBadge) wakeBadge.textContent = 'Display Normal';
        }
    }

    /**
     * Network event listeners (Online / Offline / Firebase RTDB)
     */
    setupNetworkListeners() {
        window.addEventListener('online', () => {
            this.isOnline = true;
            this.updateNetworkUI();
            this.updateDiagnosticHUD();
        });

        window.addEventListener('offline', () => {
            this.isOnline = false;
            this.isFirebaseConnected = false;
            this.updateNetworkUI();
            this.updateDiagnosticHUD();
        });

        // Check Firebase .info/connected
        const db = window.getDatabase();
        if (db) {
            db.ref('.info/connected').on('value', (snap) => {
                this.isFirebaseConnected = snap.val() === true;
                if (this.isFirebaseConnected) {
                    this.isOnline = true;
                    console.log("[RTDB] Connected");
                } else {
                    console.log("[RTDB] Disconnected");
                }
                this.updateNetworkUI();
                this.updateDiagnosticHUD();
            });
        }
    }

    /**
     * Update Network indicator card in UI
     */
    updateNetworkUI() {
        const netCard = document.getElementById('indicator-network-card');
        const netVal = document.getElementById('indicator-network-value');

        if (netCard && netVal) {
            if (this.isOnline) {
                netCard.className = 'indicator-card state-online';
                netVal.textContent = '🟢 Connected';
            } else {
                netCard.className = 'indicator-card state-offline';
                netVal.textContent = '🔴 Disconnected';
                this.showWarning("Internet connection lost. Live GPS data cannot be uploaded until reconnected.");
            }
        }
    }

    /**
     * Update GPS Status indicator card in UI
     */
    updateGPSStateUI(stateClass, labelText) {
        const gpsCard = document.getElementById('indicator-gps-card');
        const gpsVal = document.getElementById('indicator-gps-value');

        if (gpsCard && gpsVal) {
            gpsCard.className = `indicator-card state-${stateClass}`;
            gpsVal.textContent = labelText;
        }
    }

    /**
     * Toggle Big Action Buttons (START / STOP)
     */
    updateControlsUI(isTracking) {
        const startBtn = document.getElementById('btn-start-trip');
        const stopBtn = document.getElementById('btn-stop-trip');

        if (startBtn && stopBtn) {
            if (isTracking) {
                startBtn.classList.add('hidden');
                stopBtn.classList.remove('hidden');
            } else {
                startBtn.classList.remove('hidden');
                stopBtn.classList.add('hidden');
            }
        }
    }

    showError(msg) {
        const banner = document.getElementById('driver-alert-banner');
        if (banner) {
            banner.textContent = msg;
            banner.className = 'driver-error-banner';
            banner.classList.remove('hidden');
        }
    }

    showWarning(msg) {
        const banner = document.getElementById('driver-alert-banner');
        if (banner) {
            banner.textContent = msg;
            banner.className = 'driver-error-banner';
            banner.style.background = 'rgba(245, 158, 11, 0.2)';
            banner.style.color = '#fde68a';
            banner.style.borderColor = 'rgba(245, 158, 11, 0.4)';
            banner.classList.remove('hidden');
        }
    }

    hideError() {
        const banner = document.getElementById('driver-alert-banner');
        if (banner) {
            banner.classList.add('hidden');
        }
    }

    /**
     * 1-second interval to update diagnostic relative timestamps
     */
    startTickerTimer() {
        this.tickerIntervalId = setInterval(() => {
            this.updateDiagnosticHUD();
        }, 1000);
    }

    formatRelativeTime(timestamp) {
        if (!timestamp) return "Never";
        const seconds = Math.floor((Date.now() - timestamp) / 1000);
        if (seconds < 4) return "Just now";
        if (seconds < 60) return `${seconds}s ago`;
        const minutes = Math.floor(seconds / 60);
        return `${minutes}m ago`;
    }

    /**
     * Setup UI Button Listeners
     */
    setupUIEventListeners() {
        // Password Eye Visibility Toggle
        const togglePasswordBtn = document.getElementById('btn-toggle-password-visibility');
        const passwordInput = document.getElementById('login-password');
        const eyeIcon = document.getElementById('password-eye-icon');
        if (togglePasswordBtn && passwordInput && eyeIcon) {
            togglePasswordBtn.addEventListener('click', () => {
                const isPassword = passwordInput.type === 'password';
                passwordInput.type = isPassword ? 'text' : 'password';
                eyeIcon.textContent = isPassword ? '🙈' : '👁️';
            });
        }

        // Forgot Password Modal Handlers
        const forgotPasswordBtn = document.getElementById('btn-forgot-password');
        const forgotPasswordModal = document.getElementById('forgot-password-modal');
        const closeModalBtn = document.getElementById('btn-close-modal');
        const forgotPasswordForm = document.getElementById('forgot-password-form');
        const modalFeedback = document.getElementById('modal-feedback-box');
        const btnSendReset = document.getElementById('btn-send-reset');

        if (forgotPasswordBtn && forgotPasswordModal) {
            forgotPasswordBtn.addEventListener('click', (e) => {
                e.preventDefault();
                forgotPasswordModal.classList.remove('hidden');
                if (modalFeedback) modalFeedback.classList.add('hidden');
                const loginEmailInput = document.getElementById('login-email');
                const resetEmailInput = document.getElementById('reset-email');
                if (resetEmailInput && loginEmailInput && loginEmailInput.value) {
                    resetEmailInput.value = loginEmailInput.value;
                }
            });
        }

        if (closeModalBtn && forgotPasswordModal) {
            closeModalBtn.addEventListener('click', () => {
                forgotPasswordModal.classList.add('hidden');
            });
        }

        if (forgotPasswordForm) {
            forgotPasswordForm.addEventListener('submit', async (e) => {
                e.preventDefault();
                const resetEmail = document.getElementById('reset-email').value;
                if (!resetEmail) return;

                if (btnSendReset) {
                    btnSendReset.disabled = true;
                    btnSendReset.innerHTML = `<span class="btn-spinner"></span> <span>Sending...</span>`;
                }
                if (modalFeedback) modalFeedback.classList.add('hidden');

                try {
                    await window.authService.resetPassword(resetEmail);
                    if (modalFeedback) {
                        modalFeedback.textContent = "✅ Password reset instructions sent to your email.";
                        modalFeedback.className = "modal-feedback-box success";
                        modalFeedback.classList.remove('hidden');
                    }
                } catch (err) {
                    if (modalFeedback) {
                        modalFeedback.textContent = `⚠️ ${err.message || "Failed to send password reset email."}`;
                        modalFeedback.className = "modal-feedback-box error";
                        modalFeedback.classList.remove('hidden');
                    }
                } finally {
                    if (btnSendReset) {
                        btnSendReset.disabled = false;
                        btnSendReset.innerHTML = `<span>Send Reset Link ➔</span>`;
                    }
                }
            });
        }

        // Login form submit
        const loginForm = document.getElementById('driver-login-form');
        const authErrorBox = document.getElementById('auth-error-box');
        const btnLoginSubmit = document.getElementById('btn-login-submit');

        if (loginForm) {
            loginForm.addEventListener('submit', async (e) => {
                e.preventDefault();
                const email = document.getElementById('login-email').value;
                const password = document.getElementById('login-password').value;

                if (authErrorBox) authErrorBox.classList.add('hidden');
                if (btnLoginSubmit) {
                    btnLoginSubmit.disabled = true;
                    btnLoginSubmit.innerHTML = `<span class="btn-spinner"></span> <span>Signing in...</span>`;
                }

                try {
                    await window.authService.login(email, password);
                } catch (err) {
                    if (authErrorBox) {
                        let userFriendlyMessage = err.message || "Invalid email or password.";
                        if (err.code === 'auth/invalid-credential' || err.code === 'auth/wrong-password' || err.code === 'auth/user-not-found') {
                            userFriendlyMessage = "Invalid driver email or password. Please verify your credentials.";
                        } else if (err.code === 'auth/too-many-requests') {
                            userFriendlyMessage = "Access temporarily disabled due to multiple failed attempts. Please try again in a moment.";
                        } else if (err.code === 'auth/network-request-failed') {
                            userFriendlyMessage = "Network connection failed. Please check your internet connection.";
                        }
                        authErrorBox.innerHTML = `<span>⚠️ ${userFriendlyMessage}</span>`;
                        authErrorBox.classList.remove('hidden');

                        const authCard = document.querySelector('.auth-card');
                        if (authCard) {
                            authCard.classList.remove('shake-animation');
                            void authCard.offsetWidth; // trigger reflow
                            authCard.classList.add('shake-animation');
                        }
                    }
                } finally {
                    if (btnLoginSubmit) {
                        btnLoginSubmit.disabled = false;
                        btnLoginSubmit.innerHTML = `<span>SIGN IN</span> <span class="btn-arrow">➔</span>`;
                    }
                }
            });
        }

        // Start Trip button
        const startBtn = document.getElementById('btn-start-trip');
        if (startBtn) {
            startBtn.addEventListener('click', () => this.startTracking());
        }

        // Stop Trip button
        const stopBtn = document.getElementById('btn-stop-trip');
        if (stopBtn) {
            stopBtn.addEventListener('click', () => {
                if (confirm("Are you sure you want to stop this trip? Students will see this bus as inactive.")) {
                    this.stopTracking();
                }
            });
        }

        // Mobile Navigation Drawer Toggle & Accessibility
        const mobileNavToggle = document.getElementById('btn-driver-nav-toggle');
        const mobileNavMenu = document.getElementById('driver-nav-menu');

        const closeMobileMenu = () => {
            if (mobileNavMenu && !mobileNavMenu.classList.contains('hidden')) {
                mobileNavMenu.classList.add('hidden');
                if (mobileNavToggle) {
                    mobileNavToggle.setAttribute('aria-expanded', 'false');
                    mobileNavToggle.setAttribute('aria-label', 'Open navigation menu');
                }
            }
        };

        const openMobileMenu = () => {
            if (mobileNavMenu && mobileNavMenu.classList.contains('hidden')) {
                mobileNavMenu.classList.remove('hidden');
                if (mobileNavToggle) {
                    mobileNavToggle.setAttribute('aria-expanded', 'true');
                    mobileNavToggle.setAttribute('aria-label', 'Close navigation menu');
                }
            }
        };

        const toggleMobileMenu = () => {
            if (mobileNavMenu) {
                if (mobileNavMenu.classList.contains('hidden')) {
                    openMobileMenu();
                } else {
                    closeMobileMenu();
                }
            }
        };

        if (mobileNavToggle) {
            mobileNavToggle.addEventListener('click', (e) => {
                e.stopPropagation();
                toggleMobileMenu();
            });
        }

        // Close mobile menu when clicking outside
        document.addEventListener('click', (e) => {
            if (mobileNavMenu && !mobileNavMenu.classList.contains('hidden')) {
                const isClickInside = mobileNavMenu.contains(e.target) || (mobileNavToggle && mobileNavToggle.contains(e.target));
                if (!isClickInside) {
                    closeMobileMenu();
                }
            }
        });

        // Close on Escape key press
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' || e.key === 'Esc') {
                closeMobileMenu();
            }
        });

        // Close menu when clicking on navigation links
        if (mobileNavMenu) {
            const navLinks = mobileNavMenu.querySelectorAll('a.mobile-nav-link');
            navLinks.forEach(link => {
                link.addEventListener('click', () => {
                    closeMobileMenu();
                });
            });
        }

        // Shared Logout handler for desktop and mobile
        const handleLogout = async (e) => {
            if (e) e.preventDefault();
            closeMobileMenu();
            if (confirm("Log out of driver account?")) {
                await window.authService.logout();
            }
        };

        // Top nav / Logout button (Desktop)
        const navLogoutBtn = document.getElementById('btn-nav-logout');
        if (navLogoutBtn) {
            navLogoutBtn.addEventListener('click', handleLogout);
        }

        // Mobile Drawer / Logout button (Mobile)
        const mobileNavLogoutBtn = document.getElementById('btn-mobile-nav-logout');
        if (mobileNavLogoutBtn) {
            mobileNavLogoutBtn.addEventListener('click', handleLogout);
        }

        // Optional test accuracy toggle button for indoor/laptop testing
        const toggleAccuracyBtn = document.getElementById('btn-toggle-test-accuracy');
        if (toggleAccuracyBtn) {
            toggleAccuracyBtn.addEventListener('click', (e) => {
                e.preventDefault();
                if (!this.isIndoorTestMode) {
                    this.isIndoorTestMode = true;
                    this.customAccuracyThreshold = 500; // Allows indoor testing with accuracy up to 500m
                    toggleAccuracyBtn.textContent = '🧪 TEST MODE — ACCURACY LIMIT ≤500m';
                    toggleAccuracyBtn.classList.add('active');
                    console.log("[TELEMETRY DEBUG] Indoor Test Mode: ACTIVATED (accuracy limit ≤500m)");
                } else {
                    this.isIndoorTestMode = false;
                    this.customAccuracyThreshold = (window.APP_CONFIG && window.APP_CONFIG.GPS_MAX_ACCURACY_THRESHOLD_M) || 80;
                    toggleAccuracyBtn.textContent = '🧪 INDOOR TEST MODE';
                    toggleAccuracyBtn.classList.remove('active');
                    console.log("[TELEMETRY DEBUG] Indoor Test Mode: DEACTIVATED (accuracy limit ≤80m)");
                }
                this.updateDiagnosticHUD();
            });
        }
    }
}

// Global initialization on DOM ready
document.addEventListener('DOMContentLoaded', () => {
    window.driverApp = new DriverCockpitApp();
    window.driverApp.init();
});
