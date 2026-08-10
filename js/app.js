import { auth, db } from './firebase-config.js';
import { onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js";
import {
  doc, getDoc, collection, query, where,
  getDocs, orderBy, limit, addDoc, updateDoc, deleteDoc, writeBatch
} from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";

let currentUser  = null;
let userProfile  = null;
let selectedIcon = '🏠';
let deletingAccountId = null;

// ── Auth guard ───────────────────────────────────────────────
onAuthStateChanged(auth, async (user) => {
  if (!user) { window.location.href = 'index.html'; return; }
  currentUser = user;
  // Load profile + all dashboard data in PARALLEL — much faster
  const [snap] = await Promise.all([getDoc(doc(db, 'users', user.uid))]);
  userProfile = snap.exists() ? snap.data() : {};
  setGreeting();
  loadSettings();
  // Load all sections in parallel — don't wait for each one
  Promise.all([loadSummary(), loadAccounts(), loadRecentExpenses()]);
});

// ── Greeting — instant, no Firestore needed ──────────────────
function setGreeting() {
  const hour      = new Date().getHours();
  const greet     = hour < 12 ? 'Good Morning! ☀️' : hour < 17 ? 'Good Afternoon! 🌤️' : 'Good Evening! 🌙';
  const fullName  = userProfile.name || 'User';
  const firstName = fullName.trim().split(' ')[0];
  document.getElementById('greeting-text').textContent = greet;
  document.getElementById('greeting-name').textContent = firstName;
  document.getElementById('sidebar-name').textContent  = fullName;
  document.getElementById('sidebar-email').textContent = currentUser.email;
  document.getElementById('greeting-date').textContent =
    new Date().toLocaleDateString('en-IN', { weekday:'short', day:'numeric', month:'short', year:'numeric' });
  // Update profile panel
  const initials = fullName.trim().split(' ').map(w => w[0]).slice(0,2).join('').toUpperCase();
  document.getElementById('profile-avatar').textContent      = initials || '👤';
  document.getElementById('profile-header-name').textContent = fullName;
  document.getElementById('profile-header-email').textContent = currentUser.email;
  document.getElementById('topbar-avatar-btn').textContent   = initials ? initials[0] : '👤';
}

// ── Summary ──────────────────────────────────────────────────
async function loadSummary() {
  const currency   = userProfile.currency || '₹';
  const now        = new Date();
  const todayStr   = now.toISOString().split('T')[0];
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).toISOString().split('T')[0];
  const monthEnd   = new Date(now.getFullYear(), now.getMonth() + 1, 0).toISOString().split('T')[0];

  const snap = await getDocs(query(collection(db, 'expenses'),
    where('uid',  '==', currentUser.uid),
    where('date', '>=', monthStart),
    where('date', '<=', monthEnd)));

  let todayTotal = 0, todayCount = 0, monthTotal = 0, monthCount = 0;
  snap.forEach(d => {
    const e = d.data();
    monthTotal += e.amount; monthCount++;
    if (e.date === todayStr) { todayTotal += e.amount; todayCount++; }
  });

  document.getElementById('today-total').textContent = `${currency}${todayTotal.toLocaleString('en-IN')}`;
  document.getElementById('today-count').textContent = `${todayCount} expense${todayCount !== 1 ? 's' : ''}`;
  document.getElementById('month-total').textContent = `${currency}${monthTotal.toLocaleString('en-IN')}`;
  document.getElementById('month-count').textContent = `${monthCount} expense${monthCount !== 1 ? 's' : ''}`;

  const budget = userProfile.monthlyBudget || 0;
  if (budget > 0) {
    const pct = Math.min((monthTotal / budget) * 100, 100);
    document.getElementById('budget-label').textContent =
      `${currency}${monthTotal.toLocaleString('en-IN')} / ${currency}${budget.toLocaleString('en-IN')}`;
    const fill = document.getElementById('budget-fill');
    fill.style.width = pct + '%';
    fill.className   = 'budget-bar-fill' + (pct >= 90 ? ' danger' : pct >= 70 ? ' warn' : '');
    document.getElementById('budget-status').textContent =
      pct >= 90 ? '🔴 Budget almost exhausted!' : pct >= 70 ? '🟡 Spending faster than usual' : '🟢 On track';
  } else {
    document.getElementById('budget-section').style.display = 'none';
  }

  if (monthCount > 5) {
    document.getElementById('ai-insight').style.display = 'flex';
    document.getElementById('ai-insight-text').textContent =
      `You spent ${currency}${monthTotal.toLocaleString('en-IN')} this month across ${monthCount} transactions. ` +
      (budget > 0 && monthTotal > budget * 0.8 ? 'You are close to your monthly budget.' : 'Keep tracking your expenses.');
  }
}

