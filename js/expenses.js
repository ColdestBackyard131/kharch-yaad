import { auth, db } from './firebase-config.js';
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js";
import {
  collection, query, where, getDocs, addDoc, updateDoc,
  deleteDoc, doc, getDoc, orderBy
} from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";

let currentUser      = null;
let userProfile      = null;
let currentAccountId = null;
let currentDate      = new Date();
let allExpenses      = [];
let editingId        = null;
let deletingId       = null;

// ── Auth guard ───────────────────────────────────────────────
onAuthStateChanged(auth, async (user) => {
  if (!user) { window.location.href = 'index.html'; return; }
  currentUser = user;
  const snap = await getDoc(doc(db, 'users', user.uid));
  userProfile = snap.exists() ? snap.data() : {};
  await loadAccounts();
  setDateDisplay();
  loadExpenses();
});

// ── Accounts — loaded from Firestore every time ──────────────
async function loadAccounts() {
  // Always fetch fresh from Firestore — never from local cache
  const q = query(
    collection(db, 'expenseAccounts'),
    where('uid', '==', currentUser.uid)
  );
  const snap = await getDocs(q);
  const sel  = document.getElementById('account-select');
  sel.innerHTML = '';

  // Remember selected account only for this browser session (not data)
  const lastSelected = sessionStorage.getItem('ky_account');

  snap.forEach(d => {
    const opt = document.createElement('option');
    opt.value       = d.id;
    opt.textContent = `${d.data().icon} ${d.data().name}`;
    if (d.id === lastSelected) opt.selected = true;
    sel.appendChild(opt);
  });

  currentAccountId = sel.value;
  if (currentAccountId) sessionStorage.setItem('ky_account', currentAccountId);
  document.getElementById('page-account-name').textContent =
    sel.options[sel.selectedIndex]?.text || 'Expenses';
}

window.switchAccount = function () {
  currentAccountId = document.getElementById('account-select').value;
  // Only the selected tab ID is remembered in session — no expense data stored locally
  sessionStorage.setItem('ky_account', currentAccountId);
  document.getElementById('page-account-name').textContent =
    document.getElementById('account-select')
      .options[document.getElementById('account-select').selectedIndex]?.text || 'Expenses';
  loadExpenses();
};

// ── Date navigator ───────────────────────────────────────────
function setDateDisplay() {
  const days = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
  document.getElementById('nav-day').textContent  = days[currentDate.getDay()];
  document.getElementById('nav-date').textContent =
    currentDate.toLocaleDateString('en-IN', { day:'numeric', month:'long', year:'numeric' });
  document.getElementById('exp-date').value = currentDate.toISOString().split('T')[0];
}

window.changeDate = function (dir) {
  currentDate.setDate(currentDate.getDate() + dir);
  setDateDisplay();
  loadExpenses();
};

// ── Load expenses — always from Firestore ────────────────────
async function loadExpenses() {
  if (!currentAccountId) return;
  const dateStr = currentDate.toISOString().split('T')[0];

  // Every read goes directly to Firebase Firestore online
  const q = query(
    collection(db, 'expenses'),
    where('uid',       '==', currentUser.uid),
    where('accountId', '==', currentAccountId),
    where('date',      '==', dateStr),
    orderBy('createdAt', 'asc')
  );
  const snap = await getDocs(q);
  allExpenses = [];
  snap.forEach(d => allExpenses.push({ id: d.id, ...d.data() }));
  renderExpenses(allExpenses);
}

function renderExpenses(list) {
  const currency  = userProfile.currency || '₹';
  const container = document.getElementById('expense-list');
  const empty     = document.getElementById('empty-state');
  const footer    = document.getElementById('day-footer');
  container.innerHTML = '';

  if (list.length === 0) {
    empty.style.display  = 'block';
    footer.style.display = 'none';
    document.getElementById('daily-total').textContent = `${currency}0`;
    document.getElementById('daily-count').textContent = '0 expenses';
    return;
  }

  empty.style.display  = 'none';
  footer.style.display = 'flex';

  let total = 0;
  list.forEach(e => {
    total += e.amount;
    const card = document.createElement('div');
    card.className = 'expense-card';
    card.innerHTML = `
      <div class="expense-card-left">
        <div class="expense-voucher">${e.voucher}</div>
        <div class="expense-cat">${e.category}</div>
        <div class="expense-desc">${e.description || '—'}</div>
        <div class="expense-payment">${paymentIcon(e.payment)} ${e.payment}</div>
      </div>
      <div class="expense-card-right">
        <div class="expense-amount">${currency}${e.amount.toLocaleString('en-IN')}</div>
        <div class="expense-actions">
          <button class="edit-btn" onclick="openEditExpense('${e.id}')">✏️</button>
          <button class="del-btn"  onclick="openDeleteExpense('${e.id}')">🗑️</button>
        </div>
      </div>`;
    container.appendChild(card);
  });

  document.getElementById('daily-total').textContent =
    `${currency}${total.toLocaleString('en-IN')}`;
  document.getElementById('daily-count').textContent =
    `${list.length} expense${list.length !== 1 ? 's' : ''}`;
  document.getElementById('day-footer-total').textContent =
    `${currency}${total.toLocaleString('en-IN')}`;
}

// ── Filter ───────────────────────────────────────────────────
window.toggleFilter = function () {
  document.getElementById('filter-bar').classList.toggle('hidden');
};

