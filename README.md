# ❤️ Kharch Yaad
### Har Kharch, Yaad Rahe
### 100% FREE — No payment required

Mobile-first PWA for home & personal expense tracking.
Built with HTML / CSS / JS + Firebase (Auth + Firestore + Hosting).
All services used are on Firebase **Spark plan — completely free**.

---

## 🔥 Firebase Setup — Step by Step

### STEP 1 — Create Firebase Project
1. Go to → https://console.firebase.google.com
2. Click **Add Project** → name it `kharch-yaad`
3. Enable Google Analytics (optional) → Continue ✅

### STEP 2 — Enable Authentication
1. Left menu → **Build → Authentication**
2. Click **Get Started**
3. Click **Email/Password** → Toggle **Enable** → Save ✅

### STEP 3 — Create Firestore Database
1. Left menu → **Build → Firestore Database**
2. Click **Create database**
3. Select **Production mode** → Next
4. Choose region → `asia-south1` (Mumbai, India) → Enable ✅

### STEP 4 — Enable Hosting
1. Left menu → **Build → Hosting**
2. Click **Get Started** → follow steps ✅

### STEP 5 — Get Your Firebase Config
1. Project Settings (gear ⚙️) → Your apps → Web app → `</>`
2. App nickname: `kharch-yaad-web`
3. ✅ Check **Also set up Firebase Hosting**
4. Click **Register app**
5. Copy the `firebaseConfig` object

Open `js/firebase-config.js` and paste your values:

```js
const firebaseConfig = {
  apiKey:            "PASTE_HERE",
  authDomain:        "PASTE_HERE",
  projectId:         "PASTE_HERE",
  storageBucket:     "",
  messagingSenderId: "PASTE_HERE",
  appId:             "PASTE_HERE",
  measurementId:     "PASTE_HERE"
};
```

Open `.firebaserc` and paste your project ID:
```json
{
  "projects": {
    "default": "YOUR_PROJECT_ID"
  }
}
```

### STEP 6 — Install Firebase CLI & Deploy

```bash
npm install -g firebase-tools
firebase login
firebase deploy --only firestore:rules,firestore:indexes,hosting
```

Your app is live at:
```
https://YOUR_PROJECT_ID.web.app
```

---

## 📁 Project Files

```
KharchYaad/
├── index.html              ← Login page
├── register.html           ← Registration page
├── dashboard.html          ← Main dashboard
├── expenses.html           ← Add / view / edit / delete expenses
├── reports.html            ← Reports + PDF / Excel / CSV export
├── manifest.json           ← PWA manifest
├── sw.js                   ← Service worker (offline support)
├── firebase.json           ← Firebase config for deploy
├── firestore.rules         ← Security rules
├── firestore.indexes.json  ← Compound query indexes
├── .firebaserc             ← Your Firebase project ID
├── css/app.css             ← All styles
└── js/
    ├── firebase-config.js  ← ✏️ PUT YOUR CONFIG HERE
    ├── auth.js             ← Login / Register / Forgot password
    ├── app.js              ← Dashboard
    ├── expenses.js         ← Expense CRUD
    └── reports.js          ← Reports + Charts + Export
```

---

## ✨ Features (All Free)

- ✅ Register & Login (Firebase Auth — Email/Password)
- ✅ Stay logged in forever until logout
- ✅ Each user's data is 100% separate (Security Rules)
- ✅ Multiple expense accounts per user (Home, Personal, Car...)
- ✅ Auto voucher number (EXP-YYYYMMDD-XXXX)
- ✅ 50+ expense categories + custom category
- ✅ Payment method (Cash / UPI / Debit / Credit / Bank)
- ✅ Daily total auto-calculation
- ✅ Monthly budget tracker with progress bar
- ✅ Search & filter expenses
- ✅ Edit & delete with confirmation
- ✅ Monthly / Yearly / Custom date reports
- ✅ Pie chart + Bar chart (Chart.js)
- ✅ Export PDF (jsPDF)
- ✅ Export Excel .xlsx (SheetJS)
- ✅ Export CSV
- ✅ Offline support (Firestore IndexedDB cache)
- ✅ PWA — installable on Android / iPhone

## 💰 Cost — ₹0 Forever
| Service | Free Limit | Your Usage |
|---|---|---|
| Authentication | 10,000 users/month | ~1-10 users |
| Firestore reads | 50,000/day | ~100-500/day |
| Firestore writes | 20,000/day | ~10-50/day |
| Hosting | 10 GB/month | ~1 MB |

---

## 📱 Install as Mobile App (PWA)
1. Open your app URL in Chrome on Android
2. Tap 3-dot menu → **Add to Home Screen**
3. App installs like a native app ✅

---
*Kharch Yaad — Har Kharch, Yaad Rahe ❤️*
