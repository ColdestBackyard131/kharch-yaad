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
let voucherCounter   = 1;

// ── Category data ─────────────────────────────────────────────
const CATEGORIES = [
  { group: '🏠 Household',     items: ['Grocery','Vegetables & Fruits','Milk & Dairy','Household Items','Electricity Bill','Water Bill','Gas / LPG','Internet Bill','Mobile Recharge','Rent','Maintenance'] },
  { group: '🚗 Transportation', items: ['Petrol','Diesel','CNG','Vehicle Repair','Vehicle Service','Insurance','Parking / Toll','Public Transport','Taxi / Auto / Cab'] },
  { group: '🎓 Education',      items: ['School Fees','College Fees','Tuition / Coaching','Books & Stationery','Online Courses'] },
  { group: '💰 Financial',      items: ['Loan Repayment','EMI','Credit Card Payment','Investment','Insurance Premium'] },
  { group: '🏥 Health',         items: ['Medicine','Doctor / Consultation','Hospital','Dental','Health Insurance'] },
  { group: '🍔 Food',           items: ['Restaurant','Food Delivery','Snacks & Tea'] },
  { group: '🛍️ Shopping',       items: ['Clothing','Electronics','Online Shopping','Personal Items'] },
  { group: '👨‍👩‍👧 Family',         items: ['Children','Parents','Gifts','Festival / Function'] },
  { group: '📦 Other',          items: ['Subscription','Donation / Charity','Miscellaneous'] },
];
const ALL_CATS = CATEGORIES.flatMap(g => g.items);

// ── Category picker ───────────────────────────────────────────
function renderCatDropdown(filter) {
  const dd = document.getElementById('cat-dropdown');
  dd.innerHTML = '';
  const q = (filter || '').toLowerCase().trim();

  if (q) {
    // Search mode — flat filtered list
    const matches = ALL_CATS.filter(c => c.toLowerCase().includes(q));
    if (matches.length === 0) {
      // Allow custom entry
      const item = document.createElement('div');
      item.className = 'cat-item cat-custom';
      item.textContent = `➕ Use "${filter}"`;
      item.onclick = () => catSelect(filter);
      dd.appendChild(item);
    } else {
      matches.forEach(c => {
        const item = document.createElement('div');
        item.className = 'cat-item';
        item.textContent = c;
        item.onclick = () => catSelect(c);
        dd.appendChild(item);
      });
      // Also allow custom if typed text doesn't exactly match
      if (!ALL_CATS.includes(filter)) {
        const item = document.createElement('div');
        item.className = 'cat-item cat-custom';
        item.textContent = `➕ Use "${filter}"`;
        item.onclick = () => catSelect(filter);
        dd.appendChild(item);
      }
    }
  } else {
    // Show all grouped
    CATEGORIES.forEach(g => {
      const grpEl = document.createElement('div');
      grpEl.className = 'cat-group-label';
      grpEl.textContent = g.group;
      dd.appendChild(grpEl);
      g.items.forEach(c => {
        const item = document.createElement('div');
        item.className = 'cat-item';
        item.textContent = c;
        item.onclick = () => catSelect(c);
        dd.appendChild(item);
      });
    });
  }

  dd.classList.remove('hidden');
}

window.catSearch = function () {
  const val = document.getElementById('cat-search').value;
  document.getElementById('cat-clear').style.display = val ? 'flex' : 'none';
  document.getElementById('exp-category').value = ''; // clear selection while typing
  renderCatDropdown(val);
};

window.catOpen = function () {
  const val = document.getElementById('cat-search').value;
  renderCatDropdown(val);
};

function catSelect(value) {
  document.getElementById('cat-search').value = value;
  document.getElementById('exp-category').value = value;
  document.getElementById('cat-clear').style.display = 'flex';
  document.getElementById('cat-dropdown').classList.add('hidden');
}

window.catClear = function () {
  document.getElementById('cat-search').value = '';
  document.getElementById('exp-category').value = '';
  document.getElementById('cat-clear').style.display = 'none';
  document.getElementById('cat-dropdown').classList.add('hidden');
};

// Close dropdown when clicking outside
document.addEventListener('click', e => {
  if (!e.target.closest('.cat-picker-group')) {
    document.getElementById('cat-dropdown')?.classList.add('hidden');
  }
});

// ── Auth guard ────────────────────────────────────────────────
onAuthStateChanged(auth, async (user) => {
  if (!user) { window.location.href = 'index.html'; return; }
  currentUser = user;
  const [snap] = await Promise.all([getDoc(doc(db, 'users', user.uid))]);
  userProfile = snap.exists() ? snap.data() : {};
  await loadAccounts();
  setDateDisplay();
  loadExpenses();
});

// ── Accounts ──────────────────────────────────────────────────
async function loadAccounts() {
  const snap = await getDocs(query(
    collection(db, 'expenseAccounts'), where('uid', '==', currentUser.uid)));
  const sel  = document.getElementById('account-select');
  sel.innerHTML = '';
  const last = sessionStorage.getItem('ky_account');
  snap.forEach(d => {
    const opt = document.createElement('option');
    opt.value = d.id;
    opt.textContent = `${d.data().icon} ${d.data().name}`;
    if (d.id === last) opt.selected = true;
    sel.appendChild(opt);
  });
  currentAccountId = sel.value;
  if (currentAccountId) sessionStorage.setItem('ky_account', currentAccountId);
  document.getElementById('page-account-name').textContent =
    sel.options[sel.selectedIndex]?.text || 'Expenses';
}