window.filterExpenses = function () {
  const search = document.getElementById('search-input').value.toLowerCase();
  const cat    = document.getElementById('filter-category').value;
  const pay    = document.getElementById('filter-payment').value;
  const filtered = allExpenses.filter(e => {
    const matchSearch = !search ||
      e.category.toLowerCase().includes(search) ||
      (e.description || '').toLowerCase().includes(search);
    const matchCat = !cat || e.category === cat;
    const matchPay = !pay || e.payment === pay;
    return matchSearch && matchCat && matchPay;
  });
  renderExpenses(filtered);
};

// ── Add expense ──────────────────────────────────────────────
window.openAddExpense = async function () {
  editingId = null;
  document.getElementById('expense-modal-title').textContent = 'Add Expense';
  document.getElementById('save-btn-text').textContent       = 'SAVE EXPENSE';
  document.getElementById('exp-amount').value      = '';
  document.getElementById('exp-category').value    = '';
  document.getElementById('exp-custom-cat').value  = '';
  document.getElementById('exp-description').value = '';
  document.getElementById('exp-date').value        = currentDate.toISOString().split('T')[0];
  document.querySelector('input[name="payment"][value="Cash"]').checked = true;
  document.getElementById('exp-error').classList.add('hidden');
  const voucher = await generateVoucher();
  document.getElementById('voucher-number').textContent = voucher;
  document.getElementById('expense-modal').classList.remove('hidden');
};

// ── Edit expense ─────────────────────────────────────────────
window.openEditExpense = function (id) {
  const e = allExpenses.find(x => x.id === id);
  if (!e) return;
  editingId = id;
  document.getElementById('expense-modal-title').textContent = 'Edit Expense';
  document.getElementById('save-btn-text').textContent       = 'UPDATE EXPENSE';
  document.getElementById('voucher-number').textContent      = e.voucher;
  document.getElementById('exp-date').value        = e.date;
  document.getElementById('exp-amount').value      = e.amount;
  document.getElementById('exp-description').value = e.description || '';

  const catSel = document.getElementById('exp-category');
  let found = false;
  for (const opt of catSel.options) {
    if (opt.value === e.category) { catSel.value = e.category; found = true; break; }
  }
  if (!found) { catSel.value = ''; document.getElementById('exp-custom-cat').value = e.category; }

  const payRadio = document.querySelector(`input[name="payment"][value="${e.payment}"]`);
  if (payRadio) payRadio.checked = true;
  document.getElementById('exp-error').classList.add('hidden');
  document.getElementById('expense-modal').classList.remove('hidden');
};

// ── Save expense — writes directly to Firestore online ───────
window.saveExpense = async function () {
  const date        = document.getElementById('exp-date').value;
  const amountVal   = document.getElementById('exp-amount').value;
  const catSel      = document.getElementById('exp-category').value;
  const customCat   = document.getElementById('exp-custom-cat').value.trim();
  const category    = customCat || catSel;
  const payment     = document.querySelector('input[name="payment"]:checked')?.value || 'Cash';
  const description = document.getElementById('exp-description').value.trim();
  const errEl       = document.getElementById('exp-error');

  if (!date || !amountVal || !category) {
    errEl.textContent = 'Date, amount and category are required.';
    errEl.classList.remove('hidden');
    return;
  }
  const amount = parseFloat(amountVal);
  if (isNaN(amount) || amount <= 0) {
    errEl.textContent = 'Enter a valid amount.';
    errEl.classList.remove('hidden');
    return;
  }

  errEl.classList.add('hidden');
  const btn = document.getElementById('save-expense-btn');
  btn.disabled = true;
  document.getElementById('save-btn-text').textContent = 'Saving...';

  try {
    if (editingId) {
      // Update in Firestore online
      await updateDoc(doc(db, 'expenses', editingId),
        { date, amount, category, payment, description });
    } else {
      const voucher = document.getElementById('voucher-number').textContent;
      // Save to Firestore online — data goes to Firebase server immediately
      await addDoc(collection(db, 'expenses'), {
        uid:         currentUser.uid,
        accountId:   currentAccountId,
        voucher,
        date,
        amount,
        category,
        payment,
        description,
        createdAt:   new Date().toISOString()
      });
    }
    closeModal('expense-modal');
    if (date === currentDate.toISOString().split('T')[0]) loadExpenses();
  } catch (err) {
    errEl.textContent = 'Failed to save. Check your internet connection.';
    errEl.classList.remove('hidden');
  }

  btn.disabled = false;
  document.getElementById('save-btn-text').textContent =
    editingId ? 'UPDATE EXPENSE' : 'SAVE EXPENSE';
};

// ── Delete — removes from Firestore online ───────────────────
window.openDeleteExpense = function (id) {
  deletingId = id;
  document.getElementById('delete-modal').classList.remove('hidden');
};

window.confirmDelete = async function () {
  if (!deletingId) return;
  await deleteDoc(doc(db, 'expenses', deletingId));
  closeModal('delete-modal');
  deletingId = null;
  loadExpenses();
};

// ── Auto voucher — count from Firestore ──────────────────────
async function generateVoucher() {
  const dateStr = currentDate.toISOString().split('T')[0].replace(/-/g, '');
  const q = query(
    collection(db, 'expenses'),
    where('uid',       '==', currentUser.uid),
    where('accountId', '==', currentAccountId)
  );
  const snap = await getDocs(q);
  const num  = String(snap.size + 1).padStart(4, '0');
  return `EXP-${dateStr}-${num}`;
}

// ── Helpers ──────────────────────────────────────────────────
function paymentIcon(p) {
  const map = { Cash:'💵', UPI:'📱', 'Debit Card':'💳', 'Credit Card':'💳', 'Bank Transfer':'🏦' };
  return map[p] || '💰';
}

window.closeModal = function (id) { document.getElementById(id).classList.add('hidden'); };