// ── Accounts — ONE query for all accounts, ONE query for all expenses ─
async function loadAccounts() {
  const list = document.getElementById('accounts-list');
  const currency   = userProfile.currency || '₹';
  const now        = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).toISOString().split('T')[0];
  const monthEnd   = new Date(now.getFullYear(), now.getMonth() + 1, 0).toISOString().split('T')[0];

  // Fetch accounts + this month's expenses IN PARALLEL — single round trip each
  const [accSnap, expSnap] = await Promise.all([
    getDocs(query(collection(db, 'expenseAccounts'), where('uid', '==', currentUser.uid))),
    getDocs(query(collection(db, 'expenses'),
      where('uid',  '==', currentUser.uid),
      where('date', '>=', monthStart),
      where('date', '<=', monthEnd)))
  ]);

  list.innerHTML = '';
  if (accSnap.empty) {
    list.innerHTML = '<div class="loading-text">No accounts yet. Tap + Add to create one!</div>';
    return;
  }

  // Build totals map from single expenses query
  const totals = {};
  expSnap.forEach(d => {
    const e = d.data();
    totals[e.accountId] = (totals[e.accountId] || 0) + e.amount;
  });

  accSnap.forEach(d => {
    const acc   = d.data();
    const total = totals[d.id] || 0;
    const card  = document.createElement('div');
    card.className = 'account-card';
    card.innerHTML = `
      <div class="account-icon">${acc.icon}</div>
      <div class="account-info">
        <div class="account-name">${acc.name}</div>
        <div class="account-month">${currency}${total.toLocaleString('en-IN')} this month</div>
      </div>
      <div class="account-actions">
        <div class="account-amount">${currency}${total.toLocaleString('en-IN')}</div>
        <button class="acc-del-btn" onclick="event.stopPropagation();openDeleteAccount('${d.id}','${acc.name}')">🗑️</button>
      </div>`;
    card.onclick = () => { sessionStorage.setItem('ky_account', d.id); window.location.href = 'expenses.html'; };
    list.appendChild(card);
  });
}

// ── Recent expenses ──────────────────────────────────────────
async function loadRecentExpenses() {
  const snap = await getDocs(query(collection(db, 'expenses'),
    where('uid', '==', currentUser.uid),
    orderBy('createdAt', 'desc'), limit(5)));
  const list     = document.getElementById('recent-list');
  const currency = userProfile.currency || '₹';
  list.innerHTML = '';

  if (snap.empty) { list.innerHTML = '<div class="loading-text">No expenses yet.</div>'; return; }

  snap.forEach(d => {
    const e    = d.data();
    const item = document.createElement('div');
    item.className = 'recent-item';
    item.innerHTML = `
      <div class="recent-cat-icon">${categoryIcon(e.category)}</div>
      <div class="recent-info">
        <div class="recent-cat">${e.category}</div>
        <div class="recent-desc">${e.description || '—'}</div>
      </div>
      <div class="recent-right">
        <div class="recent-amount">${currency}${e.amount.toLocaleString('en-IN')}</div>
        <div class="recent-date">${formatDate(e.date)}</div>
      </div>`;
    list.appendChild(item);
  });
}

// ── Delete Account ───────────────────────────────────────────
window.openDeleteAccount = function (id, name) {
  deletingAccountId = id;
  document.getElementById('del-account-name').textContent = name;
  document.getElementById('delete-account-modal').classList.remove('hidden');
};

