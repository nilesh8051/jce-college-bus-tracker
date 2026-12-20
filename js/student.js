/**
 * ============================================================================
 * JCE LIVE CAMPUS TRANSIT - STUDENT MAP CONTROLLER
 * Brand: JCE COLLEGE BUS TRACKER (Connect • Track • Arrive)
 * Developer: Nilesh (Civil Engineering Student • JCE Belagavi)
 * ============================================================================
 */

class StudentMapApp {
    constructor() {
        this.map = null;
        this.markers = {}; // busId -> L.Marker
        this.busData = {};  // busId -> telemetry data
        this.filterQuery = "";
        this.decayIntervalId = null;
        this.selectedBusId = 'BUS_01';
        this.followBus = true;
        this.busesSearchQuery = "";
        this.routesSearchQuery = "";
        this.isFullScreenMap = false;
        this.defaultRoutes = { ...((window.APP_CONFIG && window.APP_CONFIG.ROUTES) || {}) };
        this.liveRoutesMap = {};
        this.proximityAlertCooldown = {};
        this.proximityWasInside = {};

        // Student's Local GPS Location State (100% Client-Side Only — Never sent to Firebase)
        this.studentLocation = null; // { latitude, longitude, accuracy, timestamp }
        this.locationPermissionDenied = false;
        this.studentMarker = null;   // L.Marker for student
        this.studentAccuracyCircle = null; // L.Circle for accuracy radius
        this.campusMarker = null;    // L.Marker for JCE Campus
        this.campusCircle = null;    // L.Circle for campus boundary
        this.routeStopsGroup = null; // L.LayerGroup for verified route stop markers
        this.locationWatchId = null;
        this.isLocating = false;
        this.hasLocationPermission = false;

        // Diagnostic connection states (Preserved for system health)
        this.connectionState = "CONNECTING"; // CONNECTING, CONNECTED, DISCONNECTED
        this.listenerState = "INITIALIZING";  // INITIALIZING, LISTENING, ACTIVE, ERROR
        this.lastDbEventTimestamp = 0;
        this.lastErrorMessage = null;
        this.busesWithDataCount = 0;
        this.driverUidCache = {};

        // Initialize state for all 10 buses
        window.APP_CONFIG.BUSES.forEach(bus => {
            this.busData[bus.id] = {
                busId: bus.id,
                name: bus.name,
                route: bus.route || "Route not assigned",
                driverName: bus.driverName || null,
                vehicleNumber: bus.vehicleNumber || null,
                latitude: null,
                longitude: null,
                accuracy: null,
                speed: null,
                heading: null,
                timestamp: null,
                status: 'offline'
            };
        });
    }

    /**
     * Get authoritative route for a given busId
     * Prefers dynamic route from Firebase (/drivers/{driverUid} or /buses/{busId}),
     * falls back to APP_CONFIG.BUSES, or 'Route not assigned'
     */
    getBusRoute(busId) {
        const bus = this.busData[busId];
        if (bus && bus.route && String(bus.route).trim() !== "" && !bus.route.includes("⇄")) {
            return String(bus.route).trim();
        }
        const cfg = window.APP_CONFIG && window.APP_CONFIG.BUSES 
            ? window.APP_CONFIG.BUSES.find(b => b.id === busId) 
            : null;
        if (cfg && cfg.route && String(cfg.route).trim() !== "") {
            return String(cfg.route).trim();
        }
        return "Route not assigned";
    }

    /**
     * Get driver name or email without deriving or splitting
     */
    getBusDriver(busId) {
        const bus = this.busData[busId];
        if (bus) {
            if (bus.driverName && String(bus.driverName).trim() !== "") {
                return String(bus.driverName).trim();
            }
            if (bus.driverEmail && String(bus.driverEmail).trim() !== "") {
                return String(bus.driverEmail).trim();
            }
        }
        const cfg = window.APP_CONFIG && window.APP_CONFIG.BUSES 
            ? window.APP_CONFIG.BUSES.find(b => b.id === busId) 
            : null;
        if (cfg && cfg.driverName) {
            return cfg.driverName;
        }
        return "Assigned Driver";
    }

    /**
     * Fetch driver record from /drivers/{driverUid} in Firebase RTDB
     */
    fetchDriverRecord(busId, driverUid) {
        const db = window.getDatabase ? window.getDatabase() : (typeof firebase !== 'undefined' ? firebase.database() : null);
        const currentUser = (typeof firebase !== 'undefined' && firebase.auth) ? firebase.auth().currentUser : null;
        if (!db || !driverUid || !currentUser || currentUser.uid !== driverUid) return;

        this.driverUidCache[driverUid] = { pending: true };

        db.ref(`drivers/${driverUid}`).once('value').then(snap => {
            if (snap && snap.exists()) {
                const driverData = snap.val();
                if (driverData) {
                    const driverRoute = (driverData.route && String(driverData.route).trim() !== "")
                        ? String(driverData.route).trim()
                        : null;
                    const driverName = (driverData.driverName || driverData.name)
                        ? String(driverData.driverName || driverData.name).trim()
                        : null;

                    this.driverUidCache[driverUid] = {
                        route: driverRoute,
                        name: driverName
                    };

                    if (this.busData[busId]) {
                        if (driverRoute) {
                            this.busData[busId].route = driverRoute;
                        }
                        if (driverName) {
                            this.busData[busId].driverName = driverName;
                        }
                    }

                    this.renderBusList();
                    this.updateSelectedBusPanel();
                    if (this.markers[busId]) {
                        this.markers[busId].setPopupContent(this.createPopupHtml(this.busData[busId]));
                    }
                }
            }
        }).catch(() => {
            // Unauthenticated read rejected by security rules — gracefully use authoritative bus configuration
        });
    }

    /**
     * Initialize Leaflet map, UI listeners, and Firebase real-time listeners
     */
    init() {
        this.initLeafletMap();
        this.selectedBusId = 'BUS_01';
        this.renderBusList();
        this.renderRoutesDirectory();
        this.updateSelectedBusPanel();
        this.updateStatsBar();
        this.setupEventListeners();
        this.connectFirebase();
        this.startDecayTimer();
        // Location is strictly optional; only requested when user taps "Enable My GPS"
    }

    /**
     * Check permission and initialize student location tracking smoothly on load
     */
    initStudentLocation() {
        if (!('geolocation' in navigator)) {
            this.locationPermissionDenied = true;
            this.updateSelectedBusProximity();
            return;
        }

        // Check Permissions API if supported to detect pre-granted or pre-denied state
        if (navigator.permissions && navigator.permissions.query) {
            navigator.permissions.query({ name: 'geolocation' }).then((result) => {
                if (result.state === 'denied') {
                    this.locationPermissionDenied = true;
                    this.updateSelectedBusProximity();
                } else if (result.state === 'granted') {
                    this.requestStudentLocation(false);
                }
                result.onchange = () => {
                    if (result.state === 'denied') {
                        this.locationPermissionDenied = true;
                        this.studentLocation = null;
                        this.updateSelectedBusProximity();
                    } else if (result.state === 'granted') {
                        this.locationPermissionDenied = false;
                        this.requestStudentLocation(false);
                    }
                };
            }).catch(() => {});
        }

        // Request initial position quietly (panToStudent = false) so user isn't panned away
        this.requestStudentLocation(false);
    }

