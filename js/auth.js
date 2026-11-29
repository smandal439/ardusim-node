/* ═══════════════════════════════════════════════════════════════
   auth.js — Authentication & User Activity Tracking for ArduSim
   ═══════════════════════════════════════════════════════════════
   Features:
   - User Registration (Email/Password & Google Sign-In)
   - User Login & Session Persistence
   - User Logout
   - Password Reset
   - Activity Tracking (Last Active, Login Count, Simulations Run)
   - Owner/Admin Dashboard to View Registered Users & Activity
   - Export Users to CSV
   - Works seamlessly on static GitHub Pages via Firebase
   - Demo Mode fallback when Firebase API keys are not yet added
   ═══════════════════════════════════════════════════════════════ */

'use strict';

const AuthManager = {
  _auth: null,
  _db: null,
  _currentUser: null,
  _authListeners: [],
  _isDemoMode: false,
  _demoUsersKey: 'ardusim_demo_users_db',
  _demoSessionKey: 'ardusim_demo_session_user',
  _usersCache: [],

  /* ───────────────────────────────────────────────────────────
     INITIALIZATION
     ─────────────────────────────────────────────────────────── */
  init() {
    this._initFirebaseOrDemo();
    this._bindHeaderEvents();
    this._bindAuthModalEvents();
    this._bindAdminModalEvents();
    this._bindLoginGateEvents();
    this._checkDemoSession();
  },

  _initFirebaseOrDemo() {
    const isConfigured = typeof window.isFirebaseConfigured === 'function' && window.isFirebaseConfigured();
    const hasFirebaseSdk = typeof window.firebase !== 'undefined' && window.firebase.apps;

    if (isConfigured && hasFirebaseSdk) {
      try {
        if (!window.firebase.apps.length) {
          window.firebase.initializeApp(window.FIREBASE_CONFIG);
        }
        this._auth = window.firebase.auth();
        this._db = window.firebase.firestore();
        this._isDemoMode = false;
        try { localStorage.removeItem(this._demoSessionKey); } catch (_) {}
        console.log('[AuthManager] Real Firebase initialized with project:', window.FIREBASE_CONFIG?.projectId);

        // Listen for real Firebase auth state changes
        this._auth.onAuthStateChanged((user) => {
          this._handleUserChanged(user);
        });
        return;
      } catch (err) {
        console.warn('[AuthManager] Firebase initialization error. Falling back to Demo Mode:', err);
      }
    } else {
      console.warn('[AuthManager] Real Firebase not active (isConfigured:', isConfigured, ', hasFirebaseSdk:', hasFirebaseSdk, '). Running in Demo Mode.');
    }

    // Fallback: Demo / Setup mode
    this._isDemoMode = true;
    this._seedDemoUsersIfEmpty();
  },

  _checkDemoSession() {
    if (!this._isDemoMode) return;
    try {
      const saved = localStorage.getItem(this._demoSessionKey);
      if (saved) {
        const user = JSON.parse(saved);
        this._handleUserChanged(user);
      } else {
        this._handleUserChanged(null);
      }
    } catch {
      this._handleUserChanged(null);
    }
  },

  _seedDemoUsersIfEmpty() {
    try {
      const existing = localStorage.getItem(this._demoUsersKey);
      if (!existing) {
        const now = new Date();
        const pastDate = (daysAgo) => new Date(now.getTime() - daysAgo * 86400000).toISOString();
        const demoUsers = [
          {
            uid: 'demo_user_1',
            email: 'admin@ardusim.app',
            displayName: 'Project Owner (Admin)',
            photoURL: '',
            role: 'admin',
            createdAt: pastDate(30),
            lastLoginAt: pastDate(0),
            lastActiveAt: pastDate(0),
            loginCount: 42,
            simulationsRun: 184,
            platform: 'Win32'
          },
          {
            uid: 'demo_user_2',
            email: 'alex.maker@example.com',
            displayName: 'Alex Maker',
            photoURL: '',
            role: 'member',
            createdAt: pastDate(14),
            lastLoginAt: pastDate(1),
            lastActiveAt: pastDate(1),
            loginCount: 15,
            simulationsRun: 67,
            platform: 'MacIntel'
          },
          {
            uid: 'demo_user_3',
            email: 'circuit.fan@gmail.com',
            displayName: 'Circuit Fan',
            photoURL: '',
            role: 'member',
            createdAt: pastDate(3),
            lastLoginAt: pastDate(2),
            lastActiveAt: pastDate(2),
            loginCount: 4,
            simulationsRun: 19,
            platform: 'Linux x86_64'
          }
        ];
        localStorage.setItem(this._demoUsersKey, JSON.stringify(demoUsers));
      }
    } catch (e) {
      console.warn('[AuthManager] Demo seeding error:', e);
    }
  },

  /* ───────────────────────────────────────────────────────────
     AUTH STATE & USER HANDLING
     ─────────────────────────────────────────────────────────── */
  _handleUserChanged(user) {
    this._currentUser = user;
    this._updateHeaderUI(user);

    const gate = document.getElementById('login-gate');
    const isGuest = typeof window !== 'undefined' && window.sessionStorage?.getItem('ardusim_guest_mode') === 'true';

    if (user) {
      if (gate) gate.classList.add('hidden');
      this._syncUserActivity(user);
      if (window.StorageManager?.syncWithCloud) {
        window.StorageManager.syncWithCloud();
      }
    } else if (isGuest) {
      if (gate) gate.classList.add('hidden');
    } else {
      if (gate) gate.classList.remove('hidden');
    }

    if (window.app?._renderSavedProjects) {
      window.app._renderSavedProjects();
    }

    this._notifyListeners(user);
  },

  onAuthStateChanged(callback) {
    if (typeof callback === 'function') {
      this._authListeners.push(callback);
      // Immediately invoke with current state
      callback(this._currentUser);
    }
  },

  _notifyListeners(user) {
    this._authListeners.forEach((fn) => {
      try { fn(user); } catch (e) { console.error(e); }
    });
  },

  get currentUser() {
    return this._currentUser;
  },

  getCurrentUser() {
    return this._currentUser;
  },

  isDemoMode() {
    return this._isDemoMode;
  },

  isAdmin(user = this._currentUser) {
    if (!user) return false;
    const email = (user.email || '').toLowerCase().trim();
    if (!email) return false;

    // In demo mode without configured keys, allow the user to view the directory demo
    if (this._isDemoMode) {
      if (user.role === 'admin') return true;
      if (email.startsWith('admin@')) return true;
      return true; // allow preview in demo mode
    }

    const adminEmails = (window.ADMIN_EMAILS || []).map((e) => String(e).toLowerCase().trim());
    if (adminEmails.includes(email)) return true;
    if (user.role === 'admin') return true;
    return false;
  },

  /* ───────────────────────────────────────────────────────────
     FIREBASE & DEMO AUTH ACTIONS
     ─────────────────────────────────────────────────────────── */
  async signUp(email, password, displayName) {
    const cleanEmail = (email || '').trim().toLowerCase();
    const cleanName = (displayName || '').trim() || cleanEmail.split('@')[0];

    if (!cleanEmail || !cleanEmail.includes('@')) {
      throw new Error('Please enter a valid email address.');
    }
    if (!password || password.length < 6) {
      throw new Error('Password must be at least 6 characters long.');
    }

    if (this._isDemoMode) {
      return this._demoSignUp(cleanEmail, password, cleanName);
    }

    // Real Firebase Auth
    const cred = await this._auth.createUserWithEmailAndPassword(cleanEmail, password);
    const user = cred.user;
    if (cleanName && user.updateProfile) {
      await user.updateProfile({ displayName: cleanName });
    }
    await this._syncUserActivity(user, true, cleanName);
    return user;
  },

  async signIn(email, password) {
    const cleanEmail = (email || '').trim().toLowerCase();
    if (!cleanEmail || !password) {
      throw new Error('Please enter both email and password.');
    }

    if (this._isDemoMode) {
      return this._demoSignIn(cleanEmail, password);
    }

    // Real Firebase Auth
    const cred = await this._auth.signInWithEmailAndPassword(cleanEmail, password);
    const user = cred.user;
    await this._syncUserActivity(user, false);
    return user;
  },

  async signInWithGoogle() {
    if (this._isDemoMode) {
      return this._demoGoogleSignIn();
    }

    const provider = new window.firebase.auth.GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    const cred = await this._auth.signInWithPopup(provider);
    const user = cred.user;
    await this._syncUserActivity(user, false);
    return user;
  },

  async signOut() {
    try { window.sessionStorage?.removeItem('ardusim_guest_mode'); } catch (_) {}
    if (this._isDemoMode) {
      localStorage.removeItem(this._demoSessionKey);
      this._handleUserChanged(null);
      this._showToast('Signed out successfully.', 'info');
      return;
    }

    if (this._auth) {
      await this._auth.signOut();
      this._handleUserChanged(null);
      this._showToast('Signed out successfully.', 'info');
    }
  },

  async sendPasswordReset(email) {
    const cleanEmail = (email || '').trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      throw new Error('Please enter a valid email address.');
    }

    if (this._isDemoMode) {
      await new Promise((r) => setTimeout(r, 600));
      this._showToast(`Password reset link sent to ${cleanEmail} (Demo simulation).`, 'success');
      return;
    }

    await this._auth.sendPasswordResetEmail(cleanEmail);
    this._showToast(`Password reset link sent to ${cleanEmail}. Please check your inbox.`, 'success');
  },

  /* ───────────────────────────────────────────────────────────
     DEMO MODE HANDLERS
     ─────────────────────────────────────────────────────────── */
  _demoSignUp(email, password, displayName) {
    const users = this._getDemoUsers();
    if (users.some((u) => u.email.toLowerCase() === email.toLowerCase())) {
      throw new Error('An account with this email already exists.');
    }

    const newUser = {
      uid: 'user_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      email,
      displayName: displayName || email.split('@')[0],
      photoURL: '',
      role: (window.ADMIN_EMAILS || []).includes(email) ? 'admin' : 'member',
      createdAt: new Date().toISOString(),
      lastLoginAt: new Date().toISOString(),
      lastActiveAt: new Date().toISOString(),
      loginCount: 1,
      simulationsRun: 0,
      platform: navigator.platform || 'Browser'
    };

    users.unshift(newUser);
    localStorage.setItem(this._demoUsersKey, JSON.stringify(users));
    localStorage.setItem(this._demoSessionKey, JSON.stringify(newUser));
    this._handleUserChanged(newUser);
    return newUser;
  },

  _demoSignIn(email, _password) {
    const users = this._getDemoUsers();
    let user = users.find((u) => u.email.toLowerCase() === email.toLowerCase());

    if (!user) {
      // Auto-create for convenience in demo mode
      user = {
        uid: 'user_' + Date.now().toString(36),
        email,
        displayName: email.split('@')[0],
        photoURL: '',
        role: (window.ADMIN_EMAILS || []).includes(email) ? 'admin' : 'member',
        createdAt: new Date().toISOString(),
        lastLoginAt: new Date().toISOString(),
        lastActiveAt: new Date().toISOString(),
        loginCount: 1,
        simulationsRun: 0,
        platform: navigator.platform || 'Browser'
      };
      users.unshift(user);
    } else {
      user.lastLoginAt = new Date().toISOString();
      user.lastActiveAt = new Date().toISOString();
      user.loginCount = (user.loginCount || 1) + 1;
    }

    localStorage.setItem(this._demoUsersKey, JSON.stringify(users));
    localStorage.setItem(this._demoSessionKey, JSON.stringify(user));
    this._handleUserChanged(user);
    return user;
  },

  _demoGoogleSignIn() {
    const demoEmail = 'google.user@example.com';
    const users = this._getDemoUsers();
    let user = users.find((u) => u.email === demoEmail);

    if (!user) {
      user = {
        uid: 'google_user_' + Date.now().toString(36),
        email: demoEmail,
        displayName: 'Google User',
        photoURL: '',
        role: 'member',
        createdAt: new Date().toISOString(),
        lastLoginAt: new Date().toISOString(),
        lastActiveAt: new Date().toISOString(),
        loginCount: 1,
        simulationsRun: 0,
        platform: navigator.platform || 'Browser'
      };
      users.unshift(user);
    } else {
      user.lastLoginAt = new Date().toISOString();
      user.lastActiveAt = new Date().toISOString();
      user.loginCount = (user.loginCount || 1) + 1;
    }

    localStorage.setItem(this._demoUsersKey, JSON.stringify(users));
    localStorage.setItem(this._demoSessionKey, JSON.stringify(user));
    this._handleUserChanged(user);
    return user;
  },

  _getDemoUsers() {
    try {
      const data = localStorage.getItem(this._demoUsersKey);
      return data ? JSON.parse(data) : [];
    } catch {
      return [];
    }
  },

  /* ───────────────────────────────────────────────────────────
     ACTIVITY & FIRESTORE SYNCHRONIZATION
     ─────────────────────────────────────────────────────────── */
  async _syncUserActivity(user, _isNew = false, explicitName = '') {
    if (!user || !user.uid) return;

    if (this._isDemoMode) {
      const users = this._getDemoUsers();
      const idx = users.findIndex((u) => u.uid === user.uid);
      if (idx >= 0) {
        users[idx].lastActiveAt = new Date().toISOString();
        localStorage.setItem(this._demoUsersKey, JSON.stringify(users));
      }
      return;
    }

    if (!this._db) return;

    try {
      const userRef = this._db.collection('users').doc(user.uid);
      const doc = await userRef.get();

      const email = user.email || '';
      const displayName = explicitName || user.displayName || email.split('@')[0] || 'User';
      const role = (window.ADMIN_EMAILS || []).includes(email.toLowerCase()) ? 'admin' : 'member';

      if (!doc.exists) {
        await userRef.set({
          uid: user.uid,
          email,
          displayName,
          photoURL: user.photoURL || '',
          role,
          createdAt: window.firebase.firestore.FieldValue.serverTimestamp(),
          lastLoginAt: window.firebase.firestore.FieldValue.serverTimestamp(),
          lastActiveAt: window.firebase.firestore.FieldValue.serverTimestamp(),
          loginCount: 1,
          simulationsRun: 0,
          platform: navigator.platform || 'Browser'
        });
      } else {
        const updateData = {
          lastActiveAt: window.firebase.firestore.FieldValue.serverTimestamp(),
          lastLoginAt: window.firebase.firestore.FieldValue.serverTimestamp(),
          loginCount: window.firebase.firestore.FieldValue.increment(1)
        };
        if (displayName && !doc.data().displayName) {
          updateData.displayName = displayName;
        }
        if (role === 'admin' && doc.data().role !== 'admin') {
          updateData.role = 'admin';
        }
        await userRef.update(updateData);
      }
    } catch (err) {
      console.warn('[AuthManager] Firestore user sync notice:', err);
    }
  },

  /**
   * Increment activity counters (e.g. simulation runs, project saves)
   */
  async recordActivity(type = 'simulation_run') {
    if (!this._currentUser) return;

    if (this._isDemoMode) {
      const users = this._getDemoUsers();
      const user = users.find((u) => u.uid === this._currentUser.uid);
      if (user) {
        user.lastActiveAt = new Date().toISOString();
        if (type === 'simulation_run') {
          user.simulationsRun = (user.simulationsRun || 0) + 1;
        }
        localStorage.setItem(this._demoUsersKey, JSON.stringify(users));
      }
      return;
    }

    if (!this._db || !this._currentUser.uid) return;

    try {
      const userRef = this._db.collection('users').doc(this._currentUser.uid);
      const updateData = {
        lastActiveAt: window.firebase.firestore.FieldValue.serverTimestamp()
      };
      if (type === 'simulation_run') {
        updateData.simulationsRun = window.firebase.firestore.FieldValue.increment(1);
      }
      await userRef.update(updateData);
    } catch {
      // Non-blocking background update
    }
  },

  /* ───────────────────────────────────────────────────────────
     CLOUD PROJECT STORAGE (FIRESTORE)
     ─────────────────────────────────────────────────────────── */
  async saveUserProject(project) {
    if (!project || !project.id) return false;
    if (this._isDemoMode || !this._currentUser || !this._currentUser.uid || !this._db) {
      return false;
    }
    try {
      const projRef = this._db
        .collection('users')
        .doc(this._currentUser.uid)
        .collection('projects')
        .doc(project.id);

      const circuitStr = typeof project.circuit === 'string'
        ? project.circuit
        : JSON.stringify(project.circuit || {});
      const filesStr = typeof project.files === 'string'
        ? project.files
        : JSON.stringify(project.files || {});

      const payload = {
        id: project.id,
        name: project.name || 'Untitled Project',
        version: project.version || '2.0',
        savedAt: project.savedAt || new Date().toISOString(),
        circuit: circuitStr,
        files: filesStr,
        board2Code: project.board2Code || '',
        updatedAt: window.firebase.firestore.FieldValue.serverTimestamp()
      };
      await projRef.set(payload, { merge: true });
      return true;
    } catch (err) {
      console.warn('[AuthManager] Cloud project save notice:', err);
      return false;
    }
  },

  async deleteUserProject(id) {
    if (!id) return false;
    if (this._isDemoMode || !this._currentUser || !this._currentUser.uid || !this._db) {
      return false;
    }
    try {
      await this._db
        .collection('users')
        .doc(this._currentUser.uid)
        .collection('projects')
        .doc(id)
        .delete();
      return true;
    } catch (err) {
      console.warn('[AuthManager] Cloud project delete notice:', err);
      return false;
    }
  },

  async fetchUserProjects() {
    if (this._isDemoMode || !this._currentUser || !this._currentUser.uid || !this._db) {
      return [];
    }
    try {
      let snap;
      try {
        snap = await this._db
          .collection('users')
          .doc(this._currentUser.uid)
          .collection('projects')
          .orderBy('savedAt', 'desc')
          .get();
      } catch (orderErr) {
        // Fallback without orderBy if order index isn't ready
        snap = await this._db
          .collection('users')
          .doc(this._currentUser.uid)
          .collection('projects')
          .get();
      }

      const projects = [];
      snap.forEach((doc) => {
        const d = doc.data();
        let circuit = {};
        try {
          circuit = typeof d.circuit === 'string' ? JSON.parse(d.circuit) : (d.circuit || {});
          if (typeof circuit === 'string') circuit = JSON.parse(circuit);
        } catch (_) {}
        let files = {};
        try {
          files = typeof d.files === 'string' ? JSON.parse(d.files) : (d.files || {});
          if (typeof files === 'string') files = JSON.parse(files);
        } catch (_) {}
        projects.push({
          id: d.id,
          name: d.name || 'Untitled Project',
          version: d.version || '2.0',
          savedAt: d.savedAt || new Date().toISOString(),
          circuit,
          files,
          board2Code: d.board2Code || '',
          isCloud: true
        });
      });
      // Ensure strictly sorted descending by savedAt
      projects.sort((a, b) => new Date(b.savedAt || 0) - new Date(a.savedAt || 0));
      return projects;
    } catch (err) {
      console.warn('[AuthManager] Fetch user projects notice:', err);
      return [];
    }
  },

  /* ───────────────────────────────────────────────────────────
     LOGIN GATE (GMAIL-STYLE FULLSCREEN WALL)
     ─────────────────────────────────────────────────────────── */
  _bindLoginGateEvents() {
    const btnGoogle = document.getElementById('gate-btn-google');
    const tabSignIn = document.getElementById('gate-tab-signin');
    const tabSignUp = document.getElementById('gate-tab-signup');
    const formSignIn = document.getElementById('gate-form-signin');
    const formSignUp = document.getElementById('gate-form-signup');
    const btnGuest = document.getElementById('gate-btn-guest');
    const errBox = document.getElementById('gate-error-box');

    const showGateError = (msg) => {
      if (errBox) {
        errBox.textContent = msg;
        errBox.classList.remove('hidden');
      }
    };
    const clearGateError = () => {
      if (errBox) {
        errBox.textContent = '';
        errBox.classList.add('hidden');
      }
    };

    if (btnGoogle) {
      btnGoogle.addEventListener('click', async () => {
        clearGateError();
        try {
          await this.signInWithGoogle();
        } catch (err) {
          showGateError(err.message || 'Google sign-in failed');
        }
      });
    }

    if (tabSignIn && tabSignUp && formSignIn && formSignUp) {
      tabSignIn.addEventListener('click', () => {
        clearGateError();
        tabSignIn.classList.add('active');
        tabSignUp.classList.remove('active');
        formSignIn.classList.remove('hidden');
        formSignUp.classList.add('hidden');
      });
      tabSignUp.addEventListener('click', () => {
        clearGateError();
        tabSignUp.classList.add('active');
        tabSignIn.classList.remove('active');
        formSignUp.classList.remove('hidden');
        formSignIn.classList.add('hidden');
      });
    }

    if (formSignIn) {
      formSignIn.addEventListener('submit', async (e) => {
        e.preventDefault();
        clearGateError();
        const email = document.getElementById('gate-signin-email')?.value?.trim();
        const pass = document.getElementById('gate-signin-pass')?.value;
        const btnSubmit = document.getElementById('gate-btn-submit-signin');
        this._setAuthLoading(btnSubmit, true);
        try {
          await this.signIn(email, pass);
        } catch (err) {
          showGateError(err.message || 'Failed to sign in');
        } finally {
          this._setAuthLoading(btnSubmit, false);
        }
      });
    }

    if (formSignUp) {
      formSignUp.addEventListener('submit', async (e) => {
        e.preventDefault();
        clearGateError();
        const name = document.getElementById('gate-signup-name')?.value?.trim();
        const email = document.getElementById('gate-signup-email')?.value?.trim();
        const pass = document.getElementById('gate-signup-pass')?.value;
        const btnSubmit = document.getElementById('gate-btn-submit-signup');
        this._setAuthLoading(btnSubmit, true);
        try {
          await this.signUp(email, pass, name);
        } catch (err) {
          showGateError(err.message || 'Failed to create account');
        } finally {
          this._setAuthLoading(btnSubmit, false);
        }
      });
    }

    if (btnGuest) {
      btnGuest.addEventListener('click', () => {
        try { window.sessionStorage?.setItem('ardusim_guest_mode', 'true'); } catch (_) {}
        const gate = document.getElementById('login-gate');
        if (gate) gate.classList.add('hidden');
        this._showToast('Entered as Guest. Sign in anytime to sync circuits to the Cloud.', 'info');
      });
    }
  },

  /* ───────────────────────────────────────────────────────────
     FETCH USERS DIRECTORY ("Who is using my project")
     ─────────────────────────────────────────────────────────── */
  async fetchUsersList() {
    if (this._isDemoMode) {
      return this._getDemoUsers();
    }

    if (!this._db) {
      throw new Error('Firestore is not initialized.');
    }

    try {
      const snapshot = await this._db.collection('users').orderBy('lastActiveAt', 'desc').limit(200).get();
      const users = [];
      snapshot.forEach((doc) => {
        const data = doc.data();
        users.push({
          uid: doc.id,
          email: data.email || 'Anonymous',
          displayName: data.displayName || data.email?.split('@')[0] || 'User',
          photoURL: data.photoURL || '',
          role: data.role || 'member',
          createdAt: data.createdAt?.toDate ? data.createdAt.toDate().toISOString() : data.createdAt || '',
          lastLoginAt: data.lastLoginAt?.toDate ? data.lastLoginAt.toDate().toISOString() : data.lastLoginAt || '',
          lastActiveAt: data.lastActiveAt?.toDate ? data.lastActiveAt.toDate().toISOString() : data.lastActiveAt || '',
          loginCount: data.loginCount || 1,
          simulationsRun: data.simulationsRun || 0,
          platform: data.platform || 'Browser'
        });
      });
      this._usersCache = users;
      return users;
    } catch (err) {
      console.error('[AuthManager] Error fetching users from Firestore:', err);
      throw err;
    }
  },

  /* ───────────────────────────────────────────────────────────
     HEADER UI BINDINGS
     ─────────────────────────────────────────────────────────── */
  _bindHeaderEvents() {
    const btnOpenAuth = document.getElementById('btn-auth-open');
    if (btnOpenAuth) {
      btnOpenAuth.addEventListener('click', () => {
        this.openAuthModal('signin');
      });
    }

    const btnProfile = document.getElementById('btn-user-profile');
    const userDropdown = document.getElementById('dd-user');
    if (btnProfile && userDropdown) {
      btnProfile.addEventListener('click', (e) => {
        e.stopPropagation();
        const isOpen = userDropdown.classList.contains('open');
        this._closeAllDropdowns();
        if (!isOpen) {
          const menu = userDropdown.querySelector('.hdr-dropdown-menu');
          const rect = btnProfile.getBoundingClientRect();
          if (menu && rect) {
            menu.style.top = `${rect.bottom + 6}px`;
            menu.style.left = 'auto';
            menu.style.right = `${Math.max(6, window.innerWidth - rect.right)}px`;
          }
          userDropdown.classList.add('open');
          btnProfile.setAttribute('aria-expanded', 'true');
        }
      });
    }

    document.addEventListener('click', (e) => {
      if (userDropdown && !userDropdown.contains(e.target)) {
        userDropdown.classList.remove('open');
        btnProfile?.setAttribute('aria-expanded', 'false');
        const menu = userDropdown.querySelector('.hdr-dropdown-menu');
        if (menu) {
          menu.style.top = '';
          menu.style.left = '';
          menu.style.right = '';
        }
      }
    });

    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      window.addEventListener('resize', () => {
        if (userDropdown && userDropdown.classList.contains('open') && btnProfile) {
          const menu = userDropdown.querySelector('.hdr-dropdown-menu');
          const rect = btnProfile.getBoundingClientRect();
          if (menu && rect) {
            menu.style.top = `${rect.bottom + 6}px`;
            menu.style.left = 'auto';
            menu.style.right = `${Math.max(6, window.innerWidth - rect.right)}px`;
          }
        }
      });
    }

    const btnSignOut = document.getElementById('btn-auth-signout');
    if (btnSignOut) {
      btnSignOut.addEventListener('click', () => {
        this.signOut();
      });
    }

    const btnOpenAdmin = document.getElementById('btn-open-admin');
    if (btnOpenAdmin) {
      btnOpenAdmin.addEventListener('click', () => {
        userDropdown?.classList.remove('open');
        this.openAdminModal();
      });
    }
  },

  _closeAllDropdowns() {
    document.querySelectorAll('.hdr-dropdown.open').forEach((dd) => {
      dd.classList.remove('open');
      const trigger = dd.querySelector('.hdr-dropdown-trigger, .hdr-user-btn');
      trigger?.setAttribute('aria-expanded', 'false');
      const menu = dd.querySelector('.hdr-dropdown-menu');
      if (menu) {
        menu.style.top = '';
        menu.style.left = '';
        menu.style.right = '';
      }
    });
  },

  _updateHeaderUI(user) {
    const btnOpen = document.getElementById('btn-auth-open');
    const ddUser = document.getElementById('dd-user');
    const avatarEl = document.getElementById('hdr-user-avatar');
    const nameEl = document.getElementById('hdr-user-name');
    const menuName = document.getElementById('user-menu-name');
    const menuEmail = document.getElementById('user-menu-email');
    const menuRole = document.getElementById('user-menu-role');
    const btnAdmin = document.getElementById('btn-open-admin');
    const mobAvatar = document.getElementById('mob-user-avatar');
    const mobName = document.getElementById('mob-user-name');
    const mobEmail = document.getElementById('mob-user-email');
    const mobBadge = document.getElementById('mob-account-badge');
    const mobBtnAuth = document.getElementById('mob-btn-auth');
    const mobBtnAdmin = document.getElementById('mob-btn-admin');

    if (!user) {
      btnOpen?.classList.remove('hidden');
      if (ddUser) {
        ddUser.classList.add('hidden');
        ddUser.classList.remove('open');
        const menu = ddUser.querySelector('.hdr-dropdown-menu');
        if (menu) {
          menu.style.top = '';
          menu.style.left = '';
          menu.style.right = '';
        }
      }
      if (mobAvatar) { mobAvatar.textContent = '?'; mobAvatar.innerHTML = '?'; }
      if (mobName) mobName.textContent = 'Guest';
      if (mobEmail) mobEmail.textContent = 'Sign in to save and sync projects';
      if (mobBadge) { mobBadge.textContent = 'Guest'; mobBadge.classList.remove('role-admin'); }
      if (mobBtnAuth) {
        mobBtnAuth.textContent = 'Sign In';
        mobBtnAuth.classList.remove('mob-btn-signout');
      }
      if (mobBtnAdmin) mobBtnAdmin.classList.add('hidden');
      return;
    }

    btnOpen?.classList.add('hidden');
    ddUser?.classList.remove('hidden');

    const displayName = user.displayName || user.email?.split('@')[0] || 'User';
    const email = user.email || '';
    const initial = displayName.charAt(0).toUpperCase();

    if (avatarEl) {
      if (user.photoURL) {
        avatarEl.innerHTML = `<img src="${this._esc(user.photoURL)}" alt="${this._esc(displayName)}" class="user-avatar-img">`;
      } else {
        avatarEl.textContent = initial;
      }
    }

    if (mobAvatar) {
      if (user.photoURL) {
        mobAvatar.innerHTML = `<img src="${this._esc(user.photoURL)}" alt="${this._esc(displayName)}" class="user-avatar-img">`;
      } else {
        mobAvatar.textContent = initial;
      }
    }

    if (nameEl) nameEl.textContent = displayName;
    if (menuName) menuName.textContent = displayName;
    if (menuEmail) menuEmail.textContent = email;
    if (mobName) mobName.textContent = displayName;
    if (mobEmail) mobEmail.textContent = email;

    const isAdmin = this.isAdmin(user);
    if (menuRole) {
      menuRole.textContent = isAdmin ? 'Admin' : 'Member';
      menuRole.classList.toggle('role-admin', isAdmin);
    }
    if (mobBadge) {
      mobBadge.textContent = isAdmin ? 'Admin' : 'Member';
      mobBadge.classList.toggle('role-admin', isAdmin);
    }

    if (mobBtnAuth) {
      mobBtnAuth.textContent = 'Sign Out';
      mobBtnAuth.classList.add('mob-btn-signout');
    }
    if (mobBtnAdmin) mobBtnAdmin.classList.toggle('hidden', !isAdmin);

    if (btnAdmin) {
      btnAdmin.classList.toggle('hidden', !isAdmin);
    }
  },

  /* ───────────────────────────────────────────────────────────
     AUTH MODAL CONTROLLER
     ─────────────────────────────────────────────────────────── */
  _bindAuthModalEvents() {
    const tabSignIn = document.getElementById('auth-tab-signin');
    const tabSignUp = document.getElementById('auth-tab-signup');
    const formSignIn = document.getElementById('auth-form-signin');
    const formSignUp = document.getElementById('auth-form-signup');
    const formForgot = document.getElementById('auth-form-forgot');
    const linkForgot = document.getElementById('link-forgot-password');
    const linkBackToSignIn = document.getElementById('link-back-to-signin');

    tabSignIn?.addEventListener('click', () => this.switchAuthTab('signin'));
    tabSignUp?.addEventListener('click', () => this.switchAuthTab('signup'));

    linkForgot?.addEventListener('click', (e) => {
      e.preventDefault();
      this.switchAuthTab('forgot');
    });

    linkBackToSignIn?.addEventListener('click', (e) => {
      e.preventDefault();
      this.switchAuthTab('signin');
    });

    // Handle Sign In submit
    formSignIn?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const email = document.getElementById('signin-email')?.value;
      const pass = document.getElementById('signin-password')?.value;
      const btn = document.getElementById('btn-submit-signin');
      this._setAuthLoading(btn, true);
      this._clearAuthError();

      try {
        await this.signIn(email, pass);
        this.closeModal('modal-auth');
        this._showToast(`Welcome back, ${this._currentUser.displayName || email}!`, 'success');
      } catch (err) {
        this._showAuthError(err.message || 'Login failed. Please check your credentials.');
      } finally {
        this._setAuthLoading(btn, false);
      }
    });

    // Handle Sign Up submit
    formSignUp?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const name = document.getElementById('signup-name')?.value;
      const email = document.getElementById('signup-email')?.value;
      const pass = document.getElementById('signup-password')?.value;
      const passConfirm = document.getElementById('signup-confirm-password')?.value;
      const btn = document.getElementById('btn-submit-signup');

      if (pass !== passConfirm) {
        this._showAuthError('Passwords do not match.');
        return;
      }

      this._setAuthLoading(btn, true);
      this._clearAuthError();

      try {
        await this.signUp(email, pass, name);
        this.closeModal('modal-auth');
        this._showToast('Account created successfully! Welcome to ArduSim.', 'success');
      } catch (err) {
        this._showAuthError(err.message || 'Sign up failed.');
      } finally {
        this._setAuthLoading(btn, false);
      }
    });

    // Handle Forgot Password submit
    formForgot?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const email = document.getElementById('forgot-email')?.value;
      const btn = document.getElementById('btn-submit-forgot');
      this._setAuthLoading(btn, true);
      this._clearAuthError();

      try {
        await this.sendPasswordReset(email);
        this.switchAuthTab('signin');
      } catch (err) {
        this._showAuthError(err.message || 'Could not send reset link.');
      } finally {
        this._setAuthLoading(btn, false);
      }
    });

    // Google Sign-In buttons
    document.querySelectorAll('.btn-google-auth').forEach((btn) => {
      btn.addEventListener('click', async () => {
        this._setAuthLoading(btn, true);
        this._clearAuthError();
        try {
          await this.signInWithGoogle();
          this.closeModal('modal-auth');
          this._showToast(`Signed in as ${this._currentUser.displayName || this._currentUser.email}!`, 'success');
        } catch (err) {
          this._showAuthError(err.message || 'Google Sign-In failed.');
        } finally {
          this._setAuthLoading(btn, false);
        }
      });
    });

    // Close buttons for modals
    document.querySelectorAll('[data-close-modal]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const modalId = btn.getAttribute('data-close-modal');
        if (modalId) this.closeModal(modalId);
      });
    });
  },

  openAuthModal(tab = 'signin') {
    this.switchAuthTab(tab);
    this._clearAuthError();
    this._updateFirebaseNotice();
    this.showModal('modal-auth');
  },

  switchAuthTab(tab) {
    const tabSignIn = document.getElementById('auth-tab-signin');
    const tabSignUp = document.getElementById('auth-tab-signup');
    const formSignIn = document.getElementById('auth-form-signin');
    const formSignUp = document.getElementById('auth-form-signup');
    const formForgot = document.getElementById('auth-form-forgot');
    const authTabs = document.getElementById('auth-modal-tabs');

    this._clearAuthError();

    if (tab === 'signin') {
      authTabs?.classList.remove('hidden');
      tabSignIn?.classList.add('active');
      tabSignUp?.classList.remove('active');
      formSignIn?.classList.remove('hidden');
      formSignUp?.classList.add('hidden');
      formForgot?.classList.add('hidden');
    } else if (tab === 'signup') {
      authTabs?.classList.remove('hidden');
      tabSignIn?.classList.remove('active');
      tabSignUp?.classList.add('active');
      formSignIn?.classList.add('hidden');
      formSignUp?.classList.remove('hidden');
      formForgot?.classList.add('hidden');
    } else if (tab === 'forgot') {
      authTabs?.classList.add('hidden');
      formSignIn?.classList.add('hidden');
      formSignUp?.classList.add('hidden');
      formForgot?.classList.remove('hidden');
    }
  },

  _updateFirebaseNotice() {
    const notice = document.getElementById('auth-demo-notice');
    if (!notice) return;
    if (this._isDemoMode) {
      notice.classList.remove('hidden');
    } else {
      notice.classList.add('hidden');
    }
  },

  _showAuthError(msg) {
    const errBox = document.getElementById('auth-error-box');
    if (errBox) {
      errBox.textContent = msg;
      errBox.classList.remove('hidden');
    }
  },

  _clearAuthError() {
    const errBox = document.getElementById('auth-error-box');
    if (errBox) {
      errBox.textContent = '';
      errBox.classList.add('hidden');
    }
  },

  _setAuthLoading(button, isLoading) {
    if (!button) return;
    if (isLoading) {
      button.dataset.originalHtml = button.innerHTML;
      button.disabled = true;
      button.innerHTML = '<span class="auth-spinner"></span> Please wait…';
    } else {
      button.disabled = false;
      if (button.dataset.originalHtml) {
        button.innerHTML = button.dataset.originalHtml;
      }
    }
  },

  /* ───────────────────────────────────────────────────────────
     ADMIN MODAL: "VIEW WHO ARE USING MY PROJECT"
     ─────────────────────────────────────────────────────────── */
  _bindAdminModalEvents() {
    const searchInput = document.getElementById('admin-users-search');
    searchInput?.addEventListener('input', () => {
      this._renderUsersTable(this._usersCache, searchInput.value);
    });

    const btnRefresh = document.getElementById('btn-admin-refresh');
    btnRefresh?.addEventListener('click', async () => {
      await this.refreshAdminUsers();
    });

    const btnExport = document.getElementById('btn-admin-export-csv');
    btnExport?.addEventListener('click', () => {
      this.exportUsersCsv();
    });
  },

  async openAdminModal() {
    this.showModal('modal-admin-users');
    await this.refreshAdminUsers();
  },

  async refreshAdminUsers() {
    const loadingEl = document.getElementById('admin-users-loading');
    const tableEl = document.getElementById('admin-users-table');
    const errorEl = document.getElementById('admin-users-error');

    loadingEl?.classList.remove('hidden');
    tableEl?.classList.add('hidden');
    errorEl?.classList.add('hidden');

    try {
      const users = await this.fetchUsersList();
      this._usersCache = users;
      this._renderAdminMetrics(users);
      this._renderUsersTable(users);
      loadingEl?.classList.add('hidden');
      tableEl?.classList.remove('hidden');
    } catch (err) {
      loadingEl?.classList.add('hidden');
      if (errorEl) {
        errorEl.textContent = 'Could not load users: ' + (err.message || 'Permission denied.');
        errorEl.classList.remove('hidden');
      }
    }
  },

  _renderAdminMetrics(users) {
    const totalEl = document.getElementById('metric-total-users');
    const activeTodayEl = document.getElementById('metric-active-today');
    const totalSimsEl = document.getElementById('metric-total-simulations');

    const total = users.length;
    const now = Date.now();
    const oneDayAgo = now - 24 * 3600 * 1000;

    let activeToday = 0;
    let totalSims = 0;

    users.forEach((u) => {
      const lastActiveTime = u.lastActiveAt ? new Date(u.lastActiveAt).getTime() : 0;
      if (lastActiveTime >= oneDayAgo) activeToday++;
      totalSims += (u.simulationsRun || 0);
    });

    if (totalEl) totalEl.textContent = String(total);
    if (activeTodayEl) activeTodayEl.textContent = String(activeToday);
    if (totalSimsEl) totalSimsEl.textContent = String(totalSims);
  },

  _renderUsersTable(users, query = '') {
    const tbody = document.getElementById('admin-users-tbody');
    const emptyEl = document.getElementById('admin-users-empty');
    if (!tbody) return;

    const q = (query || '').toLowerCase().trim();
    const filtered = q
      ? users.filter(
          (u) =>
            (u.email || '').toLowerCase().includes(q) ||
            (u.displayName || '').toLowerCase().includes(q) ||
            (u.platform || '').toLowerCase().includes(q)
        )
      : users;

    if (!filtered.length) {
      tbody.innerHTML = '';
      emptyEl?.classList.remove('hidden');
      return;
    }

    emptyEl?.classList.add('hidden');

    tbody.innerHTML = filtered
      .map((u) => {
        const name = this._esc(u.displayName || 'User');
        const email = this._esc(u.email || 'No email');
        const role = u.role === 'admin' ? '<span class="role-badge role-badge-admin">Admin</span>' : '<span class="role-badge">Member</span>';
        const initial = (name.charAt(0) || 'U').toUpperCase();
        const avatar = u.photoURL
          ? `<img src="${this._esc(u.photoURL)}" alt="${name}" class="tbl-avatar-img">`
          : `<div class="tbl-avatar-placeholder">${initial}</div>`;

        const joinedStr = u.createdAt ? this._formatDate(u.createdAt) : 'Unknown';
        const lastActiveStr = u.lastActiveAt ? this._formatTimeAgo(u.lastActiveAt) : 'Never';
        const logins = u.loginCount || 1;
        const sims = u.simulationsRun || 0;

        return `
          <tr>
            <td>
              <div class="tbl-user-cell">
                ${avatar}
                <div class="tbl-user-info">
                  <div class="tbl-user-name">${name} ${role}</div>
                  <div class="tbl-user-email">${email}</div>
                </div>
              </div>
            </td>
            <td><span class="tbl-date">${joinedStr}</span></td>
            <td><span class="tbl-last-active" title="${u.lastActiveAt}">${lastActiveStr}</span></td>
            <td>
              <div class="tbl-activity-stats">
                <span title="Total Logins">🔑 ${logins}</span>
                <span title="Simulations Run">⚡ ${sims}</span>
              </div>
            </td>
            <td><span class="tbl-platform-badge">${this._esc(u.platform || 'Web')}</span></td>
          </tr>
        `;
      })
      .join('');
  },

  exportUsersCsv() {
    const users = this._usersCache || [];
    if (!users.length) {
      this._showToast('No user data to export.', 'info');
      return;
    }

    const headers = ['UID', 'Name', 'Email', 'Role', 'Joined Date', 'Last Active', 'Login Count', 'Simulations Run', 'Platform'];
    const rows = users.map((u) => [
      `"${u.uid}"`,
      `"${(u.displayName || '').replace(/"/g, '""')}"`,
      `"${(u.email || '').replace(/"/g, '""')}"`,
      `"${u.role || 'member'}"`,
      `"${u.createdAt || ''}"`,
      `"${u.lastActiveAt || ''}"`,
      u.loginCount || 1,
      u.simulationsRun || 0,
      `"${(u.platform || '').replace(/"/g, '""')}"`
    ]);

    const csvContent = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `ardusim_registered_users_${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    this._showToast('Exported users to CSV.', 'success');
  },

  /* ───────────────────────────────────────────────────────────
     MODAL CONTROLS & HELPERS
     ─────────────────────────────────────────────────────────── */
  showModal(modalId) {
    const overlay = document.getElementById('modal-overlay');
    const modal = document.getElementById(modalId);
    if (!overlay || !modal) return;
    overlay.classList.remove('hidden');
    document.querySelectorAll('.modal').forEach((m) => m.classList.remove('active'));
    modal.classList.add('active');
  },

  closeModal(modalId) {
    const overlay = document.getElementById('modal-overlay');
    const modal = document.getElementById(modalId);
    if (modal) modal.classList.remove('active');
    // If no other modal is active, hide overlay
    const hasActive = document.querySelector('.modal.active');
    if (!hasActive && overlay) {
      overlay.classList.add('hidden');
    }
  },

  _showToast(msg, type = 'info') {
    if (window.StorageManager && typeof window.StorageManager.showToast === 'function') {
      window.StorageManager.showToast(msg, type);
    } else {
      console.log(`[Toast ${type}]: ${msg}`);
    }
  },

  _esc(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  },

  _formatDate(isoString) {
    try {
      const d = new Date(isoString);
      return d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
    } catch {
      return isoString;
    }
  },

  _formatTimeAgo(isoString) {
    try {
      const past = new Date(isoString).getTime();
      const diffSec = Math.floor((Date.now() - past) / 1000);
      if (diffSec < 60) return 'Just now';
      const diffMin = Math.floor(diffSec / 60);
      if (diffMin < 60) return `${diffMin}m ago`;
      const diffHr = Math.floor(diffMin / 60);
      if (diffHr < 24) return `${diffHr}h ago`;
      const diffDays = Math.floor(diffHr / 24);
      if (diffDays < 30) return `${diffDays}d ago`;
      return this._formatDate(isoString);
    } catch {
      return 'Recently';
    }
  }
};

// Expose globally
window.AuthManager = AuthManager;

// Auto-initialize when DOM is ready
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => AuthManager.init());
} else {
  AuthManager.init();
}