window.switchAccount = function () {
  currentAccountId = document.getElementById('account-select').value;
  sessionStorage.setItem('ky_account', currentAccountId);
  document.getElementById('page-account-name').textContent =
    document.getElementById('account-select').options[
      document.getElementById('account-select').selectedIndex]?.text || 'Expenses';
  loadExpenses();
};

// ── Date navigator ────────────────────────────────────────────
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

// ── Load expenses ─────────────────────────────────────────────
async function loadExpenses() {
  if (!currentAccountId) return;
  const dateStr = currentDate.toISOString().split('T')[0];
  const snap = await getDocs(query(
    collection(db, 'expenses'),
    where('uid',       '==', currentUser.uid),
    where('accountId', '==', currentAccountId),
    where('date',      '==', dateStr),
    orderBy('createdAt', 'asc')));
  allExpenses = [];
  snap.forEach(d => allExpenses.push({ id: d.id, ...d.data() }));
  voucherCounter = allExpenses.length + 1;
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

  document.getElementById('daily-total').textContent      = `${currency}${total.toLocaleString('en-IN')}`;
  document.getElementById('daily-count').textContent      = `${list.length} expense${list.length !== 1 ? 's' : ''}`;
  document.getElementById('day-footer-total').textContent = `${currency}${total.toLocaleString('en-IN')}`;
}

// ── Filter ────────────────────────────────────────────────────
window.toggleFilter = function () { document.getElementById('filter-bar').classList.toggle('hidden'); };

window.filterExpenses = function () {
  const search = document.getElementById('search-input').value.toLowerCase();
  const cat    = document.getElementById('filter-category').value;
  const pay    = document.getElementById('filter-payment').value;
  renderExpenses(allExpenses.filter(e =>
    (!search || e.category.toLowerCase().includes(search) || (e.description||'').toLowerCase().includes(search)) &&
    (!cat || e.category === cat) &&
    (!pay || e.payment === pay)));
};

// ── Add expense ───────────────────────────────────────────────
window.openAddExpense = function () {
  editingId = null;
  document.getElementById('expense-modal-title').textContent = 'Add Expense';
  document.getElementById('save-btn-text').textContent       = 'SAVE EXPENSE';
  document.getElementById('exp-amount').value      = '';
  document.getElementById('exp-description').value = '';
  document.getElementById('exp-date').value        = currentDate.toISOString().split('T')[0];
  document.querySelector('input[name="payment"][value="Cash"]').checked = true;
  document.getElementById('exp-error').classList.add('hidden');
  catClear();
  const dateStr = currentDate.toISOString().split('T')[0].replace(/-/g, '');
  document.getElementById('voucher-number').textContent = `EXP-${dateStr}-${String(voucherCounter).padStart(4,'0')}`;
  document.getElementById('expense-modal').classList.remove('hidden');
};

// ── Edit expense ──────────────────────────────────────────────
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
  // Set category picker
  document.getElementById('cat-search').value    = e.category;
  document.getElementById('exp-category').value  = e.category;
  document.getElementById('cat-clear').style.display = 'flex';
  document.getElementById('cat-dropdown').classList.add('hidden');
  const payRadio = document.querySelector(`input[name="payment"][value="${e.payment}"]`);
  if (payRadio) payRadio.checked = true;
  document.getElementById('exp-error').classList.add('hidden');
  document.getElementById('expense-modal').classList.remove('hidden');
};

// ── Save expense ──────────────────────────────────────────────
window.saveExpense = async function () {
  const date        = document.getElementById('exp-date').value;
  const amountVal   = document.getElementById('exp-amount').value;
  const category    = document.getElementById('exp-category').value ||
                      document.getElementById('cat-search').value.trim();
  const payment     = document.querySelector('input[name="payment"]:checked')?.value || 'Cash';
  const description = document.getElementById('exp-description').value.trim();
  const errEl       = document.getElementById('exp-error');

  if (!date || !amountVal || !category) {
    errEl.textContent = 'Date, amount and category are required.';
    errEl.classList.remove('hidden'); return;
  }
  const amount = parseFloat(amountVal);
  if (isNaN(amount) || amount <= 0) {
    errEl.textContent = 'Enter a valid amount.';
    errEl.classList.remove('hidden'); return;
  }

  errEl.classList.add('hidden');
  const btn = document.getElementById('save-expense-btn');
  btn.disabled = true;
  document.getElementById('save-btn-text').textContent = 'Saving...';

  try {
    if (editingId) {
      await updateDoc(doc(db, 'expenses', editingId), { date, amount, category, payment, description });
    } else {
      const voucher = document.getElementById('voucher-number').textContent;
      await addDoc(collection(db, 'expenses'), {
        uid: currentUser.uid, accountId: currentAccountId,
        voucher, date, amount, category, payment, description,
        createdAt: new Date().toISOString()
      });
      voucherCounter++;
    }
    closeModal('expense-modal');
    if (date === currentDate.toISOString().split('T')[0]) loadExpenses();
  } catch (err) {
    errEl.textContent = 'Failed to save. Check your internet.';
    errEl.classList.remove('hidden');
  }
  btn.disabled = false;
  document.getElementById('save-btn-text').textContent = editingId ? 'UPDATE EXPENSE' : 'SAVE EXPENSE';
};

// ── Delete ────────────────────────────────────────────────────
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

// ── Helpers ───────────────────────────────────────────────────
function paymentIcon(p) {
  return { Cash:'💵', UPI:'📱', 'Debit Card':'💳', 'Credit Card':'💳', 'Bank Transfer':'🏦' }[p] || '💰';
}
window.closeModal = function (id) { document.getElementById(id).classList.add('hidden'); };
