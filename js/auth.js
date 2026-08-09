import { auth, db } from './firebase-config.js';
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  sendPasswordResetEmail,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js";
import { doc, setDoc, getDoc } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";

const isLoginPage = document.getElementById('login-form');
const isRegisterPage = document.getElementById('register-form');

// Redirect if already logged in
onAuthStateChanged(auth, (user) => {
  if (user) {
    if (isLoginPage || isRegisterPage) {
      window.location.href = 'dashboard.html';
    }
  }
});

// ===== LOGIN =====
if (isLoginPage) {
  document.getElementById('login-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = document.getElementById('login-email').value.trim();
    const password = document.getElementById('login-password').value;
    const errEl = document.getElementById('login-error');
    const btn = document.getElementById('login-btn');

    errEl.classList.add('hidden');
    btn.disabled = true;
    btn.querySelector('.btn-text').textContent = 'Logging in...';

    try {
      await signInWithEmailAndPassword(auth, email, password);
      window.location.href = 'dashboard.html';
    } catch (err) {
      errEl.textContent = friendlyError(err.code);
      errEl.classList.remove('hidden');
      btn.disabled = false;
      btn.querySelector('.btn-text').textContent = 'LOGIN';
    }
  });
}

// ===== REGISTER =====
if (isRegisterPage) {
  document.getElementById('register-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = document.getElementById('reg-name').value.trim();
    const email = document.getElementById('reg-email').value.trim();
    const password = document.getElementById('reg-password').value;
    const confirm = document.getElementById('reg-confirm').value;
    const purpose = document.getElementById('reg-purpose').value;
    const currency = document.getElementById('reg-currency').value;
    const country = document.getElementById('reg-country').value.trim();
    const errEl = document.getElementById('reg-error');
    const sucEl = document.getElementById('reg-success');
    const btn = document.getElementById('reg-btn');

    errEl.classList.add('hidden');
    sucEl.classList.add('hidden');

    if (!name || !email || !password || !purpose) {
      errEl.textContent = 'Please fill all required fields.';
      errEl.classList.remove('hidden');
      return;
    }
    if (password !== confirm) {
      errEl.textContent = 'Passwords do not match.';
      errEl.classList.remove('hidden');
      return;
    }
    if (password.length < 6) {
      errEl.textContent = 'Password must be at least 6 characters.';
      errEl.classList.remove('hidden');
      return;
    }

    btn.disabled = true;
    btn.querySelector('.btn-text').textContent = 'Creating account...';

    try {
      const cred = await createUserWithEmailAndPassword(auth, email, password);
      const uid = cred.user.uid;

      // Save user profile to Firestore
      await setDoc(doc(db, 'users', uid), {
        name, email, purpose, currency, country,
        createdAt: new Date().toISOString(),
        monthlyBudget: 0
      });

      // Create default expense account
      await setDoc(doc(db, 'expenseAccounts', `${uid}_default`), {
        uid,
        name: purpose,
        icon: purpose.includes('Home') ? '🏠' : purpose.includes('Personal') ? '👤' : purpose.includes('Family') ? '👨‍👩‍👧' : purpose.includes('Business') ? '💼' : '📦',
        budget: 0,
        createdAt: new Date().toISOString(),
        isDefault: true
      });

      sucEl.textContent = 'Account created! Redirecting...';
      sucEl.classList.remove('hidden');
      setTimeout(() => window.location.href = 'dashboard.html', 1500);
    } catch (err) {
      errEl.textContent = friendlyError(err.code);
      errEl.classList.remove('hidden');
      btn.disabled = false;
      btn.querySelector('.btn-text').textContent = 'CREATE ACCOUNT';
    }
  });
}

// ===== FORGOT PASSWORD =====
window.sendReset = async function () {
  const email = document.getElementById('forgot-email').value.trim();
  const msgEl = document.getElementById('forgot-msg');
  if (!email) { msgEl.textContent = 'Enter your email.'; msgEl.className = 'alert alert-error'; msgEl.classList.remove('hidden'); return; }
  try {
    await sendPasswordResetEmail(auth, email);
    msgEl.textContent = 'Reset link sent! Check your email.';
    msgEl.className = 'alert alert-success';
    msgEl.classList.remove('hidden');
  } catch (err) {
    msgEl.textContent = friendlyError(err.code);
    msgEl.className = 'alert alert-error';
    msgEl.classList.remove('hidden');
  }
};

function friendlyError(code) {
  const map = {
    'auth/user-not-found': 'No account found with this email.',
    'auth/wrong-password': 'Incorrect password.',
    'auth/email-already-in-use': 'This email is already registered.',
    'auth/invalid-email': 'Invalid email address.',
    'auth/weak-password': 'Password is too weak.',
    'auth/too-many-requests': 'Too many attempts. Try again later.',
    'auth/invalid-credential': 'Invalid email or password.'
  };
  return map[code] || 'Something went wrong. Please try again.';
}