    /**
     * Create Leaflet Map with OpenStreetMap tiles and JCE Campus landmark
     */
    initLeafletMap() {
        const center = window.APP_CONFIG.DEFAULT_MAP_CENTER || [15.796168933319946, 74.4739886576932];
        const zoom = window.APP_CONFIG.DEFAULT_MAP_ZOOM || 13;

        this.map = L.map('map', {
            center: center,
            zoom: zoom,
            zoomControl: false,
            attributionControl: false
        });

        // Add standard OpenStreetMap tiles (100% Free, no API key needed)
        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
            maxZoom: 19
        }).addTo(this.map);

        // 4. Subtle Metric Scale Indicator in lower-left corner
        L.control.scale({ position: 'bottomleft', imperial: false, metric: true }).addTo(this.map);

        // Official JCE College Campus Landmark Marker (Navy + Gold Visual Identity)
        const campusIcon = L.divIcon({
            className: 'jce-campus-marker',
            html: `
                <div class="campus-landmark-badge" title="JCE College Campus • Main Transit Hub">
                    <span class="campus-icon">🏫</span>
                    <div class="campus-text-group">
                        <span class="campus-title">JCE College Campus</span>
                        <span class="campus-subtitle">MAIN TRANSIT HUB</span>
                    </div>
                </div>
            `,
            iconSize: [165, 38],
            iconAnchor: [82, 19],
            popupAnchor: [0, -19]
        });

        this.campusMarker = L.marker(center, { icon: campusIcon, zIndexOffset: 300 }).addTo(this.map);
        this.campusMarker.bindPopup(`
            <div class="bus-popup-card">
                <div class="popup-header">
                    <div class="popup-title">🎓 JCE College Campus</div>
                    <span class="status-chip live"><span class="pulse-beacon live"></span> TRANSIT HUB</span>
                </div>
                <div class="popup-route">Jain College of Engineering &bull; Belagavi</div>
                <div style="font-size:0.75rem;color:#475569;margin-top:0.4rem;line-height:1.45;">
                    Central departure and arrival hub for all 10 campus bus routes.
                </div>
            </div>
        `);

        // Subtle Campus Transit Zone Boundary (180m radius)
        this.campusCircle = L.circle(center, {
            radius: 180,
            color: '#F5A900',
            fillColor: '#F5A900',
            fillOpacity: 0.08,
            weight: 1.5,
            dashArray: '4, 4'
        }).addTo(this.map);

        // Layer group for verified route stops
        this.routeStopsGroup = L.layerGroup().addTo(this.map);

        // Pause bus auto-follow when user pans the map manually
        this.map.on('dragstart', () => {
            this.setFollowBus(false);
        });
    }

    setFollowBus(enabled) {
        this.followBus = Boolean(enabled);
        const btn = document.getElementById('btn-follow-bus');
        const label = document.getElementById('follow-bus-label');
        if (btn) btn.classList.toggle('active', this.followBus);
        if (label) label.textContent = this.followBus ? 'Following' : 'Follow Bus';
    }

    /**
     * Connect to Firebase Realtime Database
     */
    connectFirebase() {
        const configBanner = document.getElementById('config-banner');
        if (!window.isFirebaseConfigured()) {
            if (configBanner) configBanner.classList.remove('hidden');
            console.info("[JCE BUS] Notice: Firebase config waiting in js/firebase-config.js.");
            return;
        } else {
            if (configBanner) configBanner.classList.add('hidden');
        }

        const db = window.getDatabase();
        if (!db) {
            this.connectionState = "DISCONNECTED";
            this.listenerState = "ERROR";
            this.lastErrorMessage = "Firebase Database instance not found.";
            this.updateDiagnosticHUD();
            return;
        }

        console.log("[STUDENT] Establishing connection to Realtime Database...");

        // 1. Connection state monitor
        db.ref('.info/connected').on('value', (snap) => {
            const isConnected = snap.val() === true;
            this.connectionState = isConnected ? "CONNECTED" : "DISCONNECTED";
            if (isConnected) {
                console.log("[RTDB] Connected");
            } else {
                console.log("[RTDB] Disconnected");
            }
            this.updateDiagnosticHUD();
        });

        // 2. Real-time /routes & /system listeners so Admin changes reflect immediately
        db.ref('routes').on('value', (snap) => {
            this.liveRoutesMap = (snap && snap.exists()) ? (snap.val() || {}) : {};
            window.APP_CONFIG.ROUTES = this.getMergedRoutesMap();
            this.renderBusList();
            if (typeof this.renderRoutesDirectory === 'function') this.renderRoutesDirectory();
            this.updateSelectedBusPanel();
            this.updateRouteStopMarkers(this.selectedBusId);
            if (window.studentPortal && window.studentPortal.onRoutesUpdate) {
                window.studentPortal.onRoutesUpdate(window.APP_CONFIG.ROUTES);
            }
        });

        db.ref('system').on('value', (snap) => {
            if (snap && snap.exists()) {
                const cfg = snap.val() || {};
                if (cfg.liveThresholdMs) window.APP_CONFIG.STATUS_LIVE_THRESHOLD_MS = cfg.liveThresholdMs;
                if (cfg.staleThresholdMs) window.APP_CONFIG.STATUS_STALE_THRESHOLD_MS = cfg.staleThresholdMs;
                if (window.studentPortal && window.studentPortal.onSystemConfig) {
                    window.studentPortal.onSystemConfig(cfg);
                }
            }
        });

        // 3. Real-time /buses listener
        const busesRef = db.ref('buses');
        this.listenerState = "LISTENING";
        this.updateDiagnosticHUD();
        console.log("📡 [STUDENT RTDB DEBUG] Buses listener connected");

        busesRef.on('value', (snapshot) => {
            this.lastDbEventTimestamp = Date.now();
            this.listenerState = "ACTIVE";
            const data = snapshot.val();
            let countWithData = 0;

            if (data) {
                // Prune any bus deleted by Admin from both busData and active map markers
                Object.keys(this.busData).forEach(existingId => {
                    if (!Object.prototype.hasOwnProperty.call(data, existingId)) {
                        delete this.busData[existingId];
                        if (this.markers[existingId]) {
                            if (this.map) this.map.removeLayer(this.markers[existingId]);
                            delete this.markers[existingId];
                        }
                    }
                });

                // Keep busData aligned with Firebase /buses so Admin additions/edits/deletions sync immediately
                Object.keys(data).forEach(busId => {
                    const update = data[busId];
                    if (!update) return;
                    const existing = this.busData[busId] || { busId, name: update.name || busId.replace('_', ' '), route: update.route || 'Assigned Route' };
                    const isValidLat = typeof update.latitude === 'number' && !isNaN(update.latitude) && update.latitude >= -90 && update.latitude <= 90;
                    const isValidLng = typeof update.longitude === 'number' && !isNaN(update.longitude) && update.longitude >= -180 && update.longitude <= 180;

                    let resolvedRoute = existing.route;
                    if (update.route && String(update.route).trim() !== "" && !update.route.includes("⇄")) {
                        resolvedRoute = String(update.route).trim();
                    } else if (update.driverUid && this.driverUidCache[update.driverUid] && this.driverUidCache[update.driverUid].route && !this.driverUidCache[update.driverUid].route.includes("⇄")) {
                        resolvedRoute = this.driverUidCache[update.driverUid].route;
                    }

                    let resolvedDriverName = existing.driverName;
                    if (update.driverName && String(update.driverName).trim() !== "") {
                        resolvedDriverName = String(update.driverName).trim();
                    } else if (update.driverUid && this.driverUidCache[update.driverUid] && this.driverUidCache[update.driverUid].name) {
                        resolvedDriverName = this.driverUidCache[update.driverUid].name;
                    }

                    this.busData[busId] = {
                        ...existing,
                        ...update,
                        busId,
                        route: resolvedRoute,
                        driverName: resolvedDriverName,
                        latitude: isValidLat ? update.latitude : null,
                        longitude: isValidLng ? update.longitude : null,
                        timestamp: typeof update.timestamp === 'number' ? update.timestamp : null
                    };

                    if (update.driverUid && !this.driverUidCache[update.driverUid]) {
                        this.fetchDriverRecord(busId, update.driverUid);
                    }

                    if (isValidLat && isValidLng) {
                        countWithData++;
                        this.updateBusMarker(busId);
                    }
                });
            }

            const syncTimeEl = document.getElementById('pwa-last-synced');
            if (syncTimeEl) {
                syncTimeEl.textContent = '• Synced ' + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
            }

            this.busesWithDataCount = countWithData;
            window.APP_CONFIG.ROUTES = this.getMergedRoutesMap();
            this.evaluateBusStatuses();
            this.renderBusList();
            if (typeof this.renderRoutesDirectory === 'function') this.renderRoutesDirectory();
            if (window.studentPortal && window.studentPortal.onBusesUpdate) {
                window.studentPortal.onBusesUpdate(this.busData);
            }
            if (window.studentPortal && window.studentPortal.onRoutesUpdate) {
                window.studentPortal.onRoutesUpdate(window.APP_CONFIG.ROUTES);
            }
            this.updateStatsBar();
            this.updateSelectedBusPanel();
            this.updateSelectedBusProximity();
            this.updateDiagnosticHUD();
        }, (error) => {
            console.error("[STUDENT] Realtime Database read error:", error);
            this.listenerState = "ERROR";
            this.lastErrorMessage = `${error.code || 'ERROR'}: ${error.message}`;
            this.updateDiagnosticHUD();
        });
    }

    /**
     * Create or update a Leaflet Marker for a specific bus
     */
    updateBusMarker(busId) {
        const bus = this.busData[busId];
        if (!bus || typeof bus.latitude !== 'number' || typeof bus.longitude !== 'number') {
            return;
        }

        const latLng = [bus.latitude, bus.longitude];
        const status = this.getCalculatedStatus(bus);
        const heading = typeof bus.heading === 'number' && !isNaN(bus.heading) ? bus.heading : 0;
        const iconHtml = this.createMarkerHtml(busId, status, heading);

        const customIcon = L.divIcon({
            className: 'custom-bus-marker',
            html: iconHtml,
            iconSize: [54, 62],
            iconAnchor: [27, 24],
            popupAnchor: [0, -24]
        });

        if (!this.markers[busId]) {
            // Create new marker
            const marker = L.marker(latLng, { icon: customIcon }).addTo(this.map);
            marker.bindPopup(this.createPopupHtml(bus));
            marker.on('click', () => {
                this.selectBus(busId, false);
            });
            this.markers[busId] = marker;
            console.log(`[STUDENT] Created new marker for ${busId} at [${bus.latitude}, ${bus.longitude}]`);
        } else {
            // Move existing marker smoothly without recreating
            const marker = this.markers[busId];
            marker.setLatLng(latLng);
            marker.setIcon(customIcon);
            marker.setPopupContent(this.createPopupHtml(bus));
            if (this.followBus && busId === this.selectedBusId && this.map) {
                this.map.panTo(latLng, { animate: true, duration: 0.9 });
            }
            console.log(`[STUDENT] ${busId} marker updated to [${bus.latitude}, ${bus.longitude}]`);
        }
    }

    /**
     * Generate Top-Down Yellow North-Facing Bus SVG Marker rotated cleanly along GPS heading
     * (Matches native Android APK bus markers — zero circular surround)
     */
    createMarkerHtml(busId, status, heading = 0) {
        const busNum = busId.replace('_', ' ');
        const isLive = status === 'live';
        const isDelayed = status === 'stale' || status === 'delayed';
        const borderHex = isLive ? '#10B981' : (isDelayed ? '#F59E0B' : '#64748B');
        const bodyHex = status === 'offline' ? '#CBA55C' : '#F5A900';
        const stripeHex = isLive ? '#1E40AF' : (isDelayed ? '#92400E' : '#475569');
        const rot = typeof heading === 'number' && !isNaN(heading) ? heading : 0;

        return `
            <div class="topdown-bus-pin ${status}" style="display:flex;flex-direction:column;align-items:center;">
                <svg width="34" height="44" viewBox="0 0 64 96" style="transform:rotate(${rot}deg);filter:drop-shadow(0 2px 4px rgba(7,14,30,0.35));" aria-hidden="true">
                    <rect x="4" y="20" width="6" height="8" rx="2" fill="#0F172A"/>
                    <rect x="54" y="20" width="6" height="8" rx="2" fill="#0F172A"/>
                    <rect x="9" y="4" width="46" height="88" rx="12" fill="${borderHex}"/>
                    <rect x="13" y="8" width="38" height="80" rx="9" fill="#FFFFFF" fill-opacity="0.9"/>
                    <rect x="15" y="10" width="34" height="76" rx="8" fill="${bodyHex}"/>
                    <rect x="18" y="16" width="28" height="13" rx="4" fill="#0F172A"/>
                    <rect x="29" y="34" width="6" height="36" rx="3" fill="${stripeHex}"/>
                    <rect x="20" y="75" width="24" height="5" rx="2" fill="#0F172A"/>
                    <polygon points="32,7 27,13 37,13" fill="#0B152D"/>
                </svg>
                <span style="margin-top:2px;background:#FFFFFF;color:#0B1730;border:1px solid ${borderHex};border-radius:6px;padding:1px 5px;font-size:9px;font-weight:800;line-height:1.1;white-space:nowrap;">${busNum}</span>
            </div>
        `;
    }

    /**
     * Generate HTML for Marker Popup (Clean passenger focus)
     */
    createPopupHtml(bus) {
        const busId = bus.busId || this.selectedBusId;
        const status = this.getCalculatedStatus(bus);
        const statusBadge = this.createStatusChipHtml(status);
        const speedText = (bus.speed !== null && bus.speed !== undefined && !isNaN(bus.speed)) 
            ? `${Math.round(bus.speed)} km/h` 
            : '0 km/h';
        const lastUpdated = this.formatRelativeTime(bus.timestamp);
        const routeName = this.getBusRoute(busId);
        const driverName = this.getBusDriver(busId);
        const routeConfig = (window.APP_CONFIG && window.APP_CONFIG.ROUTES)
            ? (window.APP_CONFIG.ROUTES[busId] || (routeName && window.APP_CONFIG.ROUTES[routeName]))
            : null;
        const stopCountText = (routeConfig && Array.isArray(routeConfig.stops))
            ? `${routeConfig.stops.length} Stops`
            : null;

        return `
            <div class="bus-popup-card">
                <div class="popup-header">
                    <div class="popup-title">🚌 ${bus.name || bus.busId}</div>
                    ${statusBadge}
                </div>
                <div class="popup-route">${routeName}${stopCountText ? ` &bull; ${stopCountText}` : ''}</div>
                <div class="popup-grid">
                    <div class="popup-metric-item">
                        <span>Speed</span>
                        <strong>${speedText}</strong>
                    </div>
                    <div class="popup-metric-item">
                        <span>Driver</span>
                        <strong>${driverName}</strong>
                    </div>
                </div>
                <div class="popup-updated">Last update: ${lastUpdated}</div>
            </div>
        `;
    }

    /**
     * Status chip HTML helper
     */
    createStatusChipHtml(status) {
        if (status === 'live') {
            return `<span class="status-chip live"><span class="pulse-beacon live"></span> LIVE</span>`;
        } else if (status === 'stale' || status === 'delayed') {
            return `<span class="status-chip delayed">🟠 DELAYED</span>`;
        } else {
            return `<span class="status-chip offline">⚫ OFFLINE</span>`;
        }
    }

    /**
     * Calculate dynamic freshness status based on timestamp and thresholds
     */
    getCalculatedStatus(bus) {
        if (!bus.timestamp || bus.status === 'offline' || bus.active === false || bus.latitude === null) {
            return 'offline';
        }
        const delta = Date.now() - bus.timestamp;
        if (delta <= window.APP_CONFIG.STATUS_LIVE_THRESHOLD_MS) {
            return 'live';
        } else if (delta <= window.APP_CONFIG.STATUS_STALE_THRESHOLD_MS) {
            return 'stale';
        } else {
            return 'offline';
        }
    }

    /**
     * Dynamic status evaluation loop
     */
    evaluateBusStatuses() {
        Object.keys(this.busData).forEach(busId => {
            const bus = this.busData[busId];
            if (this.markers[busId]) {
                const currentStatus = this.getCalculatedStatus(bus);
                const marker = this.markers[busId];
                const hdg = typeof bus.heading === 'number' && !isNaN(bus.heading) ? bus.heading : 0;
                marker.setIcon(L.divIcon({
                    className: 'custom-bus-marker',
                    html: this.createMarkerHtml(busId, currentStatus, hdg),
                    iconSize: [54, 62],
                    iconAnchor: [27, 24],
                    popupAnchor: [0, -24]
                }));
                marker.setPopupContent(this.createPopupHtml(bus));
            }
        });

        // Diagnostic log for BUS_01
        if (this.busData['BUS_01']) {
            const b01 = this.busData['BUS_01'];
            const status01 = this.getCalculatedStatus(b01);
            if (b01.latitude !== null) {
                console.log(`📡 [STUDENT RTDB DEBUG] BUS_01: ${status01.toUpperCase()} | Speed: ${b01.speed}km/h, Age: ${b01.timestamp ? Math.round((Date.now() - b01.timestamp) / 1000) + 's' : 'N/A'}`);
            }
        }
        this.evaluateProximityAlerts();
    }

    getMergedRoutesMap() {
        const merged = {};
        const keySet = new Set([
            ...Object.keys(this.busData || {}),
            ...Object.keys(this.liveRoutesMap || {})
        ]);
        if (keySet.size === 0) {
            Object.keys(this.defaultRoutes || {}).forEach(k => keySet.add(k));
        }
        Array.from(keySet).sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).forEach(busId => {
            const liveR = (this.liveRoutesMap && this.liveRoutesMap[busId]) || {};
            const bus = (this.busData && this.busData[busId]) || {};
            const defR = (this.defaultRoutes && this.defaultRoutes[busId]) || {};
            const liveStops = Array.isArray(liveR.stops) ? liveR.stops : [];
            const defStops = Array.isArray(defR.stops) ? defR.stops : [];
            merged[busId] = {
                busId,
                routeName: (liveR.routeName && String(liveR.routeName).trim()) ||
                    (bus.route && !String(bus.route).includes('⇄') && String(bus.route).trim()) ||
                    (defR.routeName && String(defR.routeName).trim()) ||
                    busId,
                stops: liveStops.length > 0 ? liveStops : defStops
            };
        });
        return merged;
    }

    evaluateProximityAlerts() {
        if (!this.studentLocation) return;
        const cfg = window.studentPortal && typeof window.studentPortal.getAlertConfig === 'function'
            ? window.studentPortal.getAlertConfig()
            : { enabled: false, busId: this.selectedBusId, radiusMeters: 0 };
        if (!cfg || !cfg.enabled || !cfg.radiusMeters || cfg.radiusMeters <= 0) return;

        const targetId = cfg.busId || this.selectedBusId || 'BUS_01';
        const bus = this.busData[targetId];
        if (!bus || typeof bus.latitude !== 'number' || typeof bus.longitude !== 'number') return;

        const status = this.getCalculatedStatus(bus);
        if (status === 'offline') {
            this.proximityWasInside[targetId] = false;
            return;
        }

        const dist = this.calculateDistance(
            this.studentLocation.latitude,
            this.studentLocation.longitude,
            bus.latitude,
            bus.longitude
        );
        const inside = dist <= cfg.radiusMeters;
        if (!inside) {
            this.proximityWasInside[targetId] = false;
            return;
        }

        const now = Date.now();
        const lastAlertAt = this.proximityAlertCooldown[targetId] || 0;
        const cooldownMs = 5 * 60 * 1000;
        if (this.proximityWasInside[targetId] && (now - lastAlertAt) < cooldownMs) {
            return;
        }

        this.proximityWasInside[targetId] = true;
        this.proximityAlertCooldown[targetId] = now;
        const label = bus.name || targetId.replace('_', ' ');
        const msg = `${label} (${this.getBusRoute(targetId)}) is approx. ${this.formatDistance(dist)} away!`;
        this.showLocationToast(`${label} Approaching`, msg, false);
        try {
            if ('Notification' in window && Notification.permission === 'granted') {
                new Notification(`${label} is Approaching`, { body: msg, icon: 'assets/pwa-icon-192.png' });
            }
        } catch {}
    }

    /**
     * Render the 10-Bus List with AUTO-SORTING (LIVE -> DELAYED -> OFFLINE)
     */
    renderBusList() {
        const container = document.getElementById('bus-list-container');
        if (!container) return;

        const filterLower = (this.busesSearchQuery || this.filterQuery || "").trim().toLowerCase();
        
        // 1. Build live fleet list from Firebase /buses (reflecting Admin edits live)
        const allFleet = Object.keys(this.busData).map(id => ({
            id,
            name: this.busData[id].name || id.replace('_', ' '),
            ...this.busData[id]
        }));

        this.renderMapQuickMatches(allFleet);

        let busList = allFleet.filter(b => {
            if (!filterLower) return true;
            const route = this.getBusRoute(b.id);
            const routeConfig = (window.APP_CONFIG && window.APP_CONFIG.ROUTES)
                ? (window.APP_CONFIG.ROUTES[b.id] || (route && window.APP_CONFIG.ROUTES[route]))
                : null;
            const matchesStop = routeConfig && Array.isArray(routeConfig.stops)
                ? routeConfig.stops.some(s => s.name && s.name.toLowerCase().includes(filterLower))
                : false;

            return b.id.toLowerCase().includes(filterLower) ||
                   b.name.toLowerCase().includes(filterLower) ||
                   route.toLowerCase().includes(filterLower) ||
                   matchesStop;
        });

        const dirBadge = document.getElementById('buses-directory-badge');
        if (dirBadge) dirBadge.textContent = `${allFleet.length} BUSES`;

        if (busList.length === 0) {
            container.innerHTML = `<div style="text-align:center;padding:2rem 1rem;color:var(--text-muted);font-size:0.85rem;font-weight:600;">No buses match "${this.filterQuery}".</div>`;
            return;
        }

        // 2. Auto-Sort Priority: LIVE (1) -> DELAYED / STALE (2) -> OFFLINE (3) -> Bus ID
        const getStatusRank = (status) => {
            if (status === 'live') return 1;
            if (status === 'stale' || status === 'delayed') return 2;
            return 3;
        };

        busList.sort((a, b) => {
            const busA = this.busData[a.id] || a;
            const busB = this.busData[b.id] || b;
            const rankA = getStatusRank(this.getCalculatedStatus(busA));
            const rankB = getStatusRank(this.getCalculatedStatus(busB));

            if (rankA !== rankB) {
                return rankA - rankB;
            }
            return a.id.localeCompare(b.id, undefined, { numeric: true });
        });

        // 3. Render Cards
        container.innerHTML = busList.map(item => {
            const bus = this.busData[item.id] || item;
            const status = this.getCalculatedStatus(bus);
            const statusBadge = this.createStatusChipHtml(status);
            const speedText = (bus.speed !== null && bus.speed !== undefined && !isNaN(bus.speed)) 
                ? `${Math.round(bus.speed)} km/h` 
                : '0 km/h';

            // Distance if student location and bus coordinates available
            let distanceText = status !== 'offline' ? 'On Route' : 'Parked';
            if (this.studentLocation && typeof bus.latitude === 'number' && typeof bus.longitude === 'number' && !isNaN(bus.latitude) && !isNaN(bus.longitude)) {
                const dist = this.calculateDistance(this.studentLocation.latitude, this.studentLocation.longitude, bus.latitude, bus.longitude);
                distanceText = this.formatDistance(dist);
            }

            const isSelected = this.selectedBusId === item.id ? 'active-selected' : '';
            const isLiveClass = status === 'live' ? 'bus-status-live' : '';
            const routeName = this.getBusRoute(item.id);
            const routeConfig = (window.APP_CONFIG && window.APP_CONFIG.ROUTES)
                ? (window.APP_CONFIG.ROUTES[item.id] || (routeName && window.APP_CONFIG.ROUTES[routeName]))
                : null;
            const stopCountBadge = routeConfig && Array.isArray(routeConfig.stops)
                ? `<span class="bus-card-stop-count">${routeConfig.stops.length} Stops</span>`
                : '';

            return `
                <div class="bus-item-card ${isSelected} ${isLiveClass}" data-bus-id="${item.id}" role="button" tabindex="0" aria-label="Select ${item.name}">
                    <div class="bus-card-top">
                        <div class="bus-id-tag">
                            <span>🚌</span>
                            <span>${item.name}</span>
                        </div>
                        <div style="display:flex;align-items:center;gap:0.4rem;">
                            ${stopCountBadge}
                            ${statusBadge}
                            <span class="bus-card-chevron">&gt;</span>
                        </div>
                    </div>
                    <div class="bus-route-name">${routeName}</div>
                    <div class="bus-card-meta">
                        <span class="bus-card-speed">⚡ ${speedText}</span>
                        <span class="bus-card-distance">${distanceText}</span>
                    </div>
                </div>
            `;
        }).join('');

        // Attach click listeners to cards
        container.querySelectorAll('.bus-item-card').forEach(card => {
            const handleSelect = () => {
                const busId = card.getAttribute('data-bus-id');
                this.selectBus(busId, true);
            };

            card.addEventListener('click', handleSelect);
            card.addEventListener('keydown', (e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    handleSelect();
                }
            });
        });
    }

    /**
     * Update Fleet Statistics Bar (Fleet, Live, Delayed, Offline)
     */
    updateStatsBar() {
        let liveCount = 0;
        let staleCount = 0;
        let offlineCount = 0;

        Object.keys(this.busData).forEach(busId => {
            const status = this.getCalculatedStatus(this.busData[busId]);
            if (status === 'live') liveCount++;
            else if (status === 'stale') staleCount++;
            else offlineCount++;
        });

        const totalEl = document.getElementById('stat-total-count');
        const liveEl = document.getElementById('stat-live-count');
        const staleEl = document.getElementById('stat-stale-count');
        const offlineEl = document.getElementById('stat-offline-count');

        if (totalEl) totalEl.textContent = Object.keys(this.busData).length || window.APP_CONFIG.BUS_COUNT;
        if (liveEl) liveEl.textContent = liveCount;
        if (staleEl) staleEl.textContent = staleCount;
        if (offlineEl) offlineEl.textContent = offlineCount;
    }

    /**
     * Render live Routes Directory Tab synced directly from Firebase /routes
     */
    renderRoutesDirectory() {
        const container = document.getElementById('routes-directory-list');
        const badge = document.getElementById('routes-directory-badge');
        if (!container) return;
        const routesObj = this.getMergedRoutesMap();
        const q = (this.routesSearchQuery || '').trim().toLowerCase();
        const allList = Object.keys(routesObj).sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).map(k => ({ busId: k, ...routesObj[k] }));
        const list = q
            ? allList.filter(r => {
                const stops = Array.isArray(r.stops) ? r.stops : [];
                return (
                    r.busId.toLowerCase().includes(q) ||
                    (r.routeName || '').toLowerCase().includes(q) ||
                    stops.some(s => (s.name || '').toLowerCase().includes(q))
                );
            })
            : allList;
        if (badge) badge.textContent = `${allList.length} ROUTES`;
        if (list.length === 0) {
            container.innerHTML = `<div style="text-align:center;padding:2rem 1rem;color:var(--text-muted);font-size:0.85rem;font-weight:600;">No routes match "${this.routesSearchQuery}".</div>`;
            return;
        }
        container.innerHTML = list.map(r => {
            const stops = Array.isArray(r.stops) ? r.stops : [];
            const bus = this.busData[r.busId] || {};
            const stopsPreview = stops.map(s => `${s.order}. ${s.name}`).join(' • ');
            return `
                <div class="bus-item-card" data-route-bus="${r.busId}">
                    <div class="bus-card-top">
                        <div class="bus-id-tag"><span>🗺️</span><span>${r.routeName}</span></div>
                        <span class="bus-card-stop-count">${r.busId.replace('_', ' ')} • ${stops.length} Stops</span>
                    </div>
                    <div class="bus-route-name" style="font-size:0.78rem;color:var(--text-muted);font-weight:600;line-height:1.45;">
                        ${stopsPreview || 'No stops configured'}
                    </div>
                    <div class="bus-card-meta">
                        <span>Driver: ${bus.driverName || 'Assigned Driver'}</span>
                        <span style="color:var(--jce-blue);font-weight:800;">Track on Map &rarr;</span>
                    </div>
                </div>
            `;
        }).join('');

        container.querySelectorAll('[data-route-bus]').forEach(card => {
            card.addEventListener('click', () => {
                const bid = card.getAttribute('data-route-bus');
                this.selectBus(bid, true);
                if (window.studentPortal && window.studentPortal.switchTab) {
                    window.studentPortal.switchTab('map');
                }
            });
        });
    }

    renderMapQuickMatches(allFleet) {
        const container = document.getElementById('map-quick-matches');
        if (!container) return;
        const q = (this.filterQuery || '').trim().toLowerCase();
        if (!q) {
            container.classList.add('hidden');
            container.innerHTML = '';
            return;
        }
        const matches = allFleet.filter(b => {
            const route = this.getBusRoute(b.id);
            const routeConfig = (window.APP_CONFIG && window.APP_CONFIG.ROUTES)
                ? (window.APP_CONFIG.ROUTES[b.id] || (route && window.APP_CONFIG.ROUTES[route]))
                : null;
            const matchesStop = routeConfig && Array.isArray(routeConfig.stops)
                ? routeConfig.stops.some(s => s.name && s.name.toLowerCase().includes(q))
                : false;
            return b.id.toLowerCase().includes(q) || b.name.toLowerCase().includes(q) || route.toLowerCase().includes(q) || matchesStop;
        });
        if (matches.length === 0) {
            container.classList.add('hidden');
            container.innerHTML = '';
            return;
        }
        container.classList.remove('hidden');
        container.innerHTML = matches.map(b => `
            <button type="button" class="pwa-quick-chip ${b.id === this.selectedBusId ? 'active' : ''}" data-quick-bus="${b.id}">
                ${b.name} • ${this.getBusRoute(b.id)}
            </button>
        `).join('');
        container.querySelectorAll('[data-quick-bus]').forEach(btn => {
            btn.addEventListener('click', () => {
                this.selectBus(btn.getAttribute('data-quick-bus'), true);
            });
        });
    }

    /**
     * Update Preserved Diagnostic Telemetry Hooks
     */
    updateDiagnosticHUD() {
        const dbStatusEl = document.getElementById('student-diag-db');
        const listenerStatusEl = document.getElementById('student-diag-listener');
        const busesCountEl = document.getElementById('student-diag-buses');
        const lastEventEl = document.getElementById('student-diag-last-event');

        if (dbStatusEl) {
            dbStatusEl.textContent = this.connectionState;
        }

        if (listenerStatusEl) {
            listenerStatusEl.textContent = this.listenerState;
        }

        if (busesCountEl) {
            busesCountEl.textContent = `${this.busesWithDataCount} / 10`;
        }

        if (lastEventEl) {
            lastEventEl.textContent = this.lastErrorMessage || (this.lastDbEventTimestamp > 0 ? this.formatRelativeTime(this.lastDbEventTimestamp) : "Waiting...");
        }
    }

    /**
     * Select and zoom in on a specific bus
     */
    selectBus(busId, panMap = true) {
        this.selectedBusId = busId;
        this.setFollowBus(true);
        this.renderBusList();
        this.updateSelectedBusPanel();
        this.updateSelectedBusProximity();

        const bus = this.busData[busId];
        if (bus && typeof bus.latitude === 'number' && typeof bus.longitude === 'number') {
            if (panMap && this.map) {
                this.map.flyTo([bus.latitude, bus.longitude], 16, { duration: 1.2 });
                if (this.markers[busId]) {
                    this.markers[busId].openPopup();
                }
            }
        }

        // On mobile, switch to Map tab if triggered from Buses directory
        if (panMap && window.studentPortal && window.studentPortal.switchTab) {
            window.studentPortal.switchTab('map');
        }
        if (typeof window.trackPwaEvent === 'function') {
            window.trackPwaEvent('bus_selected', { busId });
        }
    }

    /**
     * Recenter map to fit active buses, campus hub, and student location
     */
    recenterMap() {
        const points = [];
        
        // 1. Add active buses
        Object.keys(this.busData).forEach(busId => {
            const bus = this.busData[busId];
            if (bus && typeof bus.latitude === 'number' && typeof bus.longitude === 'number' && this.getCalculatedStatus(bus) !== 'offline') {
                points.push([bus.latitude, bus.longitude]);
            }
        });

        // 2. Always include JCE Campus center
        const campusCenter = window.APP_CONFIG.DEFAULT_MAP_CENTER || [15.796168933319946, 74.4739886576932];
        points.push(campusCenter);

        // 3. Include student location if active
        if (this.studentLocation && typeof this.studentLocation.latitude === 'number') {
            points.push([this.studentLocation.latitude, this.studentLocation.longitude]);
        }

        if (points.length > 1) {
            const bounds = L.latLngBounds(points);
            this.map.fitBounds(bounds, { padding: [45, 45], maxZoom: 15 });
        } else {
            this.map.setView(campusCenter, window.APP_CONFIG.DEFAULT_MAP_ZOOM || 13);
        }
    }

    /**
     * Focus on JCE Campus Main Hub
     */
    focusCampus() {
        const campusCenter = window.APP_CONFIG.DEFAULT_MAP_CENTER || [15.796168933319946, 74.4739886576932];
        if (this.map) {
            this.map.flyTo(campusCenter, 15, { duration: 1.2 });
            if (this.campusMarker) this.campusMarker.openPopup();
        }
    }

    /**
     * Toggle Full Screen Map Mode
     */
    toggleFullScreenMap(forceState = null) {
        const mapShell = document.getElementById('map-card-shell');
        const topBar = document.getElementById('full-map-top-bar');
        const fullSheet = document.getElementById('full-map-selected-sheet');
        if (!mapShell) return;

        const nextState = forceState !== null ? forceState : !this.isFullScreenMap;
        this.isFullScreenMap = nextState;

        if (this.isFullScreenMap) {
            mapShell.classList.add('full-screen-mode');
            document.body.classList.add('full-map-active');
            if (topBar) topBar.classList.remove('hidden');
            if (fullSheet) fullSheet.classList.remove('hidden');
            this.updateFullMapSheet();
        } else {
            mapShell.classList.remove('full-screen-mode');
            document.body.classList.remove('full-map-active');
            if (topBar) topBar.classList.add('hidden');
            if (fullSheet) fullSheet.classList.add('hidden');
        }

        setTimeout(() => {
            if (this.map) {
                this.map.invalidateSize();
            }
            if (window.studentPortal && typeof window.studentPortal.updateBackButton === 'function') {
                window.studentPortal.updateBackButton();
            }
        }, 150);
    }

    /**
     * Update mini sheet in full map mode
     */
    updateFullMapSheet() {
        const nameEl = document.getElementById('full-sheet-bus-name');
        const routeEl = document.getElementById('full-sheet-bus-route');
        const statusEl = document.getElementById('full-sheet-bus-status');
        if (!nameEl) return;

        const busId = this.selectedBusId || 'BUS_01';
        const bus = this.busData[busId] || window.APP_CONFIG.BUSES.find(b => b.id === busId);
        if (bus) {
            nameEl.textContent = bus.name || bus.busId;
            if (routeEl) routeEl.textContent = this.getBusRoute(busId);
            if (statusEl) statusEl.innerHTML = this.createStatusChipHtml(this.getCalculatedStatus(bus));
        }
    }

    /**
     * Relative time formatter ("Just now", "12s ago", "2m ago")
     */
    formatRelativeTime(timestamp) {
        if (!timestamp) return "Never";
        const seconds = Math.floor((Date.now() - timestamp) / 1000);
        if (seconds < 4) return "Just now";
        if (seconds < 60) return `${seconds}s ago`;
        const minutes = Math.floor(seconds / 60);
        if (minutes < 60) return `${minutes}m ago`;
        const hours = Math.floor(minutes / 60);
        return `${hours}h ago`;
    }

    /**
     * 1-second dynamic status decay timer
     */
    startDecayTimer() {
        this.decayIntervalId = setInterval(() => {
            this.evaluateBusStatuses();
            this.updateStatsBar();
            this.updateSelectedBusPanel();
            this.updateDiagnosticHUD();
            this.updateSelectedBusProximity();
            
            // Update relative timestamps on cards
            document.querySelectorAll('.bus-item-card').forEach(card => {
                const busId = card.getAttribute('data-bus-id');
                const bus = this.busData[busId];
                if (bus) {
                    const timeEl = card.querySelector('.bus-card-time');
                    if (timeEl) timeEl.textContent = (bus.timestamp && bus.latitude !== null) ? this.formatRelativeTime(bus.timestamp) : "Parked";
                }
            });
        }, 1000);
    }

    /**
     * Setup UI interaction listeners (Search, Drawer, Controls, Bottom Nav)
     */
    setupEventListeners() {
        // 1. Search Input & Clear Button
        const filterInput = document.getElementById('bus-filter-input');
        const clearSearchBtn = document.getElementById('btn-clear-search');

        if (filterInput) {
            filterInput.addEventListener('input', (e) => {
                this.filterQuery = e.target.value;
                if (clearSearchBtn) {
                    if (this.filterQuery.length > 0) {
                        clearSearchBtn.classList.remove('hidden');
                    } else {
                        clearSearchBtn.classList.add('hidden');
                    }
                }
                this.renderBusList();
            });
        }

        if (clearSearchBtn) {
            clearSearchBtn.addEventListener('click', () => {
                if (filterInput) {
                    filterInput.value = '';
                    filterInput.focus();
                }
                this.filterQuery = '';
                clearSearchBtn.classList.add('hidden');
                this.renderBusList();
            });
        }

        const disableLocBtn = document.getElementById('btn-disable-location');
        if (disableLocBtn) {
            disableLocBtn.addEventListener('click', () => {
                if (this.locationWatchId !== null && navigator.geolocation) {
                    navigator.geolocation.clearWatch(this.locationWatchId);
                    this.locationWatchId = null;
                }
                this.studentLocation = null;
                this.hasLocationPermission = false;
                if (this.studentMarker && this.map) { this.map.removeLayer(this.studentMarker); this.studentMarker = null; }
                if (this.studentAccuracyCircle && this.map) { this.map.removeLayer(this.studentAccuracyCircle); this.studentAccuracyCircle = null; }
                const myLocBtn = document.getElementById('btn-my-location');
                if (myLocBtn) {
                    myLocBtn.classList.remove('active', 'locating');
                    const lbl = myLocBtn.querySelector('.btn-action-label');
                    if (lbl) lbl.textContent = 'Enable My Location';
                }
                disableLocBtn.classList.add('hidden');
                this.updateLocationStatusPill('inactive', 'Location Off (Optional)');
                this.updateSelectedBusProximity();
                this.renderBusList();
            });
        }

        // 2. Floating Map Action Buttons
        const myLocationBtn = document.getElementById('btn-my-location');
        if (myLocationBtn) {
            myLocationBtn.addEventListener('click', () => {
                this.requestStudentLocation(true);
            });
        }

        const followBusBtn = document.getElementById('btn-follow-bus');
        if (followBusBtn) {
            followBusBtn.addEventListener('click', () => {
                const next = !this.followBus;
                this.setFollowBus(next);
                if (next) {
                    this.selectBus(this.selectedBusId, true);
                }
            });
        }

        const busesSearchInput = document.getElementById('buses-tab-search');
        const busesClearBtn = document.getElementById('btn-clear-buses-search');
        if (busesSearchInput) {
            busesSearchInput.addEventListener('input', (e) => {
                this.busesSearchQuery = e.target.value;
                if (busesClearBtn) busesClearBtn.classList.toggle('hidden', this.busesSearchQuery.length === 0);
                this.renderBusList();
            });
        }
        if (busesClearBtn) {
            busesClearBtn.addEventListener('click', () => {
                if (busesSearchInput) busesSearchInput.value = '';
                this.busesSearchQuery = '';
                busesClearBtn.classList.add('hidden');
                this.renderBusList();
            });
        }

        const routesSearchInput = document.getElementById('routes-tab-search');
        const routesClearBtn = document.getElementById('btn-clear-routes-search');
        if (routesSearchInput) {
            routesSearchInput.addEventListener('input', (e) => {
                this.routesSearchQuery = e.target.value;
                if (routesClearBtn) routesClearBtn.classList.toggle('hidden', this.routesSearchQuery.length === 0);
                this.renderRoutesDirectory();
            });
        }
        if (routesClearBtn) {
            routesClearBtn.addEventListener('click', () => {
                if (routesSearchInput) routesSearchInput.value = '';
                this.routesSearchQuery = '';
                routesClearBtn.classList.add('hidden');
                this.renderRoutesDirectory();
            });
        }

        const campusFleetBtn = document.getElementById('btn-campus-fleet');
        if (campusFleetBtn) {
            campusFleetBtn.addEventListener('click', () => {
                this.focusCampus();
            });
        }

        // Custom Stack Zoom Buttons (Lower Right)
        const zoomInBtn = document.getElementById('btn-map-zoom-in');
        if (zoomInBtn) {
            zoomInBtn.addEventListener('click', () => {
                if (this.map) this.map.zoomIn();
            });
        }

        const zoomOutBtn = document.getElementById('btn-map-zoom-out');
        if (zoomOutBtn) {
            zoomOutBtn.addEventListener('click', () => {
                if (this.map) this.map.zoomOut();
            });
        }

        const fullMapBtn = document.getElementById('btn-full-map');
        if (fullMapBtn) {
            fullMapBtn.addEventListener('click', () => {
                this.toggleFullScreenMap(true);
            });
        }

        const exitFullMapBtn = document.getElementById('btn-exit-full-map');
        if (exitFullMapBtn) {
            exitFullMapBtn.addEventListener('click', () => {
                this.toggleFullScreenMap(false);
            });
        }

        const backFullMapBtn = document.getElementById('btn-back-full-map');
        if (backFullMapBtn) {
            backFullMapBtn.addEventListener('click', () => {
                this.toggleFullScreenMap(false);
            });
        }

        const recenterBtn = document.getElementById('btn-recenter-map');
        if (recenterBtn) {
            recenterBtn.addEventListener('click', () => this.recenterMap());
        }

        const recenterCompactBtn = document.getElementById('btn-recenter-map-compact');
        if (recenterCompactBtn) {
            recenterCompactBtn.addEventListener('click', () => this.recenterMap());
        }

        // 3. Toggle Route Stops Timeline Accordion
        const toggleStopsBtn = document.getElementById('btn-toggle-route-stops');
        const stopsTimeline = document.getElementById('panel-bus-stops-timeline');
        if (toggleStopsBtn && stopsTimeline) {
            toggleStopsBtn.addEventListener('click', () => {
                const isHidden = stopsTimeline.classList.contains('hidden');
                if (isHidden) {
                    stopsTimeline.classList.remove('hidden');
                    toggleStopsBtn.classList.add('expanded');
                    toggleStopsBtn.setAttribute('aria-expanded', 'true');
                } else {
                    stopsTimeline.classList.add('hidden');
                    toggleStopsBtn.classList.remove('expanded');
                    toggleStopsBtn.setAttribute('aria-expanded', 'false');
                }
            });
        }

        // 4. Close location feedback toast
        const closeToastBtn = document.getElementById('btn-close-location-toast');
        if (closeToastBtn) {
            closeToastBtn.addEventListener('click', () => this.hideLocationToast());
        }

        // Close full screen map on ESC key
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && this.isFullScreenMap) {
                this.toggleFullScreenMap(false);
            }
        });

        // 5. Tab switching (`MAP | BUSES | ROUTES | PROFILE`) is managed by js/student-pwa-portal.js
        // Keep Leaflet map sized correctly on resize / orientation change
        window.addEventListener('resize', () => {
            if (this.map) this.map.invalidateSize();
        });
    }

    /**
     * ========================================================================
     * STUDENT "MY LOCATION" GPS TRACKING (100% Client-Side & Private)
     * Note: Student coordinates are NEVER saved or transmitted to Firebase.
     * ========================================================================
     */
    requestStudentLocation(panToStudent = true) {
        if (!('geolocation' in navigator)) {
            this.locationPermissionDenied = true;
            if (panToStudent) {
                this.showLocationToast("Not Supported", "Your browser does not support Geolocation.", true);
                this.updateLocationStatusPill('inactive', 'GPS Unsupported');
            }
            this.updateSelectedBusProximity();
            return;
        }

        const myLocationBtn = document.getElementById('btn-my-location');

        // If location is already active and available, center map immediately
        if (this.studentLocation && this.hasLocationPermission) {
            if (panToStudent && this.map) {
                this.map.flyTo([this.studentLocation.latitude, this.studentLocation.longitude], 16, { duration: 1.2 });
                if (this.studentMarker) this.studentMarker.openPopup();
            }
            this.updateSelectedBusProximity();
            return;
        }

        // Set loading state
        const disableLocBtn = document.getElementById('btn-disable-location');
        if (disableLocBtn) disableLocBtn.classList.remove('hidden');
        this.isLocating = true;
        if (myLocationBtn && panToStudent) {
            myLocationBtn.classList.add('locating');
            const label = myLocationBtn.querySelector('.btn-action-label');
            if (label) label.textContent = 'Locating...';
        }
        if (panToStudent) {
            this.updateLocationStatusPill('locating', 'Locating...');
        }
        this.updateSelectedBusProximity();

        // Initial rapid one-shot fix
        navigator.geolocation.getCurrentPosition(
            (pos) => {
                this.handleStudentLocationSuccess(pos, panToStudent);
                this.startWatchingStudentLocation();
            },
            (err) => {
                this.handleStudentLocationError(err, panToStudent);
            },
            { enableHighAccuracy: true, timeout: 12000, maximumAge: 10000 }
        );
    }

    /**
     * Start continuous background position watcher for moving student
     */
    startWatchingStudentLocation() {
        if (this.locationWatchId !== null || !('geolocation' in navigator)) return;

        this.locationWatchId = navigator.geolocation.watchPosition(
            (pos) => {
                this.handleStudentLocationSuccess(pos, false);
            },
            (err) => {
                // Ignore transient watch errors if initial fix was already acquired
                if (!this.studentLocation) {
                    this.handleStudentLocationError(err, false);
                }
            },
            { enableHighAccuracy: true, timeout: 15000, maximumAge: 5000 }
        );
    }

    /**
     * Handle successful location position
     */
    handleStudentLocationSuccess(pos, panToStudent = false) {
        this.isLocating = false;
        this.hasLocationPermission = true;
        this.locationPermissionDenied = false;

        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        const accuracy = pos.coords.accuracy || 10;

        this.studentLocation = {
            latitude: lat,
            longitude: lng,
            accuracy: accuracy,
            timestamp: pos.timestamp || Date.now()
        };

        // Update / create student marker
        this.updateStudentLocationMarker(lat, lng, accuracy);

        // Update button UI
        const myLocationBtn = document.getElementById('btn-my-location');
        if (myLocationBtn) {
            myLocationBtn.classList.remove('locating');
            myLocationBtn.classList.add('active');
            const label = myLocationBtn.querySelector('.btn-action-label');
            if (label) label.textContent = 'My Location';
        }

        // Update status indicator pill
        this.updateLocationStatusPill('active', '● LOCATION ACTIVE');

        // Smooth pan to student location if requested
        if (panToStudent && this.map) {
            this.map.flyTo([lat, lng], 16, { duration: 1.2 });
        }

        // Recalculate proximity to selected bus and update directory list
        this.updateSelectedBusProximity();
        this.renderBusList();
    }

    /**
     * Handle geolocation error gracefully
     */
    handleStudentLocationError(err, showToast = true) {
        this.isLocating = false;
        if (err && err.code === 1) { // PERMISSION_DENIED
            this.locationPermissionDenied = true;
        } else if (err && (err.code === 2 || err.code === 3)) {
            // Signal unavailable or timeout when no fix acquired yet
            if (!this.studentLocation) {
                this.locationPermissionDenied = true;
            }
        }

        const myLocationBtn = document.getElementById('btn-my-location');
        if (myLocationBtn) {
            myLocationBtn.classList.remove('locating', 'active');
            const label = myLocationBtn.querySelector('.btn-action-label');
            if (label) label.textContent = 'My Location';
        }

        this.updateLocationStatusPill('inactive', 'Location Inactive');
        this.updateSelectedBusProximity();

        if (!showToast) return;

        if (err && err.code === 1) { // PERMISSION_DENIED
            this.showLocationToast(
                "Location Permission Denied",
                "Please enable location access in your browser settings to see your live position and distance to buses.",
                true
            );
        } else if (err && err.code === 2) { // POSITION_UNAVAILABLE
            this.showLocationToast(
                "Location Signal Unavailable",
                "Unable to obtain GPS fix. Please ensure location services are enabled on your device.",
                true
            );
        } else if (err && err.code === 3) { // TIMEOUT
            this.showLocationToast(
                "GPS Request Timed Out",
                "Location request timed out. Tap 'My Location' to retry.",
                false
            );
        }
    }

    /**
     * Render / update student's blue pulsing marker and accuracy halo on Leaflet map
     */
    updateStudentLocationMarker(lat, lng, accuracy) {
        if (!this.map) return;

        const latLng = [lat, lng];

        // Custom Blue Pulsing Location Pin HTML
        const studentIconHtml = `
            <div class="student-location-wrapper">
                <div class="student-radar-pulse"></div>
                <div class="student-location-dot">
                    <div class="student-location-core"></div>
                </div>
                <div class="student-location-label">📍 You Are Here</div>
            </div>
        `;

        const studentIcon = L.divIcon({
            className: 'student-location-marker',
            html: studentIconHtml,
            iconSize: [44, 44],
            iconAnchor: [22, 22],
            popupAnchor: [0, -22]
        });

        if (!this.studentMarker) {
            this.studentMarker = L.marker(latLng, {
                icon: studentIcon,
                zIndexOffset: 1000 // Always stay on top of bus pins
            }).addTo(this.map);

            this.studentMarker.bindPopup(`
                <div class="bus-popup-card">
                    <div class="popup-header">
                        <div class="popup-title">📍 Your Location</div>
                        <span class="status-chip live"><span class="pulse-beacon live"></span> ACTIVE</span>
                    </div>
                    <div class="popup-route">Private Student GPS Position</div>
                </div>
            `);
        } else {
            this.studentMarker.setLatLng(latLng);
            this.studentMarker.setIcon(studentIcon);
        }

        // Update / create subtle accuracy circle halo
        const circleRadius = Math.max(accuracy, 15);
        if (!this.studentAccuracyCircle) {
            this.studentAccuracyCircle = L.circle(latLng, {
                radius: circleRadius,
                color: '#2563EB',
                fillColor: '#3B82F6',
                fillOpacity: 0.12,
                weight: 1.5,
                dashArray: '3, 3'
            }).addTo(this.map);
        } else {
            this.studentAccuracyCircle.setLatLng(latLng);
            this.studentAccuracyCircle.setRadius(circleRadius);
        }
    }

    /**
     * Update Location Status Pill on the Map
     */
    updateLocationStatusPill(status, text) {
        const pill = document.getElementById('student-location-status-pill');
        const textEl = document.getElementById('location-status-text');
        if (!pill || !textEl) return;

        pill.className = `location-status-pill ${status}`;
        textEl.textContent = text;
    }

    /**
     * Calculate Distance between two Lat/Lng coordinates (Haversine formula) in meters
     */
    calculateDistance(lat1, lon1, lat2, lon2) {
        const R = 6371e3; // Earth radius in meters
        const φ1 = lat1 * Math.PI / 180;
        const φ2 = lat2 * Math.PI / 180;
        const Δφ = (lat2 - lat1) * Math.PI / 180;
        const Δλ = (lon2 - lon1) * Math.PI / 180;

        const a = Math.sin(Δφ / 2) * Math.sin(Δφ / 2) +
                  Math.cos(φ1) * Math.cos(φ2) *
                  Math.sin(Δλ / 2) * Math.sin(Δλ / 2);
        const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
        return R * c; // meters
    }

    /**
     * Format distance in meters according to requirements:
     * - Below 1 km: display in meters (e.g., "450 m")
     * - 1 km or above: display in kilometers with one decimal place (e.g., "2.4 km")
     */
    formatDistance(meters) {
        if (typeof meters !== 'number' || isNaN(meters) || meters < 0) return '--';
        if (meters < 1000) {
            return `${Math.round(meters)} m`;
        }
        return `${(meters / 1000).toFixed(1)} km`;
    }

    /**
     * Calculate and display live proximity to the selected bus
     */
    updateSelectedBusProximity() {
        const distanceItem = document.getElementById('panel-bus-distance-item');
        const distanceEl = document.getElementById('panel-bus-distance');
        if (!distanceItem || !distanceEl) return;

        const busId = this.selectedBusId || 'BUS_01';
        const bus = this.busData[busId];

        // 1. Check if geolocation is unsupported or permission denied
        if (!('geolocation' in navigator) || this.locationPermissionDenied) {
            distanceEl.textContent = 'Location Unavailable';
            distanceEl.classList.add('is-status-msg');
            return;
        }

        // 2. Check if student location is not yet available (GPS is optional)
        if (!this.studentLocation) {
            distanceEl.textContent = this.isLocating ? 'Locating...' : 'Enable GPS';
            distanceEl.classList.add('is-status-msg');
            return;
        }

        // 3. Check if selected bus has valid GPS coordinates
        const hasBusCoords = bus &&
            typeof bus.latitude === 'number' && !isNaN(bus.latitude) &&
            typeof bus.longitude === 'number' && !isNaN(bus.longitude) &&
            bus.latitude >= -90 && bus.latitude <= 90 &&
            bus.longitude >= -180 && bus.longitude <= 180 &&
            !(bus.latitude === 0 && bus.longitude === 0);

        if (!hasBusCoords) {
            distanceEl.textContent = 'Bus Location Unavailable';
            distanceEl.classList.add('is-status-msg');
            return;
        }

        // 4. Calculate actual straight-line distance via Haversine formula
        // Note: Whether bus is moving, stationary, or parked, display the actual distance.
        const distMeters = this.calculateDistance(
            this.studentLocation.latitude,
            this.studentLocation.longitude,
            bus.latitude,
            bus.longitude
        );

        distanceEl.textContent = this.formatDistance(distMeters);
        distanceEl.classList.remove('is-status-msg');

        const etaEl = document.getElementById('panel-bus-eta');
        if (etaEl) {
            const st = this.getCalculatedStatus(bus);
            if (st === 'live' && typeof bus.speed === 'number' && bus.speed >= 5) {
                const mins = Math.max(1, Math.round((distMeters / 1000 / bus.speed) * 60));
                etaEl.textContent = `~${mins} min`;
            } else {
                etaEl.textContent = '--';
            }
        }
    }

    /**
     * Show friendly location toast
     */
    showLocationToast(title, message, isError = false) {
        const toast = document.getElementById('location-feedback-toast');
        const titleEl = document.getElementById('toast-title');
        const msgEl = document.getElementById('toast-message');
        if (!toast) return;

        if (titleEl) titleEl.textContent = title;
        if (msgEl) msgEl.textContent = message;

        toast.classList.remove('hidden');

        // Auto hide after 7 seconds if not an error
        if (!isError) {
            setTimeout(() => {
                this.hideLocationToast();
            }, 7000);
        }
    }

    /**
     * Hide location toast
     */
    hideLocationToast() {
        const toast = document.getElementById('location-feedback-toast');
        if (toast) toast.classList.add('hidden');
    }

    /**
     * Update the Selected Bus Information Panel (Student-facing passenger information)
     */
    updateSelectedBusPanel() {
        const busId = this.selectedBusId || 'BUS_01';
        const bus = this.busData[busId] || window.APP_CONFIG.BUSES.find(b => b.id === busId);
        if (!bus) return;

        const nameEl = document.getElementById('panel-bus-name');
        const routeEl = document.getElementById('panel-bus-route');
        const statusEl = document.getElementById('panel-bus-status');
        const speedEl = document.getElementById('panel-bus-speed');
        const accuracyEl = document.getElementById('panel-bus-accuracy');
        const driverEl = document.getElementById('panel-bus-driver');
        const updatedEl = document.getElementById('panel-bus-updated');

        const calculatedStatus = this.getCalculatedStatus(bus);
        const routeName = this.getBusRoute(busId);
        const driverName = this.getBusDriver(busId);

        if (nameEl) {
            nameEl.textContent = bus.vehicleNumber
                ? `${bus.name || bus.busId} • ${bus.vehicleNumber}`
                : (bus.name || bus.busId);
        }
        if (routeEl) routeEl.textContent = routeName;
        if (statusEl) statusEl.innerHTML = this.createStatusChipHtml(calculatedStatus);

        if (speedEl) {
            speedEl.textContent = (bus.speed !== null && bus.speed !== undefined && !isNaN(bus.speed))
                ? `${Math.round(bus.speed)} km/h`
                : '0 km/h';
        }

        if (accuracyEl) {
            accuracyEl.textContent = calculatedStatus === 'live' ? 'High' : '--';
        }

        if (driverEl) {
            driverEl.textContent = driverName;
        }

        if (updatedEl) {
            updatedEl.textContent = (bus.timestamp && bus.latitude !== null) ? this.formatRelativeTime(bus.timestamp) : '--';
        }

        const compassLabel = document.getElementById('compass-label-text');
        const compassArrow = document.getElementById('compass-arrow-icon');
        if (compassLabel) {
            if (calculatedStatus !== 'offline' && typeof bus.heading === 'number' && !isNaN(bus.heading)) {
                const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
                const idx = Math.round((((bus.heading % 360) + 360) % 360) / 45) % 8;
                compassLabel.textContent = dirs[idx];
                if (compassArrow) compassArrow.style.transform = `rotate(${Math.round(bus.heading)}deg)`;
            } else {
                compassLabel.textContent = 'N';
                if (compassArrow) compassArrow.style.transform = 'rotate(0deg)';
            }
        }

        // Render route pickup points timeline if configured for the selected bus
        const stopsContainer = document.getElementById('panel-bus-stops-container');
        const stopsList = document.getElementById('panel-bus-stops-list');
        const stopsCountLabel = document.getElementById('panel-stops-count-label');
        const routeConfig = (window.APP_CONFIG && window.APP_CONFIG.ROUTES) 
            ? (window.APP_CONFIG.ROUTES[busId] || (routeName && window.APP_CONFIG.ROUTES[routeName])) 
            : null;

        if (stopsContainer && stopsList) {
            if (routeConfig && Array.isArray(routeConfig.stops) && routeConfig.stops.length > 0) {
                if (stopsCountLabel) {
                    stopsCountLabel.textContent = `ROUTE STOPS (${routeConfig.stops.length} PICKUP POINTS)`;
                }

                stopsList.innerHTML = routeConfig.stops.map((stop, idx) => {
                    const stopNumber = stop.order || (idx + 1);
                    const isFirst = idx === 0;
                    const isLast = idx === routeConfig.stops.length - 1;
                    let typeClass = 'intermediate';
                    if (isFirst) typeClass = 'start';
                    else if (isLast) typeClass = 'destination';
                    const favKey = `${busId}:${stop.name}`;
                    const favList = JSON.parse(localStorage.getItem('jce_pwa_fav_stops') || '[]');
                    const isFav = Array.isArray(favList) && favList.includes(favKey);

                    return `
                        <li class="stops-timeline-item ${typeClass}" style="justify-content:space-between;">
                            <div style="display:flex;align-items:center;gap:0.45rem;">
                                <span class="timeline-dot"></span>
                                <span class="timeline-order">${stopNumber}.</span>
                                <span class="timeline-name">${stop.name}</span>
                            </div>
                            <button type="button" class="btn-fav-stop" data-fav-key="${favKey}" style="background:none;border:none;font-size:1rem;cursor:pointer;color:${isFav ? '#D97706' : '#94A3B8'};">${isFav ? '★' : '☆'}</button>
                        </li>
                    `;
                }).join('');

                stopsList.querySelectorAll('.btn-fav-stop').forEach(btn => {
                    btn.addEventListener('click', () => {
                        const key = btn.getAttribute('data-fav-key');
                        let favList = [];
                        try { favList = JSON.parse(localStorage.getItem('jce_pwa_fav_stops') || '[]'); } catch {}
                        if (!Array.isArray(favList)) favList = [];
                        favList = favList.includes(key) ? favList.filter(k => k !== key) : [...favList, key];
                        localStorage.setItem('jce_pwa_fav_stops', JSON.stringify(favList));
                        this.updateSelectedBusPanel();
                        if (window.studentPortal && typeof window.studentPortal.renderFavouriteStops === 'function') {
                            window.studentPortal.renderFavouriteStops();
                        }
                    });
                });

                stopsContainer.classList.remove('hidden');
            } else {
                stopsContainer.classList.add('hidden');
                stopsList.innerHTML = '';
            }
        }

        this.updateRouteStopMarkers(busId);
        this.updateFullMapSheet();
        this.updateSelectedBusProximity();
    }

    /**
     * Update verified route stop markers on map for selected bus.
     * Uses existing verified coordinates wherever available.
     * Does NOT generate random or fake GPS coordinates.
     * If coordinates are missing/unconfigured, does NOT place an inaccurate marker.
     */
    updateRouteStopMarkers(busId) {
        if (!this.map) return;
        if (!this.routeStopsGroup) {
            this.routeStopsGroup = L.layerGroup().addTo(this.map);
        }
        this.routeStopsGroup.clearLayers();

        const routeName = this.getBusRoute(busId);
        const routeConfig = (window.APP_CONFIG && window.APP_CONFIG.ROUTES)
            ? (window.APP_CONFIG.ROUTES[busId] || (routeName && window.APP_CONFIG.ROUTES[routeName]))
            : null;

        if (!routeConfig || !Array.isArray(routeConfig.stops)) return;

        routeConfig.stops.forEach(stop => {
            // Only place markers for stops with verified coordinates
            if (typeof stop.latitude === 'number' && typeof stop.longitude === 'number' &&
                !isNaN(stop.latitude) && !isNaN(stop.longitude) &&
                stop.coordinatesStatus === 'verified') {
                
                // Do not duplicate the campus landmark marker
                const isCampusHub = Math.abs(stop.latitude - 15.796169) < 0.0001 && Math.abs(stop.longitude - 74.473989) < 0.0001;
                if (isCampusHub) return;

                const stopIcon = L.divIcon({
                    className: 'route-stop-marker',
                    html: `
                        <div class="stop-marker-pin" title="Stop ${stop.order}: ${stop.name}">
                            <span class="stop-marker-num">${stop.order}</span>
                        </div>
                    `,
                    iconSize: [26, 26],
                    iconAnchor: [13, 13],
                    popupAnchor: [0, -13]
                });

                const stopMarker = L.marker([stop.latitude, stop.longitude], { icon: stopIcon, zIndexOffset: 150 });
                stopMarker.bindPopup(`
                    <div class="bus-popup-card">
                        <div class="popup-header">
                            <div class="popup-title">🚏 ${stop.name}</div>
                            <span class="status-chip live">STOP #${stop.order}</span>
                        </div>
                        <div class="popup-route">${routeConfig.routeName}</div>
                        <div style="font-size:0.75rem;color:#059669;margin-top:0.35rem;font-weight:600;">
                            ✔ Verified Pickup Location
                        </div>
                    </div>
                `);
                this.routeStopsGroup.addLayer(stopMarker);
            }
        });
    }
}

// Global initialization on DOM ready
document.addEventListener('DOMContentLoaded', () => {
    window.studentApp = new StudentMapApp();
    window.studentApp.init();
});
