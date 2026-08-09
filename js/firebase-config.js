// ============================================================
// 🔥 KHARCH YAAD — Firebase Configuration
// ============================================================
// HOW TO FILL THIS:
// 1. Go to https://console.firebase.google.com
// 2. Open your project → Project Settings (gear icon ⚙️)
// 3. Scroll down → "Your apps" → Web app → Config
// 4. Copy each value and paste below
// ============================================================

import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js";
import { getAuth, setPersistence, browserLocalPersistence } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";

// ✏️ PASTE YOUR FIREBASE CONFIG VALUES HERE
const firebaseConfig = {
  apiKey:            "YOUR_API_KEY",
  authDomain:        "YOUR_PROJECT_ID.firebaseapp.com",
  projectId:         "YOUR_PROJECT_ID",
  storageBucket:     "",
  messagingSenderId: "YOUR_MESSAGING_SENDER_ID",
  appId:             "YOUR_APP_ID",
  measurementId:     "YOUR_MEASUREMENT_ID"
};

// ── Initialize Firebase ─────────────────────────────────────
const app = initializeApp(firebaseConfig);

// ── Auth ────────────────────────────────────────────────────
// browserLocalPersistence = user stays logged in forever
// until they manually press Logout — session stored in browser
// but NO expense data is stored locally anywhere
const auth = getAuth(app);
setPersistence(auth, browserLocalPersistence);

// ── Firestore ───────────────────────────────────────────────
// ALL data (expenses, accounts, user profile) is stored
// 100% online in Firebase Firestore — nothing saved locally
const db = getFirestore(app);

export { auth, db };
