import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js";
import { getAuth, setPersistence, browserLocalPersistence } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";

const firebaseConfig = {
  apiKey:            "AIzaSyDAKAXbeqUw-t_hN54cgw4tBHKotmggZkk",
  authDomain:        "kharch-yaad.firebaseapp.com",
  databaseURL:       "https://kharch-yaad-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId:         "kharch-yaad",
  storageBucket:     "kharch-yaad.firebasestorage.app",
  messagingSenderId: "77513043183",
  appId:             "1:77513043183:web:fd7a6fc456d1ed448cff1a"
};

const app  = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db   = getFirestore(app);

setPersistence(auth, browserLocalPersistence);

export { auth, db };
