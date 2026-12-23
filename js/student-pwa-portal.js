/* JCE Student PWA — Native-Parity 4-Tab Mobile App, Install Prompt, Auth, Sync & Support */
(function () {
  const CACHE_PREFIX = 'jce_pwa_student_profile_';
  const IOS_DISMISS_KEY = 'jce_pwa_ios_install_dismissed';

  let currentUser = null;
  let currentProfile = null;
  let latestSystem = {};
  let latestRoutes = (window.APP_CONFIG && window.APP_CONFIG.ROUTES) || {};
  let latestBuses = {};
  let authMode = 'login';
  let activeTab = 'map';
  let deferredInstallPrompt = null;
  let registrationInProgress = false;

  function el(id) {
    return document.getElementById(id);
  }

  function showNotice(id, msg) {
    const node = el(id);
    if (!node) return;
    node.textContent = msg;
    node.classList.toggle('hidden', !msg);
  }

  function trackPwaEvent(eventName, params) {
    const cleanParams = params || {};
    try {
      if (window.umami && typeof window.umami.track === 'function') {
        window.umami.track(eventName, cleanParams);
      }
    } catch {}
    try {
      if (typeof window.gtag === 'function') {
        window.gtag('event', eventName, cleanParams);
      }
    } catch {}
  }
  window.trackPwaEvent = trackPwaEvent;

  function updateBackButtonVisibility() {
    const backBtn = el('btn-pwa-back');
    if (!backBtn) return;
    const isFullMap = Boolean(window.studentApp && window.studentApp.isFullScreenMap);
    const pendingBox = el('stu-pending-box');
    const isPendingScreen = pendingBox && !pendingBox.classList.contains('hidden');
    const isRegisterScreen = authMode === 'register' && !currentUser;
    const isSecondaryTab = Boolean(currentUser && currentProfile && activeTab !== 'map');
    backBtn.classList.toggle('hidden', !(isFullMap || isPendingScreen || isRegisterScreen || isSecondaryTab));
  }

  function switchTab(tabName) {
    activeTab = tabName || 'map';
    const views = ['map', 'buses', 'routes', 'profile'];
    views.forEach((v) => {
      const panel = el(`pwa-tab-${v}`);
      if (panel) panel.classList.toggle('hidden', v !== activeTab);
    });
    document.querySelectorAll('[data-pwa-tab]').forEach((btn) => {
      btn.classList.toggle('active', btn.getAttribute('data-pwa-tab') === activeTab);
    });
    if (activeTab === 'map' && window.studentApp && window.studentApp.map) {
      setTimeout(() => window.studentApp.map.invalidateSize(), 120);
    }
    updateBackButtonVisibility();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function initServiceWorkerAndInstall() {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('sw.js').catch(() => {});
    }

    const banner = el('ios-install-banner');
    const triggerBtn = el('btn-trigger-install');
    const bannerSub = el('install-banner-subtitle');
    const profileBtn = el('btn-profile-install');
    const profileHint = el('profile-install-hint');

    const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent);
    const isStandalone =
      window.navigator.standalone === true ||
      window.matchMedia('(display-mode: standalone)').matches;
    const dismissed = localStorage.getItem(IOS_DISMISS_KEY) === '1';

    if (isStandalone) {
      if (banner) banner.classList.add('hidden');
      if (profileHint) profileHint.textContent = 'Running in installed standalone app mode.';
      return;
    }

    if (isIos) {
      if (!dismissed && banner) banner.classList.remove('hidden');
      if (profileHint) {
        profileHint.textContent = 'On iPhone/iPad Safari: tap the Share button (□↑) at the bottom and choose "Add to Home Screen".';
      }
    }

    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      deferredInstallPrompt = e;
      if (banner && !dismissed) banner.classList.remove('hidden');
      if (bannerSub) bannerSub.textContent = 'Install for quick 1-tap launch & full-screen campus transit view.';
      if (triggerBtn) triggerBtn.classList.remove('hidden');
      if (profileBtn) profileBtn.classList.remove('hidden');
    });

    async function runInstallPrompt() {
      if (!deferredInstallPrompt) return;
      deferredInstallPrompt.prompt();
      try {
        await deferredInstallPrompt.userChoice;
      } catch {}
      deferredInstallPrompt = null;
      if (triggerBtn) triggerBtn.classList.add('hidden');
      if (profileBtn) profileBtn.classList.add('hidden');
      if (banner) banner.classList.add('hidden');
    }

    if (triggerBtn) triggerBtn.addEventListener('click', runInstallPrompt);
    if (profileBtn) profileBtn.addEventListener('click', runInstallPrompt);

    const closeBtn = el('btn-dismiss-ios-banner');
    if (closeBtn && banner) {
      closeBtn.addEventListener('click', () => {
        localStorage.setItem(IOS_DISMISS_KEY, '1');
        banner.classList.add('hidden');
      });
    }
  }

  function syncChipGroup(chipsId, selectId, onSelectChange) {
    const container = el(chipsId);
    const sel = el(selectId);
    if (!container || !sel) return;
    const opts = Array.from(sel.options || []);
    container.innerHTML = opts
      .map((o) => {
        const active = o.value === sel.value ? 'active' : '';
        return `<button type="button" class="pwa-chip ${active}" data-chip-val="${o.value}">${o.textContent}</button>`;
      })
      .join('');
    container.querySelectorAll('.pwa-chip').forEach((btn) => {
      btn.addEventListener('click', () => {
        const val = btn.getAttribute('data-chip-val');
        sel.value = val;
        container.querySelectorAll('.pwa-chip').forEach((c) => c.classList.toggle('active', c === btn));
        sel.dispatchEvent(new Event('change'));
        if (typeof onSelectChange === 'function') onSelectChange(val);
      });
    });
  }

  function syncAllChipGroups() {
    syncChipGroup('reg-branch-chips', 'reg-branch');
    syncChipGroup('reg-sem-chips', 'reg-sem');
    syncChipGroup('reg-bus-chips', 'reg-bus');
    syncChipGroup('comp-branch-chips', 'comp-branch');
    syncChipGroup('comp-sem-chips', 'comp-sem');
    syncChipGroup('comp-bus-chips', 'comp-bus');
    syncChipGroup('prof-branch-chips', 'prof-branch');
    syncChipGroup('prof-sem-chips', 'prof-sem');
    syncChipGroup('prof-bus-chips', 'prof-bus');
    syncChipGroup('prof-stop-chips', 'prof-stop');
    syncChipGroup('prof-radius-chips', 'prof-alert-radius');
    syncChipGroup('issue-cat-chips', 'issue-category');
  }

  function renderFavouriteStopsProfile() {
    const box = el('prof-fav-stops-list');
    if (!box) return;
    let favs = [];
    try {
      favs = JSON.parse(localStorage.getItem('jce_pwa_fav_stops') || '[]');
    } catch {}
    if (!Array.isArray(favs) || favs.length === 0) {
      box.innerHTML = '<span class="pwa-muted">No starred stops yet. Expand Route Stops on any bus and tap ☆ to star your stop.</span>';
      return;
    }
    box.innerHTML = favs
      .map((k) => {
        const parts = String(k).split('::');
        const label = parts.length > 1 ? `${parts[1]} (${parts[0].replace('_', ' ')})` : k;
        return `<button type="button" class="pwa-chip active" data-remove-fav="${k}">★ ${label} &times;</button>`;
      })
      .join('');
    box.querySelectorAll('[data-remove-fav]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = btn.getAttribute('data-remove-fav');
        const next = favs.filter((f) => f !== target);
        localStorage.setItem('jce_pwa_fav_stops', JSON.stringify(next));
        renderFavouriteStopsProfile();
        if (window.studentApp && typeof window.studentApp.updateSelectedBusPanel === 'function') {
          window.studentApp.updateSelectedBusPanel();
        }
      });
    });
  }

  function populateBusDropdown(selectId, selectedId) {
    const sel = el(selectId);
    if (!sel) return;
    const busKeys = Object.keys(latestBuses);
    const list =
      busKeys.length > 0
        ? busKeys.sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).map((id) => ({
            id,
            name: latestBuses[id].name || id.replace('_', ' '),
            route:
              (latestRoutes[id] && latestRoutes[id].routeName) ||
              latestBuses[id].route ||
              'Assigned Route',
          }))
        : ((window.APP_CONFIG && window.APP_CONFIG.BUSES) || []).map((b) => ({
            id: b.id,
            name: b.name,
            route: (latestRoutes[b.id] && latestRoutes[b.id].routeName) || b.route || '',
          }));
    sel.innerHTML = list.map((b) => `<option value="${b.id}">${b.name} (${b.route})</option>`).join('');
    if (selectedId && list.some((b) => b.id === selectedId)) {
      sel.value = selectedId;
    }
    syncChipGroup(`${selectId}-chips`, selectId);
  }

  function populateStopDropdown(busId, selectedStop) {
    const sel = el('prof-stop');
    if (!sel) return;
    const rDef = latestRoutes[busId];
    const stops = rDef && Array.isArray(rDef.stops) ? rDef.stops : [];
    sel.innerHTML =
      `<option value="">No fixed stop</option>` +
      stops.map((s) => `<option value="${s.name}">${s.order}. ${s.name}</option>`).join('');
    if (selectedStop) sel.value = selectedStop;
    syncChipGroup('prof-stop-chips', 'prof-stop');
  }

  function evaluateGateVisibility() {
    const maintEl = el('student-maintenance-overlay');
    const authEl = el('student-auth-overlay');
    const lockEl = el('student-lock-overlay');
    const mainEl = el('main-content');
    const navEl = el('pwa-bottom-nav');

    const isMaint = Boolean(latestSystem && latestSystem.maintenanceMode);
    if (isMaint) {
      if (maintEl) maintEl.classList.remove('hidden');
      const mAnn = el('maintenance-announcement');
      if (mAnn) {
        mAnn.textContent = latestSystem.announcement || '';
        mAnn.classList.toggle('hidden', !latestSystem.announcement);
      }
      if (authEl) authEl.classList.add('hidden');
      if (lockEl) lockEl.classList.add('hidden');
      if (mainEl) mainEl.classList.add('hidden');
      if (navEl) navEl.classList.add('hidden');
      return;
    }

    if (maintEl) maintEl.classList.add('hidden');

    if (!currentUser) {
      if (authEl) authEl.classList.remove('hidden');
      if (lockEl) lockEl.classList.add('hidden');
      if (mainEl) mainEl.classList.add('hidden');
      if (navEl) navEl.classList.add('hidden');
      return;
    }

    if (
      !currentProfile ||
      currentProfile.approvalStatus === 'pending' ||
      currentProfile.approvalStatus === 'rejected' ||
      currentProfile.active === false
    ) {
      if (authEl) authEl.classList.add('hidden');
      if (mainEl) mainEl.classList.add('hidden');
      if (navEl) navEl.classList.add('hidden');
      if (lockEl) lockEl.classList.remove('hidden');
      return;
    }

    if (authEl) authEl.classList.add('hidden');
    if (lockEl) lockEl.classList.add('hidden');
    if (mainEl) mainEl.classList.remove('hidden');
    if (navEl) navEl.classList.remove('hidden');
    updateBackButtonVisibility();
    if (activeTab === 'map' && window.studentApp && window.studentApp.map) {
      setTimeout(() => window.studentApp.map.invalidateSize(), 150);
    }
  }

  function updateSystemDisplay(cfg) {
    latestSystem = cfg || {};

    const annBanner = el('pwa-announcement-banner');
    const annText = el('pwa-announcement-text');
    if (annBanner && annText) {
      annText.textContent = latestSystem.announcement || '';
      annBanner.classList.toggle('hidden', !latestSystem.announcement);
    }

    const fbLink = el('btn-open-feedback-form');
    const fbMissing = el('feedback-form-empty');
    if (fbLink && fbMissing) {
      if (latestSystem.feedbackFormUrl) {
        fbLink.href = latestSystem.feedbackFormUrl;
        fbLink.classList.remove('hidden');
        fbMissing.classList.add('hidden');
      } else {
        fbLink.classList.add('hidden');
        fbMissing.classList.remove('hidden');
      }
    }

    const callBtn = el('btn-contact-call');
    const waBtn = el('btn-contact-whatsapp');
    const mailBtn = el('btn-contact-email');
    const detailsBox = el('contact-details-box');
    const phoneText = el('contact-phone-text');
    const emailText = el('contact-email-text');
    const emptyNote = el('contact-empty-note');
    const pendContact = el('stu-pending-contact');
    const hasPhone = Boolean(latestSystem.adminContactPhone);
    const hasEmail = Boolean(latestSystem.adminContactEmail);

    if (detailsBox) detailsBox.classList.toggle('hidden', !hasPhone && !hasEmail);
    if (phoneText) {
      if (hasPhone) {
        phoneText.textContent = `Mobile: ${latestSystem.adminContactPhone}`;
        phoneText.classList.remove('hidden');
      } else {
        phoneText.classList.add('hidden');
      }
    }
    if (emailText) {
      if (hasEmail) {
        emailText.textContent = `Email: ${latestSystem.adminContactEmail}`;
        emailText.classList.remove('hidden');
      } else {
        emailText.classList.add('hidden');
      }
    }

    if (callBtn) {
      if (hasPhone) {
        callBtn.href = `tel:${latestSystem.adminContactPhone}`;
        callBtn.classList.remove('hidden');
      } else {
        callBtn.classList.add('hidden');
      }
    }
    if (waBtn) {
      if (hasPhone) {
        const digits = String(latestSystem.adminContactPhone).replace(/\D/g, '');
        const waNum = digits.length === 10 ? `91${digits}` : digits;
        waBtn.href = `https://wa.me/${waNum}`;
        waBtn.classList.remove('hidden');
      } else {
        waBtn.classList.add('hidden');
      }
    }
    if (mailBtn) {
      if (hasEmail) {
        mailBtn.href = `mailto:${latestSystem.adminContactEmail}`;
        mailBtn.classList.remove('hidden');
      } else {
        mailBtn.classList.add('hidden');
      }
    }
    if (emptyNote) emptyNote.classList.toggle('hidden', hasPhone || hasEmail);
    if (pendContact) {
      const parts = [latestSystem.adminContactPhone, latestSystem.adminContactEmail].filter(Boolean);
      pendContact.textContent = parts.length ? `Transport Office Contact: ${parts.join(' • ')}` : '';
    }
    const lockContact = el('stu-lock-contact');
    if (lockContact) {
      const parts = [latestSystem.adminContactPhone, latestSystem.adminContactEmail].filter(Boolean);
      lockContact.textContent = parts.length ? `Admin Contact: ${parts.join(' • ')}` : '';
    }

    evaluateGateVisibility();
  }

  function normalizeBranchCode(raw) {
    const val = String(raw || '').trim();
    const legacy = {
      CSE: 'CS',
      ECE: 'EC',
      EEE: 'EE',
      AIML: 'AI & ML',
      CIVIL: 'CV',
    };
    const mapped = legacy[val] || val;
    const allowed = ['CV', 'ME', 'EE', 'EC', 'CS', 'AI & ML', 'MBA', 'MCA'];
    return allowed.includes(mapped) ? mapped : 'CV';
  }

  function applyProfileToUi(profile) {
    if (!profile) return;
    currentProfile = profile;
    const dept = normalizeBranchCode(profile.department || profile.branch);
    const sem = profile.semester || '1st';
    const busId = profile.preferredBusId || 'BUS_01';

    if (el('prof-name')) el('prof-name').value = profile.name || '';
    if (el('prof-usn')) el('prof-usn').value = profile.usn || '';
    if (el('prof-phone')) el('prof-phone').value = profile.phone || '';
    if (el('prof-photo')) el('prof-photo').value = profile.photoUrl || '';
    if (el('prof-branch')) el('prof-branch').value = dept;
    if (el('prof-sem')) el('prof-sem').value = sem;
    if (el('prof-alert-radius')) {
      if (profile.alertEnabled === false) {
        el('prof-alert-radius').value = '0';
      } else {
        const allowedR = ['1000', '2000', '5000'];
        const rStr = String(profile.alertRadiusMeters || 1000);
        el('prof-alert-radius').value = allowedR.includes(rStr) ? rStr : '1000';
      }
    }
    if (el('toggle-prof-alerts')) {
      el('toggle-prof-alerts').checked = Boolean(profile.alertEnabled);
    }

    populateBusDropdown('prof-bus', busId);
    populateStopDropdown(busId, profile.preferredStop || '');
    syncAllChipGroups();
    renderFavouriteStopsProfile();

    // Update Navy + Gold Transit Pass Hero Card
    const initials = (profile.name || 'JS')
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => (w[0] || '').toUpperCase())
      .join('');
    const avatarEl = el('pass-avatar');
    if (avatarEl) {
      if (profile.photoUrl && /^https?:\/\//i.test(profile.photoUrl)) {
        avatarEl.innerHTML = `<img src="${profile.photoUrl}" alt="Student Photo" class="pwa-pass-avatar-img">`;
        avatarEl.style.background = 'transparent';
      } else {
        avatarEl.textContent = initials || 'JS';
        avatarEl.style.background = '#F5A900';
      }
    }
    if (el('pass-hero-name')) el('pass-hero-name').textContent = profile.name || 'Student';
    if (el('pass-hero-email')) el('pass-hero-email').textContent = profile.email || '--';
    if (el('pass-hero-usn')) el('pass-hero-usn').textContent = profile.usn || '--';
    if (el('pass-hero-bus')) el('pass-hero-bus').textContent = busId.replace('_', ' ');
    if (el('pass-hero-phone')) el('pass-hero-phone').textContent = profile.phone || '--';
    if (el('pass-dept-pill')) el('pass-dept-pill').textContent = `${dept} • ${sem} Sem`;
    if (el('pass-status-pill')) el('pass-status-pill').textContent = profile.active !== false ? 'VERIFIED PASS' : 'SUSPENDED';

    const routeName = (latestRoutes[busId] && latestRoutes[busId].routeName) || (latestBuses[busId] && latestBuses[busId].route) || 'Campus Route';
    if (el('pass-hero-footer')) {
      el('pass-hero-footer').textContent = `Route: ${routeName}${profile.preferredStop ? ` • Stop: ${profile.preferredStop}` : ''}`;
    }

    if (window.studentApp && profile.preferredBusId && typeof window.studentApp.selectBus === 'function') {
      window.studentApp.selectBus(profile.preferredBusId, false);
    }
  }

  function setAuthTab(mode) {
    authMode = mode;
    el('tab-stu-signin').classList.toggle('active', mode === 'login');
    el('tab-stu-register').classList.toggle('active', mode === 'register');
    el('stu-reg-fields').classList.toggle('hidden', mode !== 'register');
    el('btn-stu-submit-auth').textContent = mode === 'login' ? 'SIGN IN TO TRACK BUSES' : 'SUBMIT REGISTRATION FOR APPROVAL';
    showNotice('stu-auth-error', '');
    showNotice('stu-auth-info', '');
    updateBackButtonVisibility();
  }

  function setupAuthAndPortal() {
    const splash = el('pwa-splash-overlay');
    if (splash) {
      setTimeout(() => {
        splash.classList.add('fade-out');
        setTimeout(() => splash.classList.add('hidden'), 360);
      }, 850);
    }

    initServiceWorkerAndInstall();
    const syncPwaOfflineBanner = () => {
      const offBanner = el('pwa-offline-banner');
      if (offBanner) {
        offBanner.classList.toggle('hidden', navigator.onLine !== false);
      }
    };
    syncPwaOfflineBanner();
    window.addEventListener('online', syncPwaOfflineBanner);
    window.addEventListener('offline', syncPwaOfflineBanner);
    populateBusDropdown('reg-bus', 'BUS_01');
    populateBusDropdown('comp-bus', 'BUS_01');
    populateBusDropdown('prof-bus', 'BUS_01');
    syncAllChipGroups();
    renderFavouriteStopsProfile();

    const pwToggle = el('btn-toggle-password');
    const pwInput = el('stu-password');
    if (pwToggle && pwInput) {
      pwToggle.addEventListener('click', () => {
        const show = pwInput.type === 'password';
        pwInput.type = show ? 'text' : 'password';
        pwToggle.textContent = show ? 'Hide' : 'Show';
      });
    }

    document.querySelectorAll('[data-pwa-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        switchTab(btn.getAttribute('data-pwa-tab'));
      });
    });

    const pwaBackBtn = el('btn-pwa-back');
    if (pwaBackBtn) {
      pwaBackBtn.addEventListener('click', () => {
        if (window.studentApp && window.studentApp.isFullScreenMap) {
          window.studentApp.toggleFullScreenMap(false);
          updateBackButtonVisibility();
          return;
        }
        const pendingBox = el('stu-pending-box');
        if (pendingBox && !pendingBox.classList.contains('hidden')) {
          pendingBox.classList.add('hidden');
          el('stu-auth-form-card').classList.remove('hidden');
          setAuthTab('login');
          return;
        }
        if (!currentUser && authMode === 'register') {
          setAuthTab('login');
          return;
        }
        if (activeTab !== 'map') {
          switchTab('map');
        }
      });
    }

    const profGpsToggle = el('toggle-prof-gps');
    if (profGpsToggle) {
      profGpsToggle.addEventListener('change', () => {
        if (profGpsToggle.checked) {
          const btn = el('btn-my-location');
          if (btn) btn.click();
        } else {
          const offBtn = el('btn-disable-location');
          if (offBtn) offBtn.click();
        }
      });
    }

    if (typeof firebase === 'undefined') return;
    if (!firebase.apps.length && window.FIREBASE_CONFIG) {
      firebase.initializeApp(window.FIREBASE_CONFIG);
    }
    const auth = firebase.auth();
    const db = firebase.database();

    el('tab-stu-signin').addEventListener('click', () => setAuthTab('login'));
    el('tab-stu-register').addEventListener('click', () => setAuthTab('register'));

    const forgotBtn = el('btn-stu-forgot');
    if (forgotBtn) {
      forgotBtn.addEventListener('click', async () => {
        showNotice('stu-auth-error', '');
        showNotice('stu-auth-info', '');
        const email = el('stu-email').value.trim();
        if (!email) {
          showNotice('stu-auth-error', 'Enter your college email first to send a reset link.');
          return;
        }
        try {
          await auth.sendPasswordResetEmail(email);
          showNotice('stu-auth-info', 'Password reset link sent to your email.');
        } catch (err) {
          showNotice('stu-auth-error', err.message);
        }
      });
    }

    el('prof-bus').addEventListener('change', () => {
      populateStopDropdown(el('prof-bus').value, '');
    });

    el('btn-stu-submit-auth').addEventListener('click', async () => {
      showNotice('stu-auth-error', '');
      showNotice('stu-auth-info', '');
      const email = el('stu-email').value.trim();
      const password = el('stu-password').value;
      if (!email || password.length < 6) {
        showNotice('stu-auth-error', 'Enter a valid email and password (minimum 6 characters).');
        return;
      }

      if (authMode === 'login') {
        try {
          await auth.signInWithEmailAndPassword(email, password);
        } catch (err) {
          showNotice('stu-auth-error', err.message);
        }
        return;
      }

      const name = el('reg-name').value.trim();
      const usn = el('reg-usn').value.trim().toUpperCase();
      const phone = el('reg-phone').value.trim();
      const branch = el('reg-branch').value;
      const sem = el('reg-sem').value;
      const preferredBusId = el('reg-bus').value || 'BUS_01';

      if (!name || !usn || phone.replace(/\D/g, '').length < 10) {
        showNotice('stu-auth-error', 'Full name, USN, and a 10-digit mobile number are required.');
        return;
      }

      registrationInProgress = true;
      try {
        const cred = await auth.createUserWithEmailAndPassword(email, password);
        const now = Date.now();
        await db.ref(`students/${cred.user.uid}`).set({
          name,
          email: cred.user.email || email.toLowerCase(),
          usn,
          phone,
          branch,
          department: branch,
          semester: sem,
          preferredBusId,
          preferredStop: '',
          alertEnabled: false,
          alertRadiusMeters: 1000,
          role: 'student',
          active: false,
          approvalStatus: 'pending',
          createdAt: now,
          updatedAt: now,
        });
        await auth.signOut();
        registrationInProgress = false;
        currentUser = null;
        currentProfile = null;
        evaluateGateVisibility();
        el('stu-pending-box').classList.remove('hidden');
        el('stu-auth-form-card').classList.add('hidden');
        const summaryEl = el('stu-pending-summary');
        if (summaryEl) {
          summaryEl.innerHTML = `
            <div class="pwa-summary-row"><span>Status</span><strong>Pending Admin Approval</strong></div>
            <div class="pwa-summary-row"><span>Student</span><strong>${name}</strong></div>
            <div class="pwa-summary-row"><span>USN / ID</span><strong>${usn}</strong></div>
            <div class="pwa-summary-row"><span>Academic</span><strong>${branch} &bull; ${sem} Sem</strong></div>
            <div class="pwa-summary-row"><span>Preferred Bus</span><strong>${preferredBusId.replace('_', ' ')}</strong></div>
            <div class="pwa-summary-row"><span>Submitted</span><strong>${new Date(now).toLocaleDateString()}</strong></div>
          `;
        }
      } catch (err) {
        registrationInProgress = false;
        try { await auth.signOut(); } catch {}
        showNotice('stu-auth-error', err.message || 'Registration failed while saving to Firebase.');
      }
    });

    const completeBtn = el('btn-complete-student-reg');
    if (completeBtn) {
      completeBtn.addEventListener('click', async () => {
        if (!currentUser) return;
        showNotice('stu-lock-error', '');
        const name = el('comp-name').value.trim();
        const usn = el('comp-usn').value.trim().toUpperCase();
        const phone = el('comp-phone').value.trim();
        const branch = el('comp-branch').value;
        const sem = el('comp-sem').value;
        const preferredBusId = el('comp-bus').value || 'BUS_01';

        if (!name || !usn || phone.replace(/\D/g, '').length < 10) {
          showNotice('stu-lock-error', 'Full name, USN, and a 10-digit mobile number are required.');
          return;
        }
        completeBtn.disabled = true;
        completeBtn.textContent = 'Submitting Request...';
        try {
          const now = Date.now();
          await db.ref(`students/${currentUser.uid}`).set({
            name,
            email: currentUser.email || '',
            usn,
            phone,
            branch,
            department: branch,
            semester: sem,
            preferredBusId,
            preferredStop: '',
            alertEnabled: false,
            alertRadiusMeters: 1000,
            role: 'student',
            active: false,
            approvalStatus: 'pending',
            createdAt: now,
            updatedAt: now,
          });
          showNotice('stu-lock-error', '');
        } catch (err) {
          showNotice(
            'stu-lock-error',
            `Could not send approval request to Firebase (${err.message}). If this says PERMISSION_DENIED, publish the latest database.rules.json to Firebase Realtime Database.`
          );
        }
        completeBtn.disabled = false;
        completeBtn.textContent = 'Submit Request to Fleet Admin';
      });
    }

    el('btn-stu-back-login').addEventListener('click', () => {
      el('stu-pending-box').classList.add('hidden');
      el('stu-auth-form-card').classList.remove('hidden');
      setAuthTab('login');
    });

    const lockRefreshBtn = el('btn-lock-refresh');
    if (lockRefreshBtn) {
      lockRefreshBtn.addEventListener('click', async () => {
        if (!currentUser) return;
        lockRefreshBtn.disabled = true;
        lockRefreshBtn.textContent = 'Checking Approval...';
        try {
          const snap = await db.ref(`students/${currentUser.uid}`).once('value');
          const p = snap.exists() ? snap.val() : null;
          if (p) {
            currentProfile = { uid: currentUser.uid, ...p };
            applyProfileToUi(currentProfile);
            evaluateGateVisibility();
          }
        } catch {}
        lockRefreshBtn.disabled = false;
        lockRefreshBtn.textContent = 'Check Approval Status';
      });
    }

    el('btn-stu-signout').addEventListener('click', () => auth.signOut());
    el('btn-lock-signout').addEventListener('click', () => auth.signOut());

    const profAlertsToggle = el('toggle-prof-alerts');
    if (profAlertsToggle) {
      profAlertsToggle.addEventListener('change', async () => {
        if (!currentUser) return;
        const alertEnabled = Boolean(profAlertsToggle.checked);
        try {
          await db.ref(`students/${currentUser.uid}`).update({ alertEnabled, updatedAt: Date.now() });
          if (currentProfile) currentProfile.alertEnabled = alertEnabled;
          showNotice('prof-notice', alertEnabled ? 'Smart arrival alerts enabled.' : 'Smart arrival alerts turned off.');
        } catch {}
      });
    }

    const profRadiusSel = el('prof-alert-radius');
    if (profRadiusSel) {
      profRadiusSel.addEventListener('change', async () => {
        if (!currentUser) return;
        const val = Number(profRadiusSel.value || '0');
        const nextEnabled = val > 0;
        if (el('toggle-prof-alerts')) {
          el('toggle-prof-alerts').checked = nextEnabled;
        }
        if (nextEnabled && 'Notification' in window && Notification.permission === 'default') {
          try { await Notification.requestPermission(); } catch {}
        }
        try {
          const patch = nextEnabled
            ? { alertEnabled: true, alertRadiusMeters: val, updatedAt: Date.now() }
            : { alertEnabled: false, updatedAt: Date.now() };
          await db.ref(`students/${currentUser.uid}`).update(patch);
          if (currentProfile) {
            currentProfile.alertEnabled = nextEnabled;
            if (nextEnabled) currentProfile.alertRadiusMeters = val;
          }
          showNotice(
            'prof-notice',
            nextEnabled
              ? `Proximity alert set to ${val / 1000} km.`
              : 'Proximity arrival alert turned off.'
          );
        } catch {}
      });
    }

    el('btn-save-profile').addEventListener('click', async () => {
      if (!currentUser) return;
      const name = el('prof-name').value.trim();
      const usn = el('prof-usn') ? el('prof-usn').value.trim().toUpperCase() : '';
      const phone = el('prof-phone').value.trim();
      const photoUrl = el('prof-photo') ? el('prof-photo').value.trim() : '';
      const branch = el('prof-branch').value;
      const semester = el('prof-sem').value;
      const preferredBusId = el('prof-bus').value;
      const preferredStop = el('prof-stop').value;
      const radiusVal = Number(el('prof-alert-radius') ? el('prof-alert-radius').value : '1000');
      const alertEnabled = radiusVal > 0 && Boolean(el('toggle-prof-alerts') ? el('toggle-prof-alerts').checked : true);
      const alertRadiusMeters = radiusVal > 0 ? radiusVal : ((currentProfile && currentProfile.alertRadiusMeters) || 1000);
      if (!name) {
        showNotice('prof-notice', 'Full name cannot be empty.');
        return;
      }
      const patch = {
        name,
        usn,
        phone,
        photoUrl,
        branch,
        department: branch,
        semester,
        preferredBusId,
        preferredStop,
        alertEnabled,
        alertRadiusMeters,
        updatedAt: Date.now(),
      };
      try {
        await db.ref(`students/${currentUser.uid}`).update(patch);
        const merged = { ...(currentProfile || {}), ...patch };
        localStorage.setItem(`${CACHE_PREFIX}${currentUser.uid}`, JSON.stringify(merged));
        applyProfileToUi(merged);
        trackPwaEvent('profile_updated', { busId: preferredBusId });
        showNotice('prof-notice', 'Profile & transit settings saved and synced to cloud.');
      } catch (err) {
        showNotice('prof-notice', `Save failed: ${err.message}`);
      }
    });

    el('btn-submit-issue').addEventListener('click', async () => {
      if (!currentUser || !currentProfile) return;
      const category = el('issue-category').value;
      const message = el('issue-message').value.trim();
      if (!message) {
        showNotice('issue-notice', 'Please describe the issue or complaint.');
        return;
      }
      try {
        const pushRef = db.ref('feedback').push();
        await pushRef.set({
          uid: currentUser.uid,
          name: currentProfile.name || 'Student',
          email: currentProfile.email || currentUser.email || '',
          usn: currentProfile.usn || '',
          busId: currentProfile.preferredBusId || 'BUS_01',
          category,
          message,
          status: 'open',
          createdAt: Date.now(),
        });
        el('issue-message').value = '';
        trackPwaEvent('feedback_submitted', { category });
        showNotice('issue-notice', 'Issue submitted directly to the Fleet Manager.');
      } catch (err) {
        showNotice('issue-notice', `Submit failed: ${err.message}`);
      }
    });

    let profileRef = null;
    auth.onAuthStateChanged((user) => {
      if (registrationInProgress) return;
      if (profileRef) {
        profileRef.off();
        profileRef = null;
      }
      currentUser = user;
      if (!user) {
        currentProfile = null;
        evaluateGateVisibility();
        return;
      }

      const cached = localStorage.getItem(`${CACHE_PREFIX}${user.uid}`);
      if (cached) {
        try {
          applyProfileToUi(JSON.parse(cached));
        } catch {}
      }

      profileRef = db.ref(`students/${user.uid}`);
      profileRef.on(
        'value',
        (snap) => {
          if (registrationInProgress) return;
          const p = snap.exists() ? snap.val() : null;
          currentProfile = p ? { uid: user.uid, ...p } : null;

          const completeForm = el('stu-lock-complete-form');
          const lockRefresh = el('btn-lock-refresh');
          const lockBadge = el('stu-lock-badge');

          if (!p) {
            db.ref(`deletedUsers/${user.uid}`).once('value').then((delSnap) => {
              if (delSnap && delSnap.exists()) {
                if (lockBadge) lockBadge.textContent = 'ACCOUNT REMOVED';
                el('stu-lock-title').textContent = 'Account Removed by Admin';
                el('stu-lock-msg').textContent = 'Your student account was removed by JCE Transport Administration. Contact Fleet Office for access.';
                if (completeForm) completeForm.classList.add('hidden');
                if (lockRefresh) lockRefresh.classList.add('hidden');
                evaluateGateVisibility();
                return;
              }
            }).catch(() => {});
            if (lockBadge) lockBadge.textContent = 'STUDENT REGISTRATION INCOMPLETE';
            el('stu-lock-title').textContent = 'Complete Student Registration';
            el('stu-lock-msg').textContent =
              `Signed in as ${user.email || 'student'} (UID: ${user.uid}), but no student request record exists in Firebase yet. Fill your details below to send your approval request to the Fleet Admin app.`;
            if (completeForm) completeForm.classList.remove('hidden');
            if (lockRefresh) lockRefresh.classList.add('hidden');
            populateBusDropdown('comp-bus', 'BUS_01');
            syncAllChipGroups();
            evaluateGateVisibility();
            return;
          }

          if (completeForm) completeForm.classList.add('hidden');
          if (lockRefresh) lockRefresh.classList.remove('hidden');
          showNotice('stu-lock-error', '');

          if (p.approvalStatus === 'pending' || p.approvalStatus === 'rejected' || p.active === false) {
            if (lockBadge) {
              lockBadge.textContent =
                p.approvalStatus === 'rejected'
                  ? 'REGISTRATION DECLINED'
                  : p.active === false && p.approvalStatus !== 'pending'
                  ? 'ACCOUNT SUSPENDED'
                  : 'STATUS: PENDING APPROVAL';
            }
            el('stu-lock-title').textContent =
              p.approvalStatus === 'rejected'
                ? 'Registration Declined'
                : p.active === false && p.approvalStatus !== 'pending'
                ? 'Account Suspended'
                : 'Pending Admin Approval';
            el('stu-lock-msg').textContent =
              p.approvalStatus === 'rejected'
                ? p.rejectionReason || 'Contact JCE Transport Office.'
                : p.active === false && p.approvalStatus !== 'pending'
                ? 'Your student access was temporarily suspended by the Fleet Manager.'
                : `Your request (${p.name || 'Student'} • ${p.usn || '--'}) is waiting in the Fleet Admin app (Users → Pending). Access unlocks automatically once approved.`;
            evaluateGateVisibility();
            return;
          }

          localStorage.setItem(`${CACHE_PREFIX}${user.uid}`, JSON.stringify(currentProfile));
          applyProfileToUi(currentProfile);
          evaluateGateVisibility();
        },
        (err) => {
          if (registrationInProgress) return;
          const completeForm = el('stu-lock-complete-form');
          if (completeForm) completeForm.classList.add('hidden');
          el('stu-lock-title').textContent = 'Database Access Error';
          el('stu-lock-msg').textContent = `Firebase could not verify your student profile (${err.message}).`;
          evaluateGateVisibility();
        }
      );
    });
  }

  window.studentPortal = {
    switchTab: switchTab,
    updateBackButton: updateBackButtonVisibility,
    renderFavouriteStops: renderFavouriteStopsProfile,
    getAlertConfig: function () {
      const enabled = currentProfile
        ? Boolean(currentProfile.alertEnabled)
        : Boolean(el('toggle-prof-alerts') && el('toggle-prof-alerts').checked);
      const radiusRaw = Number(el('prof-alert-radius') ? el('prof-alert-radius').value : (currentProfile && currentProfile.alertRadiusMeters) || 1000);
      return {
        enabled: enabled && radiusRaw > 0,
        busId: (currentProfile && currentProfile.preferredBusId) || (el('prof-bus') && el('prof-bus').value) || 'BUS_01',
        radiusMeters: radiusRaw > 0 ? radiusRaw : 0,
      };
    },
    onSystemConfig: updateSystemDisplay,
    onRoutesUpdate: function (routes) {
      latestRoutes = routes || latestRoutes;
      populateBusDropdown('reg-bus', el('reg-bus') ? el('reg-bus').value : 'BUS_01');
      populateBusDropdown('comp-bus', el('comp-bus') ? el('comp-bus').value : 'BUS_01');
      if (currentProfile) {
        applyProfileToUi(currentProfile);
      }
    },
    onBusesUpdate: function (busData) {
      latestBuses = busData || {};
      populateBusDropdown('reg-bus', el('reg-bus') ? el('reg-bus').value : 'BUS_01');
      populateBusDropdown('comp-bus', el('comp-bus') ? el('comp-bus').value : 'BUS_01');
      if (currentProfile) {
        applyProfileToUi(currentProfile);
      }
    },
  };

  document.addEventListener('DOMContentLoaded', setupAuthAndPortal);
})();
