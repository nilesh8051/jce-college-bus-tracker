/* JCE Student PWA Auth, Profile Sync, Feedback, Issues & Contact Controller */
(function () {
  const CACHE_PREFIX = 'jce_pwa_student_profile_';
  const IOS_DISMISS_KEY = 'jce_pwa_ios_install_dismissed';

  let currentUser = null;
  let currentProfile = null;
  let latestSystem = {};
  let latestRoutes = (window.APP_CONFIG && window.APP_CONFIG.ROUTES) || {};
  let authMode = 'login';

  function el(id) {
    return document.getElementById(id);
  }

  function showNotice(id, msg) {
    const node = el(id);
    if (!node) return;
    node.textContent = msg;
    node.classList.toggle('hidden', !msg);
  }

  function initIosInstallBanner() {
    const banner = el('ios-install-banner');
    if (!banner) return;
    const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent);
    const isStandalone = window.navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches;
    const dismissed = localStorage.getItem(IOS_DISMISS_KEY) === '1';
    if (isIos && !isStandalone && !dismissed) {
      banner.classList.remove('hidden');
    }
    const closeBtn = el('btn-dismiss-ios-banner');
    if (closeBtn) {
      closeBtn.addEventListener('click', () => {
        localStorage.setItem(IOS_DISMISS_KEY, '1');
        banner.classList.add('hidden');
      });
    }
  }

  function populateBusDropdown(selectId, selectedId) {
    const sel = el(selectId);
    if (!sel) return;
    const buses = (window.APP_CONFIG && window.APP_CONFIG.BUSES) || [];
    sel.innerHTML = buses
      .map((b) => {
        const routeName = (latestRoutes[b.id] && latestRoutes[b.id].routeName) || b.route || '';
        return `<option value="${b.id}">${b.name} (${routeName})</option>`;
      })
      .join('');
    if (selectedId) sel.value = selectedId;
  }

  function populateStopDropdown(busId, selectedStop) {
    const sel = el('prof-stop');
    if (!sel) return;
    const rDef = latestRoutes[busId];
    const stops = rDef && Array.isArray(rDef.stops) ? rDef.stops : [];
    sel.innerHTML = `<option value="">-- Optional Pickup Stop --</option>` + stops.map((s) => `<option value="${s.name}">${s.order}. ${s.name}</option>`).join('');
    if (selectedStop) sel.value = selectedStop;
  }

  function updateSystemDisplay(cfg) {
    latestSystem = cfg || {};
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
    const pendContact = el('stu-pending-contact');
    if (callBtn) {
      if (latestSystem.adminContactPhone) {
        callBtn.href = `tel:${latestSystem.adminContactPhone}`;
        callBtn.textContent = `📞 Call Fleet Manager (${latestSystem.adminContactPhone})`;
        callBtn.classList.remove('hidden');
      } else {
        callBtn.classList.add('hidden');
      }
    }
    if (mailBtn) {
      if (latestSystem.adminContactEmail) {
        mailBtn.href = `mailto:${latestSystem.adminContactEmail}`;
        mailBtn.textContent = `✉️ Email Fleet Manager (${latestSystem.adminContactEmail})`;
        mailBtn.classList.remove('hidden');
      } else {
        mailBtn.classList.add('hidden');
      }
    }
    if (pendContact) {
      const parts = [latestSystem.adminContactPhone, latestSystem.adminContactEmail].filter(Boolean);
      pendContact.textContent = parts.length ? `Admin Contact: ${parts.join(' • ')}` : '';
    }
  }

  function applyProfileToUi(profile) {
    if (!profile) return;
    currentProfile = profile;
    if (el('prof-name')) el('prof-name').value = profile.name || '';
    if (el('prof-usn')) el('prof-usn').value = profile.usn || '';
    if (el('prof-phone')) el('prof-phone').value = profile.phone || '';
    if (el('prof-branch')) el('prof-branch').value = profile.department || profile.branch || 'CSE';
    if (el('prof-sem')) el('prof-sem').value = profile.semester || '1st';
    populateBusDropdown('prof-bus', profile.preferredBusId || 'BUS_01');
    populateStopDropdown(profile.preferredBusId || 'BUS_01', profile.preferredStop || '');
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
  }

  function setupAuthAndPortal() {
    initIosInstallBanner();
    populateBusDropdown('reg-bus', 'BUS_01');
    populateBusDropdown('prof-bus', 'BUS_01');

    if (typeof firebase === 'undefined') return;
    if (!firebase.apps.length && window.FIREBASE_CONFIG) {
      firebase.initializeApp(window.FIREBASE_CONFIG);
    }
    const auth = firebase.auth();
    const db = firebase.database();

    el('tab-stu-signin').addEventListener('click', () => setAuthTab('login'));
    el('tab-stu-register').addEventListener('click', () => setAuthTab('register'));

    el('prof-bus').addEventListener('change', () => {
      populateStopDropdown(el('prof-bus').value, '');
    });

    el('btn-stu-submit-auth').addEventListener('click', async () => {
      showNotice('stu-auth-error', '');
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

    const navProfile = el('nav-item-profile');
    if (navProfile) {
      navProfile.addEventListener('click', () => {
        const sec = el('student-portal-section');
        if (sec) sec.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    }

    let profileRef = null;
    auth.onAuthStateChanged((user) => {
      if (profileRef) {
        profileRef.off();
        profileRef = null;
      }
      currentUser = user;
      if (!user) {
        currentProfile = null;
        el('student-auth-overlay').classList.remove('hidden');
        el('student-lock-overlay').classList.add('hidden');
        el('main-content').classList.add('hidden');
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
        if (!p || p.approvalStatus === 'pending' || p.approvalStatus === 'rejected' || p.active === false) {
          el('student-auth-overlay').classList.add('hidden');
          el('main-content').classList.add('hidden');
          el('student-lock-overlay').classList.remove('hidden');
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
          return;
        }
        const merged = { uid: user.uid, ...p };
        localStorage.setItem(`${CACHE_PREFIX}${user.uid}`, JSON.stringify(merged));
        applyProfileToUi(merged);
        el('student-auth-overlay').classList.add('hidden');
        el('student-lock-overlay').classList.add('hidden');
        el('main-content').classList.remove('hidden');
        if (window.studentApp && window.studentApp.map) {
          setTimeout(() => window.studentApp.map.invalidateSize(), 150);
        }
      });
    });
  }

  window.studentPortal = {
    onSystemConfig: updateSystemDisplay,
    onRoutesUpdate: function (routes) {
      latestRoutes = routes || latestRoutes;
      populateBusDropdown('reg-bus', el('reg-bus') ? el('reg-bus').value : 'BUS_01');
      if (currentProfile) {
        populateBusDropdown('prof-bus', currentProfile.preferredBusId || 'BUS_01');
        populateStopDropdown(currentProfile.preferredBusId || 'BUS_01', currentProfile.preferredStop || '');
      }
    },
  };

  document.addEventListener('DOMContentLoaded', setupAuthAndPortal);
})();