window.confirmDeleteAccount = async function () {
  if (!deletingAccountId) return;
  const btn = document.getElementById('confirm-del-acc-btn');
  btn.textContent = 'Deleting...';
  btn.disabled    = true;

  // Delete all expenses of this account + the account itself in batch
  const expSnap = await getDocs(query(collection(db, 'expenses'),
    where('uid',       '==', currentUser.uid),
    where('accountId', '==', deletingAccountId)));

  const batch = writeBatch(db);
  expSnap.forEach(d => batch.delete(d.ref));
  batch.delete(doc(db, 'expenseAccounts', deletingAccountId));
  await batch.commit();

  closeModal('delete-account-modal');
  deletingAccountId = null;
  btn.textContent = 'Delete';
  btn.disabled    = false;
  loadAccounts();
};

// ── Settings ─────────────────────────────────────────────────
function loadSettings() {
  document.getElementById('settings-name').value     = userProfile.name || '';
  document.getElementById('settings-email').value    = currentUser.email || '';
  document.getElementById('settings-currency').value = userProfile.currency || '₹';
}

window.saveSettings = async function () {
  const name     = document.getElementById('settings-name').value.trim();
  const email    = document.getElementById('settings-email').value.trim();
  const currency = document.getElementById('settings-currency').value;
  const btn      = document.querySelector('#edit-profile-modal .btn-primary');
  const msg      = document.getElementById('edit-profile-msg');
  if (!name)  { msg.textContent = 'Name cannot be empty.'; msg.className = 'alert alert-error'; return; }
  if (!email) { msg.textContent = 'Email cannot be empty.'; msg.className = 'alert alert-error'; return; }
  btn.disabled = true; btn.textContent = 'Saving...';
  try {
    const { updateEmail } = await import("https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js");
    if (email !== currentUser.email) await updateEmail(currentUser, email);
    await updateDoc(doc(db, 'users', currentUser.uid), { name, email, currency });
    userProfile = { ...userProfile, name, currency };
    msg.textContent = '✅ Profile updated!';
    msg.className = 'alert alert-success';
    setGreeting();
    Promise.all([loadSummary(), loadAccounts(), loadRecentExpenses()]);
    setTimeout(() => { closeModal('edit-profile-modal'); msg.classList.add('hidden'); btn.disabled = false; btn.textContent = 'Save Changes'; }, 1200);
  } catch (e) {
    msg.textContent = e.code === 'auth/requires-recent-login'
      ? 'Please logout and login again to change email.'
      : e.code === 'auth/email-already-in-use'
      ? 'This email is already in use.'
      : 'Failed to update. Try again.';
    msg.className = 'alert alert-error';
    btn.disabled = false; btn.textContent = 'Save Changes';
  }
};

