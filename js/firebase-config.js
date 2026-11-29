/* ═══════════════════════════════════════════════════════════════
   firebase-config.js — Firebase Authentication & Firestore Config
   ═══════════════════════════════════════════════════════════════
   Instructions to connect your live Firebase project (GitHub Pages ready):
   1. Visit https://console.firebase.google.com/ and create a free project.
   2. In Project Settings, click 'Add Web App' (</>) and copy your credentials below.
   3. Under Authentication -> Sign-in method, enable:
      - Email / Password
      - Google (optional, 1-click login)
   4. Under Firestore Database, click 'Create database'.
   5. Add your own email into ADMIN_EMAILS below to access the User Directory modal.
   ═══════════════════════════════════════════════════════════════ */

'use strict';

window.FIREBASE_CONFIG = {
  apiKey: "AIzaSyDcPyGyTZrZRp1dWdy7qV-RGIFbUDgyi5k",
  authDomain: "ardusim-v2.firebaseapp.com",
  projectId: "ardusim-v2",
  storageBucket: "ardusim-v2.firebasestorage.app",
  messagingSenderId: "404214832820",
  appId: "1:404214832820:web:6f109134a12f0a64ce41e1",
  measurementId: "G-PEX7GFVXD4"
};



/**
 * List of administrator email addresses that are granted permission
 * to view the "Active Users & Activity" directory in ArduSim.
 */
window.ADMIN_EMAILS = [
  'smandal439@gmail.com'
];

/**
 * Check whether real Firebase project credentials have been configured.
 * @returns {boolean}
 */
window.isFirebaseConfigured = function() {
  const cfg = window.FIREBASE_CONFIG;
  return Boolean(
    cfg &&
    cfg.apiKey &&
    cfg.apiKey !== 'YOUR_API_KEY' &&
    !cfg.apiKey.includes('YOUR_') &&
    cfg.projectId &&
    cfg.projectId !== 'YOUR_PROJECT_ID' &&
    !cfg.projectId.includes('YOUR_')
  );
};
