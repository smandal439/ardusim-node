import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

const ROOT = path.resolve(__dirname, '..');

describe('AuthManager & Firebase Static Auth', () => {
  let context;

  beforeEach(() => {
    const store = {};
    const mockLocalStorage = {
      getItem(k) { return store[k] ?? null; },
      setItem(k, v) { store[k] = String(v); },
      removeItem(k) { delete store[k]; },
      clear() { Object.keys(store).forEach(k => delete store[k]); }
    };

    const mockDocument = {
      readyState: 'complete',
      getElementById() { return null; },
      querySelectorAll() { return []; },
      addEventListener() {}
    };

    const mockWindow = {
      localStorage: mockLocalStorage,
      document: mockDocument,
      navigator: { platform: 'TestOS', userAgent: 'Vitest' },
      ADMIN_EMAILS: ['admin@ardusim.app']
    };
    mockWindow.window = mockWindow;

    context = vm.createContext({
      window: mockWindow,
      document: mockDocument,
      localStorage: mockLocalStorage,
      navigator: mockWindow.navigator,
      console
    });

    const cfgCode = fs.readFileSync(path.join(ROOT, 'js', 'firebase-config.js'), 'utf8');
    vm.runInContext(cfgCode, context);

    const authCode = fs.readFileSync(path.join(ROOT, 'js', 'auth.js'), 'utf8');
    vm.runInContext(authCode, context);
  });

  it('detects whether Firebase credentials are configured', () => {
    const AuthManager = context.window.AuthManager;
    expect(AuthManager).toBeDefined();
    expect(typeof context.window.isFirebaseConfigured).toBe('function');
    expect(context.window.isFirebaseConfigured()).toBe(true);
  });

  it('allows registering a new user in demo mode', async () => {
    const AuthManager = context.window.AuthManager;
    const user = await AuthManager.signUp('student@school.edu', 'secret123', 'Student Jane');
    expect(user).toBeDefined();
    expect(user.email).toBe('student@school.edu');
    expect(user.displayName).toBe('Student Jane');
    expect(AuthManager.getCurrentUser().email).toBe('student@school.edu');
  });

  it('allows sign in and sign out', async () => {
    const AuthManager = context.window.AuthManager;
    await AuthManager.signIn('student@school.edu', 'secret123');
    expect(AuthManager.getCurrentUser()?.email).toBe('student@school.edu');
    expect(AuthManager.currentUser?.email).toBe('student@school.edu');

    await AuthManager.signOut();
    expect(AuthManager.getCurrentUser()).toBeNull();
    expect(AuthManager.currentUser).toBeNull();
  });

  it('allows Google 1-click sign in demo', async () => {
    const AuthManager = context.window.AuthManager;
    const user = await AuthManager.signInWithGoogle();
    expect(user).toBeDefined();
    expect(user.email).toBe('google.user@example.com');
  });

  it('identifies administrator accounts via ADMIN_EMAILS', () => {
    const AuthManager = context.window.AuthManager;
    const adminUser = { email: 'admin@ardusim.app', role: 'admin' };
    expect(AuthManager.isAdmin(adminUser)).toBe(true);
  });

  it('fetches registered users directory for admin viewing', async () => {
    const AuthManager = context.window.AuthManager;
    await AuthManager.signUp('newmaker@ardusim.app', 'pass123', 'New Maker');
    const users = await AuthManager.fetchUsersList();
    expect(Array.isArray(users)).toBe(true);
    expect(users.length).toBeGreaterThan(0);
    const found = users.find(u => u.email === 'newmaker@ardusim.app');
    expect(found).toBeDefined();
    expect(found.displayName).toBe('New Maker');
  });

  it('records simulation activity for the logged in user', async () => {
    const AuthManager = context.window.AuthManager;
    await AuthManager.signIn('maker@ardusim.app', 'pass123');
    await AuthManager.recordActivity('simulation_run');
    const users = await AuthManager.fetchUsersList();
    const maker = users.find(u => u.email === 'maker@ardusim.app');
    expect(maker.simulationsRun).toBeGreaterThanOrEqual(1);
  });

  it('verifies index.html contains the Auth and Admin modals & header buttons', () => {
    const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    expect(html).toContain('id="btn-auth-open"');
    expect(html).toContain('id="dd-user"');
    expect(html).toContain('id="btn-open-admin"');
    expect(html).toContain('id="modal-auth"');
    expect(html).toContain('id="modal-admin-users"');
    expect(html).toContain('id="login-gate"');
    expect(html).toContain('id="gate-btn-google"');
    expect(html).toContain('id="gate-btn-guest"');
    expect(html).toMatch(/src="js\/firebase-config\.js/);
    expect(html).toMatch(/src="js\/auth\.js/);
  });

  it('exposes cloud project storage methods on AuthManager', () => {
    const AuthManager = context.window.AuthManager;
    expect(typeof AuthManager.saveUserProject).toBe('function');
    expect(typeof AuthManager.deleteUserProject).toBe('function');
    expect(typeof AuthManager.fetchUserProjects).toBe('function');
  });

  it('isolates saved projects between different logged in users', () => {
    const storageCode = fs.readFileSync(path.join(ROOT, 'js', 'storage.js'), 'utf8');
    vm.runInContext(storageCode, context);
    const sm = context.window.StorageManager;
    const am = context.window.AuthManager;

    // Simulate User 1
    am._currentUser = { uid: 'user_1', email: 'user1@example.com' };
    sm.saveToLibrary({ 'sketch.ino': '// user 1 code' }, { components: [] }, 'User 1 Project');
    expect(sm.getSavedProjects().length).toBe(1);
    expect(sm.getSavedProjects()[0].name).toBe('User 1 Project');

    // Simulate User 2 (different account)
    am._currentUser = { uid: 'user_2', email: 'user2@example.com' };
    expect(sm.getSavedProjects().length).toBe(0); // User 1's project must NOT be visible to User 2!

    sm.saveToLibrary({ 'sketch.ino': '// user 2 code' }, { components: [] }, 'User 2 Project');
    expect(sm.getSavedProjects().length).toBe(1);
    expect(sm.getSavedProjects()[0].name).toBe('User 2 Project');

    // User 2 deletes their project
    const u2Id = sm.getSavedProjects()[0].id;
    sm.deleteSavedProject(u2Id);
    expect(sm.getSavedProjects().length).toBe(0);

    // Switch back to User 1 -> User 1's project is still there intact!
    am._currentUser = { uid: 'user_1', email: 'user1@example.com' };
    expect(sm.getSavedProjects().length).toBe(1);
    expect(sm.getSavedProjects()[0].name).toBe('User 1 Project');
  });

  it('allows a user logging in on a new device to retrieve projects saved on another device via syncWithCloud', async () => {
    const storageCode = fs.readFileSync(path.join(ROOT, 'js', 'storage.js'), 'utf8');
    vm.runInContext(storageCode, context);
    const sm = context.window.StorageManager;
    const am = context.window.AuthManager;

    am._currentUser = { uid: 'cross_dev_user', email: 'cross@example.com' };

    // Mock Firestore cloud return from Device 1
    const mockCloudProjects = [
      {
        id: 'proj_remote_1',
        name: 'Device 1 Smart Home',
        version: '2.0',
        savedAt: new Date().toISOString(),
        circuit: { components: [{ id: 'c1', type: 'led' }], wires: [] },
        files: { 'sketch.ino': '// Device 1 code' },
        board2Code: '',
        isCloud: true
      }
    ];

    am._isDemoMode = false;
    am.fetchUserProjects = async () => mockCloudProjects;
    am.saveUserProject = async () => true;

    // Device 2 initial state: empty local storage
    sm._setSavedProjects([]);
    expect(sm.getSavedProjects().length).toBe(0);

    // Run cloud sync as occurs automatically on login or opening saved projects
    await sm.syncWithCloud();

    // Verify Device 2 now sees the cloud project from Device 1
    const device2Projects = sm.getSavedProjects();
    expect(device2Projects.length).toBe(1);
    expect(device2Projects[0].id).toBe('proj_remote_1');
    expect(device2Projects[0].name).toBe('Device 1 Smart Home');
    expect(device2Projects[0].isCloud).toBe(true);
    expect(device2Projects[0].circuit.components.length).toBe(1);

    // Verify pruning: if cloud deleted the project, Device 2 prunes it on sync instead of resurrecting
    am.fetchUserProjects = async () => []; // deleted in cloud
    await sm.syncWithCloud();
    expect(sm.getSavedProjects().length).toBe(0);

    // Restore demo mode
    am._isDemoMode = true;
  });

  it('correctly updates mobile account button to Sign Out and signs out on mobile click', async () => {
    const AuthManager = context.window.AuthManager;

    const mockMobBtnAuth = {
      textContent: 'Sign In',
      classList: {
        classes: new Set(),
        add(cls) { this.classes.add(cls); },
        remove(cls) { this.classes.delete(cls); },
        contains(cls) { return this.classes.has(cls); }
      }
    };

    context.document.getElementById = (id) => {
      if (id === 'mob-btn-auth') return mockMobBtnAuth;
      return null;
    };

    // Sign in user
    await AuthManager.signIn('student@school.edu', 'secret123');
    expect(AuthManager.currentUser?.email).toBe('student@school.edu');
    expect(mockMobBtnAuth.textContent).toBe('Sign Out');
    expect(mockMobBtnAuth.classList.contains('mob-btn-signout')).toBe(true);

    // Verify mobile click behavior logic
    let signedOut = false;
    const clickHandler = () => {
      const user = AuthManager.currentUser || AuthManager.getCurrentUser?.();
      const isSignOut = !!user || mockMobBtnAuth.textContent.trim().toLowerCase() === 'sign out';
      if (isSignOut && AuthManager.signOut) {
        AuthManager.signOut();
        signedOut = true;
      }
    };

    clickHandler();
    expect(signedOut).toBe(true);
    expect(AuthManager.currentUser).toBeNull();
    expect(mockMobBtnAuth.textContent).toBe('Sign In');
    expect(mockMobBtnAuth.classList.contains('mob-btn-signout')).toBe(false);
  });
});
