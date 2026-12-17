/* JCE Fleet Admin PWA Controller */
(function () {
  const DEFAULT_BUSES = (window.APP_CONFIG && window.APP_CONFIG.BUSES) || [];
  const DEFAULT_ROUTES = (window.APP_CONFIG && window.APP_CONFIG.ROUTES) || {};
  const LIVE_MS = (window.APP_CONFIG && window.APP_CONFIG.STATUS_LIVE_THRESHOLD_MS) || 30000;
  const STALE_MS = (window.APP_CONFIG && window.APP_CONFIG.STATUS_STALE_THRESHOLD_MS) || 120000;

  let auth, db;
  let currentAdminUid = null;
  let currentAdminEmail = '';
  let busesMap = {};
  let routesMap = { ...DEFAULT_ROUTES };
  let driversList = [];
  let studentsList = [];
  let feedbackList = [];
  let systemConfig = {};
  let activeUserKind = 'students';
  let activeMapFilter = 'all';
  let editingBusId = null;
  let leafletMap = null;
  let busMarkers = {};

  function el(id) {
    return document.getElementById(id);
  }

  function esc(val) {
    return String(val == null ? '' : val)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function showToast(msg) {
    const box = el('admin-toast');
    if (!box) return;
    box.textContent = msg;
    box.classList.remove('hidden');
    setTimeout(() => box.classList.add('hidden'), 4000);
  }

  function getBusStatus(b) {
    if (!b || b.status === 'offline' || b.active === false || !b.timestamp) return 'offline';
    const age = Date.now() - b.timestamp;
    if (age <= LIVE_MS) return 'live';
    if (age <= STALE_MS) return 'stale';
    return 'offline';
  }

  function downloadCsv(filename, headers, rows) {
    const escapeCell = (c) => {
      const s = String(c == null ? '' : c);
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const csv = [headers.map(escapeCell).join(','), ...rows.map((r) => r.map(escapeCell).join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  function initFirebase() {
    if (typeof firebase === 'undefined') return;
    if (!firebase.apps.length && window.FIREBASE_CONFIG) {
      firebase.initializeApp(window.FIREBASE_CONFIG);
    }
    auth = firebase.auth();
    db = firebase.database();

    DEFAULT_BUSES.forEach((b) => {
      busesMap[b.id] = { busId: b.id, name: b.name, route: b.route, driverName: b.driverName, vehicleNumber: b.vehicleNumber, status: 'offline', active: true };
    });

    auth.onAuthStateChanged(async (user) => {
      if (!user) {
        currentAdminUid = null;
        el('admin-auth-section').classList.remove('hidden');
        el('admin-dashboard').classList.add('hidden');
        el('btn-admin-signout').classList.add('hidden');
        return;
      }
      const snap = await db.ref(`admins/${user.uid}`).once('value').catch(() => null);
      const val = snap && snap.exists() ? snap.val() : null;
      if (!val || val.active !== true) {
        const err = el('admin-auth-error');
        err.textContent = `Account ${user.email || user.uid} is not an active Admin under /admins/${user.uid}.`;
        err.classList.remove('hidden');
        await auth.signOut();
        return;
      }
      currentAdminUid = user.uid;
      currentAdminEmail = user.email || val.email || '';
      el('admin-auth-error').classList.add('hidden');
      el('admin-auth-section').classList.add('hidden');
      el('admin-dashboard').classList.remove('hidden');
      el('btn-admin-signout').classList.remove('hidden');
      attachRealtimeListeners();
    });
  }

  function attachRealtimeListeners() {
    db.ref('.info/connected').on('value', (s) => {
      const pill = el('admin-conn-pill');
      const ok = s.val() === true;
      pill.textContent = ok ? 'ONLINE • LIVE SYNC' : 'OFFLINE';
      pill.classList.toggle('offline', !ok);
    });

    db.ref('buses').on('value', (s) => {
      const val = s.val() || {};
      Object.keys(val).forEach((id) => {
        busesMap[id] = { ...(busesMap[id] || {}), ...val[id], busId: id };
      });
      renderOverview();
      renderFleetTab();
      renderMapMarkers();
    });

    db.ref('routes').on('value', (s) => {
      routesMap = { ...DEFAULT_ROUTES, ...(s.val() || {}) };
      populateRouteSelect();
      renderRouteStops();
    });

    db.ref('drivers').on('value', (s) => {
      const val = s.val() || {};
      driversList = Object.keys(val).map((uid) => ({ uid, ...val[uid], approvalStatus: val[uid].approvalStatus || 'approved', active: val[uid].active !== false }));
      renderOverview();
      renderUsersTab();
      renderFleetTab();
    });

    db.ref('students').on('value', (s) => {
      const val = s.val() || {};
      studentsList = Object.keys(val).map((uid) => ({ uid, ...val[uid], approvalStatus: val[uid].approvalStatus || 'approved', active: val[uid].active !== false }));
      renderOverview();
      renderUsersTab();
    });

    db.ref('feedback').on('value', (s) => {
      const val = s.val() || {};
      feedbackList = Object.keys(val).map((id) => ({ id, ...val[id] })).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
      renderOverview();
      renderIssues();
    });

    db.ref('system').on('value', (s) => {
      systemConfig = s.val() || {};
      el('cfg-feedback-url').value = systemConfig.feedbackFormUrl || '';
      el('cfg-contact-phone').value = systemConfig.adminContactPhone || '';
      el('cfg-contact-email').value = systemConfig.adminContactEmail || '';
      el('cfg-announcement').value = systemConfig.announcement || '';
      el('cfg-maintenance').checked = Boolean(systemConfig.maintenanceMode);
    });
  }

  function renderOverview() {
    const buses = Object.values(busesMap);
    const liveCount = buses.filter((b) => getBusStatus(b) === 'live').length;
    const staleCount = buses.filter((b) => getBusStatus(b) === 'stale').length;
    const pendingStudents = studentsList.filter((s) => s.approvalStatus === 'pending').length;
    const pendingDrivers = driversList.filter((d) => d.approvalStatus === 'pending').length;
    const totalPending = pendingStudents + pendingDrivers;
    const openIssues = feedbackList.filter((f) => f.status === 'open').length;

    el('ov-total').textContent = buses.length;
    el('ov-live').textContent = liveCount;
    el('ov-stale').textContent = staleCount;
    el('ov-students').textContent = studentsList.length;
    el('ov-drivers').textContent = driversList.length;
    el('ov-issues').textContent = openIssues;

    const pBadge = el('badge-pending-users');
    pBadge.textContent = totalPending;
    pBadge.classList.toggle('hidden', totalPending === 0);

    const iBadge = el('badge-open-issues');
    iBadge.textContent = openIssues;
    iBadge.classList.toggle('hidden', openIssues === 0);

    const callout = el('pending-callout');
    callout.classList.toggle('hidden', totalPending === 0);
    if (totalPending > 0) {
      el('pending-callout-title').textContent = `${totalPending} Pending Approval Request(s)`;
      el('pending-callout-sub').textContent = `${pendingStudents} student(s), ${pendingDrivers} driver(s) waiting for review.`;
    }

    el('overview-fleet-list').innerHTML = buses
      .sort((a, b) => a.busId.localeCompare(b.busId, undefined, { numeric: true }))
      .map((b) => {
        const st = getBusStatus(b);
        const cls = st === 'live' ? 'live' : st === 'stale' ? 'stale' : '';
        return `<div class="item-card"><div class="item-top"><div><strong>${esc(b.name || b.busId)} (${esc(b.busId)})</strong><div class="muted">${esc(b.route || '--')} &bull; Driver: ${esc(b.driverName || '--')} &bull; ${esc(b.vehicleNumber || '--')}</div></div><span class="badge-chip ${cls}">${st.toUpperCase()}</span></div></div>`;
      })
      .join('');
  }

  function ensureLeafletMap() {
    if (leafletMap) {
      setTimeout(() => leafletMap.invalidateSize(), 150);
      return;
    }
    const center = (window.APP_CONFIG && window.APP_CONFIG.DEFAULT_MAP_CENTER) || [15.796169, 74.473989];
    leafletMap = L.map('admin-map').setView(center, 13);
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19 }).addTo(leafletMap);
    L.circleMarker(center, { radius: 8, color: '#F5A900', fillColor: '#0B152D', fillOpacity: 1 }).addTo(leafletMap).bindPopup('JCE Campus');
    renderMapMarkers();
  }

  function renderMapMarkers() {
    if (!leafletMap) return;
    Object.values(busesMap).forEach((b) => {
      const st = getBusStatus(b);
      const visible = (activeMapFilter === 'all' || st === activeMapFilter) && typeof b.latitude === 'number' && typeof b.longitude === 'number';
      if (!visible) {
        if (busMarkers[b.busId]) {
          leafletMap.removeLayer(busMarkers[b.busId]);
          delete busMarkers[b.busId];
        }
        return;
      }
      const borderColor = st === 'live' ? '#10B981' : st === 'stale' ? '#F59E0B' : '#64748B';
      const rot = typeof b.heading === 'number' ? b.heading : 0;
      const icon = L.divIcon({
        className: 'admin-bus-pin',
        html: `<div style="transform:rotate(${rot}deg);background:#F5A900;border:3px solid ${borderColor};border-radius:6px;padding:2px 6px;font-size:10px;font-weight:800;color:#0B152D;white-space:nowrap;">${esc(b.busId.replace('_', ' '))}</div>`,
      });
      if (!busMarkers[b.busId]) {
        busMarkers[b.busId] = L.marker([b.latitude, b.longitude], { icon }).addTo(leafletMap);
      } else {
        busMarkers[b.busId].setLatLng([b.latitude, b.longitude]).setIcon(icon);
      }
      busMarkers[b.busId].bindPopup(`<strong>${esc(b.name || b.busId)}</strong><br>${esc(b.route)}<br>Speed: ${Math.round(b.speed || 0)} km/h`);
    });
  }

  function renderFleetTab() {
    const buses = Object.values(busesMap).sort((a, b) => a.busId.localeCompare(b.busId, undefined, { numeric: true }));
    el('fleet-buses-list').innerHTML = buses
      .map((b) => {
        const matched = driversList.find((d) => d.busId === b.busId);
        return `<div class="item-card"><div class="item-top"><div><strong>${esc(b.name || b.busId)} (${esc(b.busId)})</strong><div class="muted">Plate: ${esc(b.vehicleNumber || 'Fixed')} &bull; Route: ${esc(b.route || '--')} &bull; Driver: ${esc(matched ? matched.name : b.driverName || '--')}</div></div><button type="button" class="btn-sm" onclick="window.__adminOpenAssign('${esc(b.busId)}')">Assign Driver &amp; Route</button></div></div>`;
      })
      .join('');
    populateRouteSelect();
  }

  function populateRouteSelect() {
    const sel = el('route-bus-select');
    if (!sel) return;
    const prev = sel.value;
    const keys = Object.keys(routesMap).sort();
    sel.innerHTML = keys.map((k) => `<option value="${esc(k)}">${esc(k)} - ${esc(routesMap[k].routeName)}</option>`).join('');
    if (prev && routesMap[prev]) sel.value = prev;
    renderRouteStops();
  }

  function renderRouteStops() {
    const busId = el('route-bus-select').value || 'BUS_01';
    const route = routesMap[busId];
    const container = el('route-stops-list');
    if (!route || !Array.isArray(route.stops)) {
      container.innerHTML = '<p class="muted">No stops configured.</p>';
      return;
    }
    container.innerHTML = route.stops
      .map(
        (s, idx) => `<div class="item-card"><div class="item-top"><div><strong>${idx + 1}. ${esc(s.name)}</strong><div class="muted">${s.latitude != null ? `${s.latitude}, ${s.longitude}` : 'Coordinates optional'}</div></div><div class="btn-group-wrap"><button type="button" class="btn-sm" onclick="window.__adminMoveStop('${esc(busId)}',${idx},-1)">▲</button><button type="button" class="btn-sm" onclick="window.__adminMoveStop('${esc(busId)}',${idx},1)">▼</button><button type="button" class="btn-danger" onclick="window.__adminDelStop('${esc(busId)}',${idx})">Remove</button></div></div></div>`
      )
      .join('');
  }

  window.__adminMoveStop = async (busId, idx, dir) => {
    const route = routesMap[busId];
    if (!route || !route.stops) return;
    const target = idx + dir;
    if (target < 0 || target >= route.stops.length) return;
    const next = [...route.stops];
    const [m] = next.splice(idx, 1);
    next.splice(target, 0, m);
    const normalized = next.map((s, i) => ({ ...s, order: i + 1 }));
    await db.ref(`routes/${busId}/stops`).set(normalized);
    showToast(`Reordered stops on ${busId}.`);
  };

  window.__adminDelStop = async (busId, idx) => {
    const route = routesMap[busId];
    if (!route || !route.stops) return;
    const normalized = route.stops.filter((_, i) => i !== idx).map((s, i) => ({ ...s, order: i + 1 }));
    await db.ref(`routes/${busId}/stops`).set(normalized);
    showToast(`Removed stop from ${busId}.`);
  };

  window.__adminOpenAssign = (busId) => {
    editingBusId = busId;
    const bus = busesMap[busId] || { busId, name: busId, vehicleNumber: 'Fixed' };
    el('modal-bus-heading').textContent = `Assign ${bus.name || busId} (${busId})`;
    el('modal-bus-fixed').textContent = `Fixed Vehicle Plate: ${bus.vehicleNumber || 'Fixed'}`;
    el('modal-route-select').innerHTML = Object.values(routesMap)
      .map((r) => `<option value="${esc(r.routeName)}">${esc(r.routeName)} (${esc(r.busId)})</option>`)
      .join('');
    if (bus.route) el('modal-route-select').value = bus.route;
    const activeDrivers = driversList.filter((d) => d.approvalStatus !== 'rejected');
    el('modal-driver-select').innerHTML =
      `<option value="">-- Keep Current Driver --</option>` +
      activeDrivers.map((d) => `<option value="${esc(d.uid)}">${esc(d.name)} (${esc(d.email)})</option>`).join('');
    const matched = activeDrivers.find((d) => d.busId === busId);
    if (matched) el('modal-driver-select').value = matched.uid;
    el('bus-assign-modal').classList.remove('hidden');
  };

  function renderUsersTab() {
    const q = (el('user-search-input').value || '').trim().toLowerCase();
    const stFilter = el('user-status-filter').value || 'all';
    const list = activeUserKind === 'students' ? studentsList : driversList;
    const filtered = list.filter((u) => {
      if (stFilter === 'pending' && u.approvalStatus !== 'pending') return false;
      if (stFilter === 'rejected' && u.approvalStatus !== 'rejected') return false;
      if (stFilter === 'suspended' && (u.approvalStatus === 'pending' || u.approvalStatus === 'rejected' || u.active)) return false;
      if (stFilter === 'approved' && (u.approvalStatus === 'pending' || u.approvalStatus === 'rejected' || !u.active)) return false;
      if (!q) return true;
      return `${u.name || ''} ${u.email || ''} ${u.usn || ''} ${u.phone || ''} ${u.busId || ''} ${u.preferredBusId || ''} ${u.branch || ''}`.toLowerCase().includes(q);
    });

    el('users-list-container').innerHTML = filtered.length === 0
      ? '<div class="card"><p class="muted">No matching accounts found.</p></div>'
      : filtered.map((u) => {
          const badge = u.approvalStatus === 'pending' ? 'stale' : u.approvalStatus === 'rejected' || !u.active ? 'danger' : 'live';
          const statusLabel = u.approvalStatus === 'pending' ? 'PENDING' : u.approvalStatus === 'rejected' ? 'REJECTED' : u.active ? 'ACTIVE' : 'SUSPENDED';
          const meta = activeUserKind === 'students'
            ? `USN: ${u.usn || '--'} • Dept: ${u.department || u.branch || '--'} • Bus: ${u.preferredBusId || '--'}`
            : `Bus: ${u.busId || '--'} • Phone: ${u.phone || '--'}`;
          return `<div class="item-card"><div class="item-top"><div><strong>${esc(u.name)}</strong><div class="muted">${esc(u.email)}</div><div class="muted">${esc(meta)}</div></div><span class="badge-chip ${badge}">${statusLabel}</span></div><div class="btn-group-wrap">${
            u.approvalStatus === 'pending' || u.approvalStatus === 'rejected'
              ? `<button type="button" class="btn-approve" onclick="window.__adminUserAction('${activeUserKind}','${esc(u.uid)}','approve')">Approve</button><button type="button" class="btn-danger" onclick="window.__adminUserAction('${activeUserKind}','${esc(u.uid)}','reject')">Reject</button>`
              : `<button type="button" class="btn-sm" onclick="window.__adminUserAction('${activeUserKind}','${esc(u.uid)}','${u.active ? 'suspend' : 'activate'}')">${u.active ? 'Suspend' : 'Activate'}</button>`
          }</div></div>`;
        }).join('');
  }

  window.__adminUserAction = async (kind, uid, act) => {
    const now = Date.now();
    const path = `${kind}/${uid}`;
    if (act === 'approve') {
      await db.ref(path).update({ approvalStatus: 'approved', active: true, approvedBy: currentAdminUid, approvedAt: now, updatedAt: now });
      showToast('Account approved.');
    } else if (act === 'reject') {
      const reason = window.prompt('Rejection reason:', 'Not verified by JCE Transport Office.');
      if (reason === null) return;
      await db.ref(path).update({ approvalStatus: 'rejected', active: false, rejectedAt: now, rejectionReason: reason, updatedAt: now });
      showToast('Account rejected.');
    } else if (act === 'suspend') {
      await db.ref(path).update({ active: false, updatedAt: now });
      showToast('Account suspended.');
    } else if (act === 'activate') {
      await db.ref(path).update({ active: true, approvalStatus: 'approved', updatedAt: now });
      showToast('Account reactivated.');
    }
  };

  function renderIssues() {
    el('issues-list-container').innerHTML = feedbackList.length === 0
      ? '<p class="muted">No student issues reported.</p>'
      : feedbackList.map((f) => `<div class="item-card"><div class="item-top"><div><strong>[${esc(f.category || 'other')}] ${esc(f.name)}</strong><div class="muted">${esc(f.usn || '')} &bull; ${esc(f.busId || '')}</div></div><span class="badge-chip ${f.status === 'open' ? 'stale' : 'live'}">${esc((f.status || 'open').toUpperCase())}</span></div><p style="margin:0;font-size:0.9rem;">${esc(f.message)}</p>${f.status === 'open' ? `<button type="button" class="btn-approve" onclick="window.__adminResolveIssue('${esc(f.id)}')">Mark Resolved</button>` : ''}</div>`).join('');
  }

  window.__adminResolveIssue = async (id) => {
    await db.ref(`feedback/${id}`).update({ status: 'resolved', resolvedBy: currentAdminUid, resolvedAt: Date.now() });
    showToast('Issue marked resolved.');
  };

  document.addEventListener('DOMContentLoaded', () => {
    initFirebase();
    el('btn-admin-signin').addEventListener('click', async () => {
      try {
        await auth.signInWithEmailAndPassword(el('admin-email').value.trim(), el('admin-password').value);
      } catch (e) {
        el('admin-auth-error').textContent = e.message;
        el('admin-auth-error').classList.remove('hidden');
      }
    });
    el('btn-admin-signout').addEventListener('click', () => auth.signOut());

    document.querySelectorAll('.tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const t = btn.getAttribute('data-tab');
        document.querySelectorAll('.tab-btn').forEach((b) => b.classList.toggle('active', b === btn));
        document.querySelectorAll('.tab-panel').forEach((p) => p.classList.toggle('hidden', p.id !== `tab-${t}`));
        if (t === 'map') ensureLeafletMap();
      });
    });

    document.querySelectorAll('[data-jump]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = btn.getAttribute('data-jump');
        document.querySelector(`.tab-btn[data-tab="${target}"]`).click();
      });
    });

    document.querySelectorAll('[data-map-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeMapFilter = btn.getAttribute('data-map-filter');
        document.querySelectorAll('[data-map-filter]').forEach((b) => b.classList.toggle('active', b === btn));
        renderMapMarkers();
      });
    });

    el('route-bus-select').addEventListener('change', renderRouteStops);
    el('btn-add-stop').addEventListener('click', async () => {
      const busId = el('route-bus-select').value;
      const name = el('new-stop-name').value.trim();
      if (!busId || !name) return;
      const lat = el('new-stop-lat').value.trim() ? Number(el('new-stop-lat').value.trim()) : null;
      const lng = el('new-stop-lng').value.trim() ? Number(el('new-stop-lng').value.trim()) : null;
      const valid = lat !== null && lng !== null && !Number.isNaN(lat) && !Number.isNaN(lng);
      const stops = [...((routesMap[busId] && routesMap[busId].stops) || [])];
      stops.push({ order: stops.length + 1, name, latitude: valid ? lat : null, longitude: valid ? lng : null, coordinatesStatus: valid ? 'verified' : 'unconfigured' });
      await db.ref(`routes/${busId}/stops`).set(stops);
      el('new-stop-name').value = '';
      el('new-stop-lat').value = '';
      el('new-stop-lng').value = '';
      showToast(`Added "${name}" to ${busId}.`);
    });

    el('btn-modal-cancel').addEventListener('click', () => el('bus-assign-modal').classList.add('hidden'));
    el('btn-modal-save').addEventListener('click', async () => {
      if (!editingBusId) return;
      const route = el('modal-route-select').value;
      const driverUid = el('modal-driver-select').value;
      const drv = driversList.find((d) => d.uid === driverUid);
      const patch = { route };
      if (drv) patch.driverName = drv.name;
      await db.ref(`buses/${editingBusId}`).update(patch);
      if (drv) {
        const nextAuth = { ...(drv.authorizedRoutes || {}), [editingBusId]: true };
        await db.ref(`drivers/${drv.uid}`).update({ busId: editingBusId, route, authorizedRoutes: nextAuth, updatedAt: Date.now() });
      }
      el('bus-assign-modal').classList.add('hidden');
      showToast(`Updated ${editingBusId} live assignment.`);
    });

    document.querySelectorAll('[data-user-kind]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeUserKind = btn.getAttribute('data-user-kind');
        document.querySelectorAll('[data-user-kind]').forEach((b) => b.classList.toggle('active', b === btn));
        renderUsersTab();
      });
    });
    el('user-search-input').addEventListener('input', renderUsersTab);
    el('user-status-filter').addEventListener('change', renderUsersTab);

    el('btn-save-config').addEventListener('click', async () => {
      await db.ref('system').update({
        appName: 'JCE College Bus Tracker',
        version: '2.0.0',
        feedbackFormUrl: el('cfg-feedback-url').value.trim(),
        adminContactPhone: el('cfg-contact-phone').value.trim(),
        adminContactEmail: el('cfg-contact-email').value.trim(),
        announcement: el('cfg-announcement').value.trim(),
        maintenanceMode: el('cfg-maintenance').checked,
        allowGuestStudentTracking: false,
        lastUpdated: Date.now(),
      });
      showToast('System configuration synced live across all apps & PWAs.');
    });

    el('btn-export-fleet-csv').addEventListener('click', () => {
      downloadCsv('jce-fleet-buses.csv', ['Bus ID', 'Vehicle Number', 'Route', 'Driver', 'Status'], Object.values(busesMap).map((b) => [b.busId, b.vehicleNumber || '', b.route || '', b.driverName || '', getBusStatus(b)]));
    });
    el('btn-exp-students').addEventListener('click', () => {
      downloadCsv('jce-students.csv', ['UID', 'Name', 'USN', 'Branch', 'Semester', 'Phone', 'Email', 'Preferred Bus', 'Status'], studentsList.map((s) => [s.uid, s.name, s.usn || '', s.department || s.branch || '', s.semester || '', s.phone || '', s.email, s.preferredBusId || '', s.approvalStatus || 'approved']));
    });
    el('btn-exp-drivers').addEventListener('click', () => {
      downloadCsv('jce-drivers.csv', ['UID', 'Name', 'Phone', 'Email', 'Bus ID', 'Route', 'Status'], driversList.map((d) => [d.uid, d.name, d.phone || '', d.email, d.busId || '', d.route || '', d.approvalStatus || 'approved']));
    });
    el('btn-exp-issues').addEventListener('click', () => {
      downloadCsv('jce-issues.csv', ['ID', 'Category', 'Student', 'USN', 'Bus ID', 'Message', 'Status'], feedbackList.map((f) => [f.id || '', f.category, f.name, f.usn || '', f.busId || '', f.message, f.status]));
    });
  });
})();
