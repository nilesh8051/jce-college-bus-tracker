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

  function el(id) {
    return document.getElementById(id);
  }

  function showNotice(id, msg) {
    const node = el(id);
    if (!node) return;
    node.textContent = msg;
    node.classList.toggle('hidden', !msg);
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
  }

  function populateStopDropdown(busId, selectedStop) {
    const sel = el('prof-stop');
    if (!sel) return;
    const rDef = latestRoutes[busId];
    const stops = rDef && Array.isArray(rDef.stops) ? rDef.stops : [];
    sel.innerHTML =
      `<option value="">-- Optional Pickup Stop --</option>` +
      stops.map((s) => `<option value="${s.name}">${s.order}. ${s.name}</option>`).join('');
    if (selectedStop) sel.value = selectedStop;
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
    const mailBtn = el('btn-contact-email');
    const emptyNote = el('contact-empty-note');
    const pendContact = el('stu-pending-contact');
    const hasPhone = Boolean(latestSystem.adminContactPhone);
    const hasEmail = Boolean(latestSystem.adminContactEmail);
    if (callBtn) {
      if (hasPhone) {
        callBtn.href = `tel:${latestSystem.adminContactPhone}`;
        callBtn.textContent = `📞 Call Fleet Manager (${latestSystem.adminContactPhone})`;
        callBtn.classList.remove('hidden');
      } else {
        callBtn.classList.add('hidden');
      }
    }
    if (mailBtn) {
      if (hasEmail) {
        mailBtn.href = `mailto:${latestSystem.adminContactEmail}`;
        mailBtn.textContent = `✉️ Email Fleet Manager (${latestSystem.adminContactEmail})`;
        mailBtn.classList.remove('hidden');
      } else {
        mailBtn.classList.add('hidden');
      }
    }
    if (emptyNote) emptyNote.classList.toggle('hidden', hasPhone || hasEmail);
    if (pendContact) {
      const parts = [latestSystem.adminContactPhone, latestSystem.adminContactEmail].filter(Boolean);
      pendContact.textContent = parts.length ? `Admin Contact: ${parts.join(' • ')}` : '';
    }

    evaluateGateVisibility();
  }

  function applyProfileToUi(profile) {
    if (!profile) return;
    currentProfile = profile;
    const dept = profile.department || profile.branch || 'CSE';
    const sem = profile.semester || '1st';
    const busId = profile.preferredBusId || 'BUS_01';

    if (el('prof-name')) el('prof-name').value = profile.name || '';
    if (el('prof-usn')) el('prof-usn').value = profile.usn || '';
    if (el('prof-phone')) el('prof-phone').value = profile.phone || '';
    if (el('prof-branch')) el('prof-branch').value = dept;
    if (el('prof-sem')) el('prof-sem').value = sem;
    if (el('prof-alert-radius') && profile.alertRadiusMeters) {
      el('prof-alert-radius').value = String(profile.alertRadiusMeters);
    }

    populateBusDropdown('prof-bus', busId);
    populateStopDropdown(busId, profile.preferredStop || '');

    // Update Navy + Gold Transit Pass Hero Card
    const initials = (profile.name || 'JS')
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => (w[0] || '').toUpperCase())
      .join('');
    if (el('pass-avatar')) el('pass-avatar').textContent = initials || 'JS';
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
  }

  function setupAuthAndPortal() {
    initServiceWorkerAndInstall();
    populateBusDropdown('reg-bus', 'BUS_01');
    populateBusDropdown('prof-bus', 'BUS_01');

    document.querySelectorAll('[data-pwa-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        switchTab(btn.getAttribute('data-pwa-tab'));
      });
    });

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

      try {
        const cred = await auth.createUserWithEmailAndPassword(email, password);
        const now = Date.now();
        await db.ref(`students/${cred.user.uid}`).set({
          name,
          email: email.toLowerCase(),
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
        el('stu-pending-box').classList.remove('hidden');
        el('stu-auth-form-card').classList.add('hidden');
        el('stu-pending-summary').textContent = `${name} (${usn}) • ${branch} ${sem} Sem • Submitted ${new Date(now).toLocaleString()}`;
      } catch (err) {
        showNotice('stu-auth-error', err.message);
      }
    });

    el('btn-stu-back-login').addEventListener('click', () => {
      el('stu-pending-box').classList.add('hidden');
      el('stu-auth-form-card').classList.remove('hidden');
      setAuthTab('login');
    });

    el('btn-stu-signout').addEventListener('click', () => auth.signOut());
    el('btn-lock-signout').addEventListener('click', () => auth.signOut());

    el('btn-save-profile').addEventListener('click', async () => {
      if (!currentUser) return;
      const name = el('prof-name').value.trim();
      const phone = el('prof-phone').value.trim();
      const branch = el('prof-branch').value;
      const semester = el('prof-sem').value;
      const preferredBusId = el('prof-bus').value;
      const preferredStop = el('prof-stop').value;
      const alertRadiusMeters = Number(el('prof-alert-radius') ? el('prof-alert-radius').value : '1000') || 1000;
      if (!name) {
        showNotice('prof-notice', 'Full name cannot be empty.');
        return;
      }
      const patch = {
        name,
        phone,
        branch,
        department: branch,
        semester,
        preferredBusId,
        preferredStop,
        alertRadiusMeters,
        updatedAt: Date.now(),
      };
      try {
        await db.ref(`students/${currentUser.uid}`).update(patch);
        const merged = { ...(currentProfile || {}), ...patch };
        localStorage.setItem(`${CACHE_PREFIX}${currentUser.uid}`, JSON.stringify(merged));
        applyProfileToUi(merged);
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
        showNotice('issue-notice', 'Issue submitted directly to the Fleet Manager.');
      } catch (err) {
        showNotice('issue-notice', `Submit failed: ${err.message}`);
      }
    });

    let profileRef = null;
    auth.onAuthStateChanged((user) => {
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
      profileRef.on('value', (snap) => {
        const p = snap.exists() ? snap.val() : null;
        currentProfile = p ? { uid: user.uid, ...p } : null;

        if (!p || p.approvalStatus === 'pending' || p.approvalStatus === 'rejected' || p.active === false) {
          el('stu-lock-title').textContent =
            p && p.approvalStatus === 'rejected'
              ? 'Registration Declined'
              : p && p.active === false && p.approvalStatus !== 'pending'
              ? 'Account Suspended'
              : 'Pending Admin Approval';
          el('stu-lock-msg').textContent =
            p && p.approvalStatus === 'rejected'
              ? p.rejectionReason || 'Contact JCE Transport Office.'
              : p && p.active === false && p.approvalStatus !== 'pending'
              ? 'Your student access was temporarily suspended by the Fleet Manager.'
              : 'Your registration is awaiting Fleet Administrator approval.';
          evaluateGateVisibility();
          return;
        }

        localStorage.setItem(`${CACHE_PREFIX}${user.uid}`, JSON.stringify(currentProfile));
        applyProfileToUi(currentProfile);
        evaluateGateVisibility();
      });
    });
  }

  window.studentPortal = {
    switchTab: switchTab,
    onSystemConfig: updateSystemDisplay,
    onRoutesUpdate: function (routes) {
      latestRoutes = routes || latestRoutes;
      populateBusDropdown('reg-bus', el('reg-bus') ? el('reg-bus').value : 'BUS_01');
      if (currentProfile) {
        applyProfileToUi(currentProfile);
      }
    },
    onBusesUpdate: function (busData) {
      latestBuses = busData || {};
      populateBusDropdown('reg-bus', el('reg-bus') ? el('reg-bus').value : 'BUS_01');
      if (currentProfile) {
        applyProfileToUi(currentProfile);
      }
    },
  };

  document.addEventListener('DOMContentLoaded', setupAuthAndPortal);
})();
