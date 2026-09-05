/**
 * ============================================================================
 * JCE COLLEGE BUS TRACKER - STUDENT LIVE MAP CONTROLLER (PHASE 1 FIXED)
 * ============================================================================
 */

class StudentMapApp {
    constructor() {
        this.map = null;
        this.markers = {}; // busId -> L.Marker
        this.busData = {};  // busId -> telemetry data
        this.filterQuery = "";
        this.decayIntervalId = null;
        this.selectedBusId = null;

        // Diagnostic connection states
        this.connectionState = "CONNECTING"; // CONNECTING, CONNECTED, DISCONNECTED
        this.listenerState = "INITIALIZING";  // INITIALIZING, LISTENING, ACTIVE, ERROR
        this.lastDbEventTimestamp = 0;
        this.lastErrorMessage = null;
        this.busesWithDataCount = 0;

        // Initialize state for all 10 buses
        window.APP_CONFIG.BUSES.forEach(bus => {
            this.busData[bus.id] = {
                busId: bus.id,
                name: bus.name,
                route: bus.route,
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
     * Initialize Leaflet map and Firebase real-time listeners
     */
    init() {
        this.initLeafletMap();
        this.renderBusList();
        this.setupEventListeners();
        this.connectFirebase();
        this.startDecayTimer();
    }

    /**
     * Create Leaflet Map with OpenStreetMap tiles
     */
    initLeafletMap() {
        const center = window.APP_CONFIG.DEFAULT_MAP_CENTER;
        const zoom = window.APP_CONFIG.DEFAULT_MAP_ZOOM;

        this.map = L.map('map', {
            center: center,
            zoom: zoom,
            zoomControl: false
        });

        // Add standard OpenStreetMap tiles (100% Free, no API key needed)
        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
            maxZoom: 19,
            attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors | JCE College'
        }).addTo(this.map);

        // Zoom control on top right
        L.control.zoom({ position: 'topright' }).addTo(this.map);

        // Campus marker
        const campusIcon = L.divIcon({
            className: 'campus-marker',
            html: `<div style="background:#1e3a8a;color:#fff;padding:4px 8px;border-radius:6px;font-size:11px;font-weight:700;box-shadow:0 2px 6px rgba(0,0,0,0.3);border:2px solid #fff;white-space:nowrap;">🏫 JCE Campus</div>`,
            iconSize: [80, 24],
            iconAnchor: [40, 12]
        });
        L.marker(center, { icon: campusIcon }).addTo(this.map).bindPopup("<b>JCE College Campus</b><br>Main Transit Hub");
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

        // 2. Real-time /buses listener
        const busesRef = db.ref('buses');
        this.listenerState = "LISTENING";
        this.updateDiagnosticHUD();
        console.log("📡 [STUDENT RTDB DEBUG] Buses listener connected");

        busesRef.on('value', (snapshot) => {
            this.lastDbEventTimestamp = Date.now();
            this.listenerState = "ACTIVE";
            const data = snapshot.val();
            let countWithData = 0;

            console.group("📡 [STUDENT RTDB DEBUG] /buses DATA RECEIVED");
            if (data && data.BUS_01) {
                console.log("[STUDENT RTDB DEBUG] BUS_01 received:", data.BUS_01);
            } else {
                console.log("[STUDENT RTDB DEBUG] BUS_01 received: null / not present in /buses");
            }
            console.groupEnd();

            if (data) {
                Object.keys(data).forEach(busId => {
                    const update = data[busId];
                    if (this.busData[busId] && update) {
                        // Validate coordinates safely
                        const isValidLat = typeof update.latitude === 'number' && !isNaN(update.latitude) && update.latitude >= -90 && update.latitude <= 90;
                        const isValidLng = typeof update.longitude === 'number' && !isNaN(update.longitude) && update.longitude >= -180 && update.longitude <= 180;

                        this.busData[busId] = {
                            ...this.busData[busId],
                            ...update,
                            latitude: isValidLat ? update.latitude : null,
                            longitude: isValidLng ? update.longitude : null,
                            timestamp: typeof update.timestamp === 'number' ? update.timestamp : null
                        };

                        if (isValidLat && isValidLng) {
                            countWithData++;
                            this.updateBusMarker(busId);
                        }
                    }
                });
            }

            this.busesWithDataCount = countWithData;
            this.evaluateBusStatuses();
            this.renderBusList();
            this.updateStatsBar();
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
        const iconHtml = this.createMarkerHtml(busId, status);

        const customIcon = L.divIcon({
            className: 'custom-bus-marker',
            html: iconHtml,
            iconSize: [44, 44],
            iconAnchor: [22, 22],
            popupAnchor: [0, -22]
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
            console.log(`[STUDENT] ${busId} marker updated to [${bus.latitude}, ${bus.longitude}]`);
        }
    }

    /**
     * Generate HTML for Custom Bus Pin Icon
     */
    createMarkerHtml(busId, status) {
        const busNum = busId.replace('BUS_', '');
        const isLive = status === 'live';
        const pulseHtml = isLive ? `<div class="bus-pin-pulse"></div>` : '';

        return `
            <div class="bus-pin-wrapper ${status}">
                ${pulseHtml}
                <div class="bus-pin-icon">
                    <span class="bus-icon-img">🚌</span>
                    <span>${busNum}</span>
                </div>
            </div>
        `;
    }

    /**
     * Generate HTML for Marker Popup
     */
    createPopupHtml(bus) {
        const status = this.getCalculatedStatus(bus);
        const statusBadge = this.createStatusChipHtml(status);
        const speedText = (bus.speed !== null && bus.speed !== undefined && !isNaN(bus.speed)) 
            ? `${Math.round(bus.speed)} km/h` 
            : 'N/A';
        const accuracyText = (bus.accuracy !== null && bus.accuracy !== undefined)
            ? `±${Math.round(bus.accuracy)} m`
            : 'N/A';
        const headingText = (bus.heading !== null && bus.heading !== undefined)
            ? `${Math.round(bus.heading)}°`
            : 'N/A';
        const lastUpdated = this.formatRelativeTime(bus.timestamp);

        return `
            <div class="bus-popup-card">
                <div class="popup-header">
                    <div class="popup-title">🚌 ${bus.name || bus.busId}</div>
                    ${statusBadge}
                </div>
                <div class="popup-route">${bus.route || 'Campus Route'}</div>
                <div class="popup-grid">
                    <div class="popup-metric-item">
                        <span>Speed</span>
                        <strong>${speedText}</strong>
                    </div>
                    <div class="popup-metric-item">
                        <span>Accuracy</span>
                        <strong>${accuracyText}</strong>
                    </div>
                    <div class="popup-metric-item">
                        <span>Heading</span>
                        <strong>${headingText}</strong>
                    </div>
                    <div class="popup-metric-item">
                        <span>Coordinates</span>
                        <strong>${bus.latitude ? bus.latitude.toFixed(4) : '--'}, ${bus.longitude ? bus.longitude.toFixed(4) : '--'}</strong>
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
            return `<span class="status-chip live"><span class="pulse-dot"></span> LIVE</span>`;
        } else if (status === 'stale') {
            return `<span class="status-chip stale">🟠 STALE</span>`;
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
                marker.setIcon(L.divIcon({
                    className: 'custom-bus-marker',
                    html: this.createMarkerHtml(busId, currentStatus),
                    iconSize: [44, 44],
                    iconAnchor: [22, 22],
                    popupAnchor: [0, -22]
                }));
                marker.setPopupContent(this.createPopupHtml(bus));
            }
        });

        // Diagnostic log for BUS_01
        if (this.busData['BUS_01']) {
            const b01 = this.busData['BUS_01'];
            const status01 = this.getCalculatedStatus(b01);
            if (b01.latitude !== null) {
                console.log(`📡 [STUDENT RTDB DEBUG] BUS_01 ONLINE/OFFLINE: ${status01.toUpperCase()} | Lat: ${b01.latitude}, Lng: ${b01.longitude}, Speed: ${b01.speed}km/h, Age: ${b01.timestamp ? Math.round((Date.now() - b01.timestamp) / 1000) + 's' : 'N/A'}`);
            }
        }
    }

    /**
     * Render the 10-Bus List in the Sidebar
     */
    renderBusList() {
        const container = document.getElementById('bus-list-container');
        if (!container) return;

        const filterLower = this.filterQuery.toLowerCase();
        const busList = window.APP_CONFIG.BUSES.filter(b => {
            return b.id.toLowerCase().includes(filterLower) ||
                   b.name.toLowerCase().includes(filterLower) ||
                   b.route.toLowerCase().includes(filterLower);
        });

        if (busList.length === 0) {
            container.innerHTML = `<div style="text-align:center;padding:2rem;color:var(--text-muted);font-size:0.9rem;">No buses match your filter.</div>`;
            return;
        }

        container.innerHTML = busList.map(item => {
            const bus = this.busData[item.id] || item;
            const status = this.getCalculatedStatus(bus);
            const statusBadge = this.createStatusChipHtml(status);
            const speedText = (bus.speed !== null && bus.speed !== undefined && !isNaN(bus.speed)) 
                ? `${Math.round(bus.speed)} km/h` 
                : '0 km/h';
            const timeText = (bus.timestamp && bus.latitude !== null) ? this.formatRelativeTime(bus.timestamp) : "Waiting for GPS";
            const isSelected = this.selectedBusId === item.id ? 'active-selected' : '';

            return `
                <div class="bus-item-card ${isSelected}" data-bus-id="${item.id}">
                    <div class="bus-card-top">
                        <div class="bus-id-tag">
                            <span>🚌</span>
                            <span>${item.name}</span>
                        </div>
                        ${statusBadge}
                    </div>
                    <div class="bus-route-name">${item.route}</div>
                    <div class="bus-card-meta">
                        <span class="bus-card-speed">⚡ ${speedText}</span>
                        <span class="bus-card-time">${timeText}</span>
                    </div>
                </div>
            `;
        }).join('');

        // Attach click listeners to cards
        container.querySelectorAll('.bus-item-card').forEach(card => {
            card.addEventListener('click', () => {
                const busId = card.getAttribute('data-bus-id');
                this.selectBus(busId, true);
            });
        });
    }

    /**
     * Update Fleet Statistics Bar (Total, Live, Stale, Offline)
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

        if (totalEl) totalEl.textContent = window.APP_CONFIG.BUS_COUNT;
        if (liveEl) liveEl.textContent = liveCount;
        if (staleEl) staleEl.textContent = staleCount;
        if (offlineEl) offlineEl.textContent = offlineCount;
    }

    /**
     * Update Diagnostic HUD on Student Page
     */
    updateDiagnosticHUD() {
        const dbStatusEl = document.getElementById('student-diag-db');
        const listenerStatusEl = document.getElementById('student-diag-listener');
        const busesCountEl = document.getElementById('student-diag-buses');
        const lastEventEl = document.getElementById('student-diag-last-event');

        if (dbStatusEl) {
            if (this.connectionState === "CONNECTED") {
                dbStatusEl.textContent = "🟢 CONNECTED";
                dbStatusEl.style.color = "#10b981";
            } else if (this.connectionState === "CONNECTING") {
                dbStatusEl.textContent = "🟡 CONNECTING";
                dbStatusEl.style.color = "#f59e0b";
            } else {
                dbStatusEl.textContent = "🔴 DISCONNECTED";
                dbStatusEl.style.color = "#ef4444";
            }
        }

        if (listenerStatusEl) {
            if (this.listenerState === "ACTIVE") {
                listenerStatusEl.textContent = `🟢 ACTIVE (${this.busesWithDataCount} on map)`;
                listenerStatusEl.style.color = "#10b981";
            } else if (this.listenerState === "LISTENING") {
                listenerStatusEl.textContent = "🟢 LISTENING";
                listenerStatusEl.style.color = "#10b981";
            } else if (this.listenerState === "ERROR") {
                listenerStatusEl.textContent = "🔴 ERROR";
                listenerStatusEl.style.color = "#ef4444";
            } else {
                listenerStatusEl.textContent = "🟡 INITIALIZING";
                listenerStatusEl.style.color = "#f59e0b";
            }
        }

        if (busesCountEl) {
            busesCountEl.textContent = `${this.busesWithDataCount} / 10`;
        }

        if (lastEventEl) {
            if (this.lastErrorMessage) {
                lastEventEl.textContent = this.lastErrorMessage;
                lastEventEl.style.color = "#ef4444";
            } else {
                lastEventEl.textContent = this.lastDbEventTimestamp > 0 ? this.formatRelativeTime(this.lastDbEventTimestamp) : "Waiting for updates...";
                lastEventEl.style.color = "inherit";
            }
        }
    }

    /**
     * Select and zoom in on a specific bus
     */
    selectBus(busId, panMap = true) {
        this.selectedBusId = busId;
        this.renderBusList();

        const bus = this.busData[busId];
        if (bus && typeof bus.latitude === 'number' && typeof bus.longitude === 'number') {
            if (panMap && this.map) {
                this.map.flyTo([bus.latitude, bus.longitude], 16, { duration: 1.2 });
                if (this.markers[busId]) {
                    this.markers[busId].openPopup();
                }
            }
        }

        // Close mobile drawer if open
        const sidebar = document.getElementById('bus-sidebar');
        if (sidebar && window.innerWidth <= 768) {
            sidebar.classList.remove('mobile-open');
        }
    }

    /**
     * Recenter map to fit all active buses or default center
     */
    recenterMap() {
        const activeLatLngs = [];
        Object.keys(this.busData).forEach(busId => {
            const bus = this.busData[busId];
            if (bus && typeof bus.latitude === 'number' && typeof bus.longitude === 'number' && this.getCalculatedStatus(bus) !== 'offline') {
                activeLatLngs.push([bus.latitude, bus.longitude]);
            }
        });

        if (activeLatLngs.length > 0) {
            const bounds = L.latLngBounds(activeLatLngs);
            this.map.fitBounds(bounds, { padding: [50, 50], maxZoom: 15 });
        } else {
            this.map.setView(window.APP_CONFIG.DEFAULT_MAP_CENTER, window.APP_CONFIG.DEFAULT_MAP_ZOOM);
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
            this.updateDiagnosticHUD();
            // Update relative timestamps on cards
            document.querySelectorAll('.bus-item-card').forEach(card => {
                const busId = card.getAttribute('data-bus-id');
                const bus = this.busData[busId];
                if (bus) {
                    const timeEl = card.querySelector('.bus-card-time');
                    if (timeEl) timeEl.textContent = (bus.timestamp && bus.latitude !== null) ? this.formatRelativeTime(bus.timestamp) : "Waiting for GPS";
                }
            });
        }, 1000);
    }

    /**
     * Setup UI interaction listeners
     */
    setupEventListeners() {
        const filterInput = document.getElementById('bus-filter-input');
        if (filterInput) {
            filterInput.addEventListener('input', (e) => {
                this.filterQuery = e.target.value;
                this.renderBusList();
            });
        }

        const recenterBtn = document.getElementById('btn-recenter-map');
        if (recenterBtn) {
            recenterBtn.addEventListener('click', () => this.recenterMap());
        }

        const mobileToggleBtn = document.getElementById('mobile-sidebar-toggle');
        const sidebar = document.getElementById('bus-sidebar');
        if (mobileToggleBtn && sidebar) {
            mobileToggleBtn.addEventListener('click', () => {
                sidebar.classList.toggle('mobile-open');
                mobileToggleBtn.textContent = sidebar.classList.contains('mobile-open') ? '🗺️ View Map' : '📋 Bus List';
            });
        }
    }
}

// Global initialization on DOM ready
document.addEventListener('DOMContentLoaded', () => {
    window.studentApp = new StudentMapApp();
    window.studentApp.init();
});
