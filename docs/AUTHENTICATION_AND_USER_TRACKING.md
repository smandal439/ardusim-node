# 🔐 ArduSim Authentication & User Tracking Guide

This guide explains how **Registration, Login, Logout**, and **User Activity Tracking** work in ArduSim when hosted statically on **GitHub Pages**, and how you (the project owner) can view everyone who is using your project.

---

## 🌟 How It Works on GitHub Pages

Because **GitHub Pages** is a static web hosting platform (it serves static HTML, CSS, and JS files without a backend Node.js server or local database), ArduSim uses **Google Firebase** (Authentication + Cloud Firestore):

- **Firebase Authentication**: Handles secure user registration, email verification, passwords, 1-click Google Sign-in, and session tokens.
- **Cloud Firestore**: Stores a real-time record of each user when they sign up or log in, recording their display name, email, registration date, last login timestamp, simulation runs, and platform.
- **In-App Admin Dashboard**: When logged in with an administrator email address, an **Admin User Directory** modal appears in ArduSim with live user metrics, search, and a one-click **Export to CSV** feature.
- **Firebase Console**: You can also log into the Google Firebase Console at any time to see every registered user directly from Google's dashboard.

> [!NOTE]
> If you have not created your Firebase project yet, ArduSim runs in **Demo Mode**. You can immediately test registration, login, logout, and the Admin User Directory locally right away!

---

## 🚀 Quick Setup (Takes 2–3 Minutes)

### Step 1: Create a Free Firebase Project
1. Go to the [Google Firebase Console](https://console.firebase.google.com/).
2. Click **Add project** (or **Create a project**).
3. Name your project (for example, `ardusim-simulator`) and click **Continue**.
4. (Optional) Disable or enable Google Analytics, then click **Create project**.

### Step 2: Register Your Web App
1. On the project overview page, click the Web icon (**`</>`**).
2. Enter an app nickname (e.g., `ArduSim Web`).
3. Click **Register app**.
4. You will see a `firebaseConfig` code block looking like this:
   ```javascript
   const firebaseConfig = {
     apiKey: "AIzaSyD-xxxxxxxxxxxxxxxxxxxxxxxx",
     authDomain: "ardusim-simulator.firebaseapp.com",
     projectId: "ardusim-simulator",
     storageBucket: "ardusim-simulator.appspot.com",
     messagingSenderId: "123456789012",
     appId: "1:123456789012:web:abcdef123456"
   };
   ```

### Step 3: Paste Keys into `js/firebase-config.js`
Open [`js/firebase-config.js`](file:///c:/Users/SUSHANTA/Desktop/Project/ardusim-v2/js/firebase-config.js) in your editor and replace the placeholder values:

```javascript
window.FIREBASE_CONFIG = {
  apiKey: "AIzaSyD-xxxxxxxxxxxxxxxxxxxxxxxx",
  authDomain: "ardusim-simulator.firebaseapp.com",
  projectId: "ardusim-simulator",
  storageBucket: "ardusim-simulator.appspot.com",
  messagingSenderId: "123456789012",
  appId: "1:123456789012:web:abcdef123456"
};

// Add your personal email address here to unlock the in-app User Directory
window.ADMIN_EMAILS = [
  'your-email@gmail.com'
];
```

### Step 4: Enable Authentication Providers
1. In the Firebase Console left sidebar, click **Build** > **Authentication** > **Get Started**.
2. Go to the **Sign-in method** tab:
   - Click **Email/Password** -> Enable **Email/Password** -> Click **Save**.
   - (Recommended) Click **Google** -> Enable -> Choose your support email -> Click **Save**.
3. Under **Authentication** > **Settings** > **Authorized domains**, ensure your GitHub Pages domain is listed:
   - `localhost` (already added by default)
   - `<username>.github.io` (e.g. `smandal439.github.io`)

### Step 5: Enable Cloud Firestore Database
1. In the Firebase Console left sidebar, click **Build** > **Firestore Database** > **Create database**.
2. Select your closest database location (e.g., `us-central1` or `asia-south1`).
3. Under Security Rules, select **Start in production mode** (or test mode).
4. Go to the **Rules** tab in Firestore and paste these secure rules:
   ```javascript
   rules_version = '2';
   service cloud.firestore {
     match /databases/{database}/documents {
       // Allow users to read and update their own profile document
       match /users/{userId} {
         allow read, write: if request.auth != null && (request.auth.uid == userId || request.auth.token.email in ['your-email@gmail.com']);
       }
     }
   }
   ```
5. Click **Publish**.

---

## 👥 How to View Who Is Using Your Project

### Option A: The In-App Admin Directory (Inside ArduSim)
1. Sign in to ArduSim with your admin email (the one you listed in `ADMIN_EMAILS`).
2. Click your user avatar / name in the top right header.
3. Click **👥 View Active Users (Admin)** (or press `Ctrl+K` and search `Account: User Activity Directory`).
4. You will see:
   - **Total Registered Users**
   - **Active (Last 24 Hours)**
   - **Simulations Executed**
   - A searchable table of all registered users (Name, Email, Signup Date, Last Active, Total Logins, Simulations Run, Operating System/Platform).
   - An **Export CSV** button to download the user list to Excel / Google Sheets!

### Option B: The Firebase Console
1. Visit [Firebase Console](https://console.firebase.google.com/) -> Select your project.
2. Click **Authentication** -> **Users** tab:
   - Shows all user accounts, unique User UID, Email, Provider (Google / Email), Creation Date, and Signed-in Date.
3. Click **Firestore Database** -> **`users`** collection:
   - Shows detailed user profiles, simulation activity, platform, and last active timestamps.

---

## 📦 Deploying to GitHub Pages

Once you're ready to publish:

```bash
git add .
git commit -m "feat: add registration, login, logout and user activity tracking"
git push origin feature/user-auth
```

Then create a Pull Request into `main` on GitHub:
👉 `https://github.com/smandal439/ardusim-v2/pull/new/feature/user-auth`

Once merged into `main`, GitHub Pages will automatically deploy your new authentication system!
