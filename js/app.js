import { auth, db } from './firebase-config.js';
import { onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js";
import {
  doc, getDoc, setDoc, collection, query, where,
  getDocs, orderBy, limit, addDoc, updateDoc
} from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";

let currentUser  = null;
let userProfile  = null;
let selectedIcon = '🏠';

// ── Auth guard ───────────────────────────────────────────────
onAuthStateChanged(auth, async (user) => {
  if (!user) { window.location.href = 'index.html'; return; }
  currentUser = user;
  userProfile = await loadUserProfile(user.uid);
  initDashboard();
});

async function loadUserProfile(uid) {
  // Always fetch from Firestore online
  const snap = await getDoc(doc(db, 'users', uid));
  return snap.exists() ? snap.data() : {};
}

async function initDashboard() {
  setGreeting();
  await loadSummary();
  await loadAccounts();
  await loadRecentExpenses();
  loadSettings();
}

// ── Greeting ─────────────────────────────────────────────────
function setGreeting() {
  const hour  = new Date().getHours();
  const greet = hour < 12 ? 'Good Morning! ☀️' : hour < 17 ? 'Good Afternoon! 🌤️' : 'Good Evening! 🌙';
  document.getElementById('greeting-text').textContent = greet;
  document.getElementById('greeting-name').textContent = userProfile.name || 'User';
  document.getElementById('sidebar-name').textContent  = userProfile.name || 'User';
  document.getElementById('sidebar-email').textContent = currentUser.email;
  document.getElementById('greeting-date').textContent =
    new Date().toLocaleDateString('en-IN', { weekday:'short', day:'numeric', month:'short', year:'numeric' });
}

// ── Summary — reads from Firestore online ────────────────────
async function loadSummary() {
  const uid      = currentUser.uid;
  const currency = userProfile.currency || '₹';
  const now      = new Date();
  const todayStr    = now.toISOString().split('T')[0];
  const monthStart  = new Date(now.getFullYear(), now.getMonth(), 1).toISOString().split('T')[0];
  const monthEnd    = new Date(now.getFullYear(), now.getMonth() + 1, 0).toISOString().split('T')[0];

  const q    = query(collection(db, 'expenses'),
    where('uid',  '==', uid),
    where('date', '>=', monthStart),
    where('date', '<=', monthEnd));
  const snap = await getDocs(q);

  let todayTotal = 0, todayCount = 0, monthTotal = 0, monthCount = 0;
  snap.forEach(d => {
    const e = d.data();
    monthTotal += e.amount;
    monthCount++;
    if (e.date === todayStr) { todayTotal += e.amount; todayCount++; }
  });

  document.getElementById('today-total').textContent = `${currency}${todayTotal.toLocaleString('en-IN')}`;
  document.getElementById('today-count').textContent = `${todayCount} expense${todayCount !== 1 ? 's' : ''}`;
  document.getElementById('month-total').textContent = `${currency}${monthTotal.toLocaleString('en-IN')}`;
  document.getElementById('month-count').textContent = `${monthCount} expense${monthCount !== 1 ? 's' : ''}`;

  // Budget bar
  const budget = userProfile.monthlyBudget || 0;
  if (budget > 0) {
    const pct  = Math.min((monthTotal / budget) * 100, 100);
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

  // AI Insight
  if (monthCount > 5) {
    const insight = document.getElementById('ai-insight');
    insight.style.display = 'flex';
    document.getElementById('ai-insight-text').textContent =
      `You have spent ${currency}${monthTotal.toLocaleString('en-IN')} this month across ${monthCount} transactions. ` +
      (budget > 0 && monthTotal > budget * 0.8 ? 'You are close to your monthly budget.' : 'Keep tracking to stay on top of your expenses.');
  }
}

// ── Accounts — reads from Firestore online ───────────────────
async function loadAccounts() {
  const q    = query(collection(db, 'expenseAccounts'), where('uid', '==', currentUser.uid));
  const snap = await getDocs(q);
  const list = document.getElementById('accounts-list');
  list.innerHTML = '';

  if (snap.empty) {
    list.innerHTML = '<div class="loading-text">No accounts yet. Tap + Add to create one!</div>';
    return;
  }

  const currency   = userProfile.currency || '₹';
  const now        = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).toISOString().split('T')[0];
  const monthEnd   = new Date(now.getFullYear(), now.getMonth() + 1, 0).toISOString().split('T')[0];

  for (const d of snap.docs) {
    const acc = d.data();
    // Each account's monthly total — read from Firestore online
    const eq  = query(collection(db, 'expenses'),
      where('uid',       '==', currentUser.uid),
      where('accountId', '==', d.id),
      where('date',      '>=', monthStart),
      where('date',      '<=', monthEnd));
    const es  = await getDocs(eq);
    let total = 0;
    es.forEach(e => total += e.data().amount);

    const card = document.createElement('div');
    card.className = 'account-card';
    card.innerHTML = `
      <div class="account-icon">${acc.icon}</div>
      <div class="account-info">
        <div class="account-name">${acc.name}</div>
        <div class="account-month">This month</div>
      </div>
      <div class="account-amount">${currency}${total.toLocaleString('en-IN')}</div>`;
    card.onclick = () => {
      // Only the selected account ID goes to sessionStorage — no data stored locally
      sessionStorage.setItem('ky_account', d.id);
      window.location.href = 'expenses.html';
    };
    list.appendChild(card);
  }
}

// ── Recent expenses — reads from Firestore online ────────────
async function loadRecentExpenses() {
  const q    = query(collection(db, 'expenses'),
    where('uid', '==', currentUser.uid),
    orderBy('createdAt', 'desc'),
    limit(5));
  const snap = await getDocs(q);
  const list = document.getElementById('recent-list');
  list.innerHTML = '';
  const currency = userProfile.currency || '₹';

  if (snap.empty) {
    list.innerHTML = '<div class="loading-text">No expenses yet.</div>';
    return;
  }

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

// ── Settings ─────────────────────────────────────────────────
function loadSettings() {
  document.getElementById('settings-name').value     = userProfile.name || '';
  document.getElementById('settings-currency').value = userProfile.currency || '₹';
  document.getElementById('settings-budget').value   = userProfile.monthlyBudget || '';
}

window.saveSettings = async function () {
  const name     = document.getElementById('settings-name').value.trim();
  const currency = document.getElementById('settings-currency').value;
  const budget   = parseFloat(document.getElementById('settings-budget').value) || 0;
  // Saves to Firestore online
  await updateDoc(doc(db, 'users', currentUser.uid), { name, currency, monthlyBudget: budget });
  userProfile = { ...userProfile, name, currency, monthlyBudget: budget };
  closeModal('settings-modal');
  initDashboard();
};

// ── Add account ──────────────────────────────────────────────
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
  // Saves to Firestore online
  await addDoc(collection(db, 'expenseAccounts'), {
    uid: currentUser.uid, name, icon: selectedIcon, budget,
    createdAt: new Date().toISOString(), isDefault: false
  });
  closeModal('add-account-modal');
  document.getElementById('new-account-name').value   = '';
  document.getElementById('new-account-budget').value = '';
  loadAccounts();
};

// ── Sidebar ──────────────────────────────────────────────────
window.toggleSidebar = function () {
  const sb = document.getElementById('sidebar');
  const ov = document.getElementById('sidebar-overlay');
  sb.classList.toggle('open');
  sb.classList.toggle('hidden');
  ov.classList.toggle('hidden');
};

window.openSettings  = function () { document.getElementById('settings-modal').classList.remove('hidden'); };
window.openAccounts  = function (e) { if (e) e.preventDefault(); toggleSidebar(); };
window.closeModal    = function (id) { document.getElementById(id).classList.add('hidden'); };

window.logoutUser = async function () {
  // Clear session tab memory on logout
  sessionStorage.removeItem('ky_account');
  await signOut(auth);
  window.location.href = 'index.html';
};

// ── Helpers ──────────────────────────────────────────────────
function categoryIcon(cat) {
  const map = {
    'Grocery':'🛒','Petrol':'⛽','Diesel':'⛽','Medicine':'💊',
    'Doctor / Consultation':'🏥','School Fees':'🎓','College Fees':'🎓',
    'Electricity Bill':'💡','Rent':'🏠','Restaurant':'🍔',
    'Loan Repayment':'💰','EMI':'💰','Clothing':'👕',
    'Mobile Recharge':'📱','Internet Bill':'🌐','Food Delivery':'🛵'
  };
  return map[cat] || '📦';
}

function formatDate(dateStr) {
  if (!dateStr) return '';
  return new Date(dateStr).toLocaleDateString('en-IN', { day:'numeric', month:'short' });
}