// ── Profile Panel ─────────────────────────────────────────────
window.openProfile = function () {
  document.getElementById('profile-panel').classList.add('open');
  document.getElementById('profile-overlay').classList.remove('hidden');
  // sync dark mode toggle state
  const dark = document.body.classList.contains('dark-mode');
  document.getElementById('theme-toggle').classList.toggle('on', dark);
  document.getElementById('theme-sub').textContent = dark ? 'Currently Dark' : 'Currently Light';
  document.getElementById('theme-icon').textContent = dark ? '☀️' : '🌙';
};
window.closeProfile = function () {
  document.getElementById('profile-panel').classList.remove('open');
  document.getElementById('profile-overlay').classList.add('hidden');
};
window.openEditProfile = function () {
  closeProfile();
  loadSettings();
  document.getElementById('edit-profile-modal').classList.remove('hidden');
};
window.openChangePassword = function () {
  closeProfile();
  document.getElementById('new-password').value     = '';
  document.getElementById('confirm-password').value = '';
  document.getElementById('pwd-msg').classList.add('hidden');
  document.getElementById('change-password-modal').classList.remove('hidden');
};
window.saveNewPassword = async function () {
  const { updatePassword } = await import("https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js");
  const np  = document.getElementById('new-password').value;
  const cp  = document.getElementById('confirm-password').value;
  const msg = document.getElementById('pwd-msg');
  if (np.length < 6) { msg.textContent = 'Password must be at least 6 characters.'; msg.className = 'alert alert-error'; return; }
  if (np !== cp)     { msg.textContent = 'Passwords do not match.'; msg.className = 'alert alert-error'; return; }
  const btn = document.getElementById('pwd-save-btn');
  btn.disabled = true; btn.textContent = 'Updating...';
  try {
    await updatePassword(currentUser, np);
    msg.textContent = '✅ Password updated successfully!';
    msg.className = 'alert alert-success';
    setTimeout(() => closeModal('change-password-modal'), 1500);
  } catch (e) {
    msg.textContent = e.code === 'auth/requires-recent-login'
      ? 'Please logout and login again before changing password.'
      : 'Failed to update password.';
    msg.className = 'alert alert-error';
  }
  btn.disabled = false; btn.textContent = 'Update Password';
};
window.toggleDarkMode = function () {
  const dark = document.body.classList.toggle('dark-mode');
  localStorage.setItem('ky_dark', dark ? '1' : '0');
  document.getElementById('theme-toggle').classList.toggle('on', dark);
  document.getElementById('theme-sub').textContent  = dark ? 'Currently Dark' : 'Currently Light';
  document.getElementById('theme-icon').textContent = dark ? '☀️' : '🌙';
};
window.showAbout = function () {
  closeProfile();
  document.getElementById('about-modal').classList.remove('hidden');
};
window.toggleEyeField = function (id, el) {
  const inp = document.getElementById(id);
  inp.type = inp.type === 'password' ? 'text' : 'password';
  el.textContent = inp.type === 'password' ? '👁️' : '🙈';
};
// Apply saved dark mode on load
if (localStorage.getItem('ky_dark') === '1') document.body.classList.add('dark-mode');

// ── Add Account ──────────────────────────────────────────────
window.openAddAccount = function () {
  document.getElementById('add-account-modal').classList.remove('hidden');
  document.querySelectorAll('.icon-opt').forEach(el => {
    el.onclick = () => {
      document.querySelectorAll('.icon-opt').forEach(x => x.classList.remove('selected'));
      el.classList.add('selected');
      selectedIcon = el.dataset.icon;
    };
  });
};

window.saveNewAccount = async function () {
  const name   = document.getElementById('new-account-name').value.trim();
  const budget = parseFloat(document.getElementById('new-account-budget').value) || 0;
  const errEl  = document.getElementById('account-error');
  if (!name) { errEl.textContent = 'Enter account name.'; errEl.classList.remove('hidden'); return; }
  errEl.classList.add('hidden');
  await addDoc(collection(db, 'expenseAccounts'), {
    uid: currentUser.uid, name, icon: selectedIcon, budget,
    createdAt: new Date().toISOString()
  });
  closeModal('add-account-modal');
  document.getElementById('new-account-name').value   = '';
  document.getElementById('new-account-budget').value = '';
  loadAccounts();
};

// ── Sidebar ──────────────────────────────────────────────────
window.toggleSidebar = function () {
  document.getElementById('sidebar').classList.toggle('open');
  document.getElementById('sidebar-overlay').classList.toggle('active');
};
window.openSettings = function () { openEditProfile(); };
window.openAccounts = function (e) { if (e) e.preventDefault(); toggleSidebar(); };
window.closeModal   = function (id) { document.getElementById(id).classList.add('hidden'); };
window.logoutUser   = async function () {
  sessionStorage.removeItem('ky_account');
  await signOut(auth);
  window.location.href = 'index.html';
};

// ── Helpers ──────────────────────────────────────────────────
function categoryIcon(cat) {
  const map = { 'Grocery':'🛒','Petrol':'⛽','Diesel':'⛽','Medicine':'💊','Doctor / Consultation':'🏥','School Fees':'🎓','College Fees':'🎓','Electricity Bill':'💡','Rent':'🏠','Restaurant':'🍔','Loan Repayment':'💰','EMI':'💰','Clothing':'👕','Mobile Recharge':'📱','Internet Bill':'🌐','Food Delivery':'🛵' };
  return map[cat] || '📦';
}
function formatDate(d) {
  return d ? new Date(d).toLocaleDateString('en-IN', { day:'numeric', month:'short' }) : '';
}
