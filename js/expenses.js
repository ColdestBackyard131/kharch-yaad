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
let allIncomes       = [];
let editingId        = null;
let deletingId       = null;
let deletingFrom     = 'day';
let voucherCounter   = 1;

// ── Category data ─────────────────────────────────────────────
const CATEGORIES = [
  { group: '🏠 Household',      items: ['Grocery','Vegetables & Fruits','Milk & Dairy','Household Items','Electricity Bill','Water Bill','Gas / LPG','Internet Bill','Mobile Recharge','Rent','Maintenance'] },
  { group: '🚗 Transportation',  items: ['Petrol','Diesel','CNG','Vehicle Repair','Vehicle Service','Insurance','Parking / Toll','Public Transport','Taxi / Auto / Cab'] },
  { group: '🎓 Education',       items: ['School Fees','College Fees','Tuition / Coaching','Books & Stationery','Online Courses'] },
  { group: '💰 Financial',       items: ['Loan Repayment','EMI','Credit Card Payment','Investment','Insurance Premium'] },
  { group: '🏥 Health',          items: ['Medicine','Doctor / Consultation','Hospital','Dental','Health Insurance'] },
  { group: '🍔 Food',            items: ['Restaurant','Food Delivery','Snacks & Tea'] },
  { group: '🛍️ Shopping',        items: ['Clothing','Electronics','Online Shopping','Personal Items'] },
  { group: '👨👩👧 Family',      items: ['Children','Parents','Gifts','Festival / Function'] },
  { group: '📦 Other',           items: ['Subscription','Donation / Charity','Miscellaneous'] },
];
const ALL_CATS = CATEGORIES.flatMap(g => g.items);

// ── Category picker ───────────────────────────────────────────
function renderCatDropdown(filter) {
  const dd = document.getElementById('cat-dropdown');
  dd.innerHTML = '';
  const q = (filter || '').toLowerCase().trim();
  if (q) {
    const matches = ALL_CATS.filter(c => c.toLowerCase().includes(q));
    if (matches.length === 0) {
      addCatItem(dd, `➕ Use "${filter}"`, filter, true);
    } else {
      matches.forEach(c => addCatItem(dd, c, c, false));
      if (!ALL_CATS.includes(filter)) addCatItem(dd, `➕ Use "${filter}"`, filter, true);
    }
  } else {
    CATEGORIES.forEach(g => {
      const grp = document.createElement('div');
      grp.className = 'cat-group-label';
      grp.textContent = g.group;
      dd.appendChild(grp);
      g.items.forEach(c => addCatItem(dd, c, c, false));
    });
  }
  dd.classList.remove('hidden');
}

function addCatItem(dd, label, value, isCustom) {
  const item = document.createElement('div');
  item.className = 'cat-item' + (isCustom ? ' cat-custom' : '');
  item.textContent = label;
  item.onclick = () => catSelect(value);
  dd.appendChild(item);
}

window.catSearch = function () {
  const val = document.getElementById('cat-search').value;
  document.getElementById('cat-clear').style.display = val ? 'flex' : 'none';
  document.getElementById('exp-category').value = '';
  renderCatDropdown(val);
};
window.catOpen = function () { renderCatDropdown(document.getElementById('cat-search').value); };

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
document.addEventListener('click', e => {
  if (!e.target.closest('.cat-picker-group'))
    document.getElementById('cat-dropdown')?.classList.add('hidden');
});

// ── Auth guard ────────────────────────────────────────────────
onAuthStateChanged(auth, async (user) => {
  if (!user) { window.location.href = 'index.html'; return; }
  currentUser = user;
  const snap = await getDoc(doc(db, 'users', user.uid));
  userProfile = snap.exists() ? snap.data() : {};
  await loadAccounts();
  setDateDisplay();
  loadExpenses();
});

// ── Accounts ──────────────────────────────────────────────────
async function loadAccounts() {
  const snap = await getDocs(query(
    collection(db, 'expenseAccounts'), where('uid', '==', currentUser.uid)));
  const sel = document.getElementById('account-select');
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
  document.getElementById('date-picker').value = currentDate.toISOString().split('T')[0];
}
window.onDatePicked = function () {
  const val = document.getElementById('date-picker').value;
  if (val) { currentDate = new Date(val + 'T00:00:00'); loadExpenses(); }
};
window.changeDate = function (dir) {
  currentDate.setDate(currentDate.getDate() + dir);
  setDateDisplay();
  loadExpenses();
};

// ── Load day expenses ─────────────────────────────────────────
async function loadExpenses() {
  if (!currentAccountId) return;
  const dateStr = currentDate.toISOString().split('T')[0];
  // Simple query without orderBy to avoid index requirement
  const [expSnap, incSnap] = await Promise.all([
    getDocs(query(
      collection(db, 'expenses'),
      where('uid',       '==', currentUser.uid),
      where('accountId', '==', currentAccountId),
      where('date',      '==', dateStr),
      orderBy('createdAt', 'asc'))),
    getDocs(query(
      collection(db, 'incomes'),
      where('uid',  '==', currentUser.uid),
      where('date', '==', dateStr)))
  ]);
  allExpenses = [];
  allIncomes  = [];
  expSnap.forEach(d => allExpenses.push({ id: d.id, ...d.data() }));
  incSnap.forEach(d => allIncomes.push({ id: d.id, ...d.data() }));
  // filter client-side by date as safety net (in case date field mismatch)
  allIncomes = allIncomes.filter(i => i.date === dateStr);
  allIncomes.sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || ''));
  // Derive counter from max existing voucher to avoid duplicates after deletions
  voucherCounter = 1;
  allExpenses.forEach(e => {
    const match = e.voucher && e.voucher.match(/-0*(\d+)$/);
    if (match) voucherCounter = Math.max(voucherCounter, parseInt(match[1]) + 1);
  });
  renderExpenses(allExpenses, allIncomes);
  // sync date input with exp-date modal default
  document.getElementById('exp-date').value = currentDate.toISOString().split('T')[0];
}

function renderExpenses(list, incomes = []) {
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
    document.getElementById('expenses-summary').textContent = '0 entries';
  } else {
    empty.style.display  = 'none';
    footer.style.display = 'flex';
    let total = 0;
    list.forEach(e => { total += e.amount; container.appendChild(makeExpenseCard(e, currency, false)); });
    document.getElementById('daily-total').textContent      = `${currency}${total.toLocaleString('en-IN')}`;
    document.getElementById('daily-count').textContent      = `${list.length} expense${list.length !== 1 ? 's' : ''}`;
    document.getElementById('day-footer-total').textContent = `${currency}${total.toLocaleString('en-IN')}`;
    document.getElementById('expenses-summary').textContent = `${list.length} · ${currency}${total.toLocaleString('en-IN')}`;
  }

  // Received section — always visible
  const recList    = document.getElementById('received-list');
  const recSummary = document.getElementById('received-summary');
  recList.innerHTML = '';

  if (incomes.length === 0) {
    recSummary.textContent = '0 entries';
    recList.innerHTML = '<div class="empty-state" style="padding:20px"><div class="empty-icon">💰</div><div class="empty-text">No received amounts</div><div class="empty-sub">Tap + ADD RECEIVED to add</div></div>';
  } else {
    const totalIncome = incomes.reduce((s, i) => s + i.amount, 0);
    recSummary.textContent = `${incomes.length} · +${currency}${totalIncome.toLocaleString('en-IN')}`;
    incomes.forEach(inc => recList.appendChild(makeIncomeCard(inc, currency)));
  }
}

function makeIncomeCard(inc, currency) {
  const card = document.createElement('div');
  card.className = 'income-card';
  card.innerHTML = `
    <div class="expense-card-left">
      <div class="income-badge">💰 RECEIVED</div>
      <div class="expense-cat">From: ${inc.receivedFrom}</div>
      <div class="expense-desc">${inc.note || '—'}</div>
      <div class="expense-payment">${paymentIcon(inc.payment)} ${inc.payment}</div>
    </div>
    <div class="expense-card-right">
      <div class="income-amount">+${currency}${inc.amount.toLocaleString('en-IN')}</div>
      <div class="expense-actions">
        <button class="edit-btn" onclick="openEditIncome('${inc.id}')">✏️</button>
        <button class="del-btn"  onclick="deleteIncome('${inc.id}')">🗑️</button>
      </div>
    </div>`;
  return card;
}

function makeExpenseCard(e, currency, showDate) {
  const card = document.createElement('div');
  card.className = 'expense-card';
  card.innerHTML = `
    <div class="expense-card-left">
      ${showDate ? `<div class="expense-date-badge">${formatDate(e.date)}</div>` : ''}
      <div class="expense-voucher">${e.voucher}</div>
      <div class="expense-cat">${e.category}</div>
      <div class="expense-desc">${e.description || '—'}</div>
      <div class="expense-payment">${paymentIcon(e.payment)} ${e.payment}</div>
    </div>
    <div class="expense-card-right">
      <div class="expense-amount">${currency}${e.amount.toLocaleString('en-IN')}</div>
      <div class="expense-actions">
        <button class="edit-btn" onclick="openEditExpense('${e.id}')">✏️</button>
        <button class="del-btn"  onclick="openDeleteExpense('${e.id}','${showDate ? 'search' : 'day'}')">🗑️</button>
      </div>
    </div>`;
  return card;
}

function formatDate(d) {
  if (!d) return '';
  const [y, m, day] = d.split('-');
  const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  return `${day} ${months[parseInt(m)-1]} ${y}`;
}

// ── Search old expenses ───────────────────────────────────────
window.openSearch = function () {
  document.getElementById('search-results').classList.add('hidden');
  document.getElementById('search-results-list').innerHTML = '';
  document.getElementById('search-modal').classList.remove('hidden');
};

window.runSearch = async function () {
  const keyword = document.getElementById('s-keyword').value.trim().toLowerCase();
  const cat     = document.getElementById('s-category').value;
  const from    = document.getElementById('s-from').value;
  const to      = document.getElementById('s-to').value;
  const minAmt  = parseFloat(document.getElementById('s-min').value) || 0;
  const maxAmt  = parseFloat(document.getElementById('s-max').value) || Infinity;
  const pay     = document.getElementById('s-payment').value;

  const btn = document.querySelector('#search-modal .btn-primary');
  btn.textContent = '⏳ Searching...';
  btn.disabled = true;

  // Base query — always filter by user
  let q = query(
    collection(db, 'expenses'),
    where('uid', '==', currentUser.uid),
    orderBy('date', 'desc')
  );

  // Add accountId filter only if a specific account is selected
  if (currentAccountId) {
    q = query(
      collection(db, 'expenses'),
      where('uid',       '==', currentUser.uid),
      where('accountId', '==', currentAccountId),
      orderBy('date', 'desc')
    );
  }

  const snap = await getDocs(q);
  const currency = userProfile.currency || '₹';
  let results = [];

  snap.forEach(d => {
    const e = { id: d.id, ...d.data() };
    if (cat     && e.category !== cat)                          return;
    if (from    && e.date < from)                               return;
    if (to      && e.date > to)                                 return;
    if (e.amount < minAmt || e.amount > maxAmt)                 return;
    if (pay     && e.payment !== pay)                           return;
    if (keyword && !e.category.toLowerCase().includes(keyword)
                && !(e.description||'').toLowerCase().includes(keyword)) return;
    results.push(e);
  });

  btn.textContent = '🔍 Search';
  btn.disabled = false;

  const total = results.reduce((s, e) => s + e.amount, 0);
  const countEl = document.getElementById('search-results-count');
  const totalEl = document.getElementById('search-results-total');
  const listEl  = document.getElementById('search-results-list');

  countEl.textContent = `${results.length} result${results.length !== 1 ? 's' : ''}`;
  totalEl.textContent = `Total: ${currency}${total.toLocaleString('en-IN')}`;
  listEl.innerHTML = '';

  if (results.length === 0) {
    listEl.innerHTML = '<div class="empty-state" style="padding:20px"><div class="empty-icon">🔍</div><div class="empty-text">No expenses found</div></div>';
  } else {
    results.forEach(e => listEl.appendChild(makeExpenseCard(e, currency, true)));
  }

  document.getElementById('search-results').classList.remove('hidden');
};

window.toggleSection = function (which) {
  const body  = document.getElementById(`${which}-body`);
  const arrow = document.getElementById(`${which}-arrow`);
  const open  = body.style.display === 'block' || body.style.display === '';
  body.style.display = open ? 'none' : 'block';
  arrow.textContent  = open ? '▼' : '▲';
};

window.toggleReceived = function () { window.toggleSection('received'); };

// ── Add Income ────────────────────────────────────────────────
let editingIncomeId = null;

window.openAddIncome = function () {
  editingIncomeId = null;
  document.getElementById('income-modal-title').textContent = '💰 Add Received Amount';
  document.getElementById('save-income-text').textContent   = 'SAVE RECEIVED AMOUNT';
  document.getElementById('inc-date').value   = currentDate.toISOString().split('T')[0];
  document.getElementById('inc-amount').value = '';
  document.getElementById('inc-from').value   = '';
  document.getElementById('inc-note').value   = '';
  document.querySelector('input[name="inc-payment"][value="Cash"]').checked = true;
  document.getElementById('inc-error').classList.add('hidden');
  document.getElementById('income-modal').classList.remove('hidden');
};

window.openEditIncome = function (id) {
  const inc = allIncomes.find(x => x.id === id);
  if (!inc) return;
  editingIncomeId = id;
  document.getElementById('income-modal-title').textContent = '✏️ Edit Received Amount';
  document.getElementById('save-income-text').textContent   = 'UPDATE RECEIVED AMOUNT';
  document.getElementById('inc-date').value   = inc.date;
  document.getElementById('inc-amount').value = inc.amount;
  document.getElementById('inc-from').value   = inc.receivedFrom;
  document.getElementById('inc-note').value   = inc.note || '';
  const payRadio = document.querySelector(`input[name="inc-payment"][value="${inc.payment}"]`);
  if (payRadio) payRadio.checked = true;
  document.getElementById('inc-error').classList.add('hidden');
  document.getElementById('income-modal').classList.remove('hidden');
};

window.saveIncome = async function () {
  const date         = document.getElementById('inc-date').value;
  const amountVal    = document.getElementById('inc-amount').value;
  const receivedFrom = document.getElementById('inc-from').value.trim();
  const payment      = document.querySelector('input[name="inc-payment"]:checked')?.value || 'Cash';
  const note         = document.getElementById('inc-note').value.trim();
  const errEl        = document.getElementById('inc-error');

  if (!date || !amountVal || !receivedFrom) {
    errEl.textContent = 'Date, amount and received from are required.';
    errEl.classList.remove('hidden'); return;
  }
  const amount = parseFloat(amountVal);
  if (isNaN(amount) || amount <= 0) {
    errEl.textContent = 'Enter a valid amount.';
    errEl.classList.remove('hidden'); return;
  }

  errEl.classList.add('hidden');
  const btn = document.getElementById('save-income-btn');
  btn.disabled = true;
  document.getElementById('save-income-text').textContent = 'Saving...';

  try {
    if (editingIncomeId) {
      await updateDoc(doc(db, 'incomes', editingIncomeId), { date, amount, receivedFrom, payment, note });
    } else {
      await addDoc(collection(db, 'incomes'), {
        uid: currentUser.uid, accountId: currentAccountId,
        date, amount, receivedFrom, payment, note,
        createdAt: new Date().toISOString()
      });
    }
    closeModal('income-modal');
    loadExpenses();
  } catch (err) {
    errEl.textContent = 'Failed to save. Check your internet.';
    errEl.classList.remove('hidden');
  }
  btn.disabled = false;
  document.getElementById('save-income-text').textContent = editingIncomeId ? 'UPDATE RECEIVED AMOUNT' : 'SAVE RECEIVED AMOUNT';
};

window.deleteIncome = async function (id) {
  if (!confirm('Delete this income entry?')) return;
  await deleteDoc(doc(db, 'incomes', id));
  loadExpenses();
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
  // look in allExpenses first, then search results
  const e = allExpenses.find(x => x.id === id);
  if (!e) return;
  editingId = id;
  document.getElementById('expense-modal-title').textContent = 'Edit Expense';
  document.getElementById('save-btn-text').textContent       = 'UPDATE EXPENSE';
  document.getElementById('voucher-number').textContent      = e.voucher;
  document.getElementById('exp-date').value        = e.date;
  document.getElementById('exp-amount').value      = e.amount;
  document.getElementById('exp-description').value = e.description || '';
  document.getElementById('cat-search').value      = e.category;
  document.getElementById('exp-category').value    = e.category;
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
window.openDeleteExpense = function (id, from = 'day') {
  deletingId   = id;
  deletingFrom = from;
  document.getElementById('delete-modal').classList.remove('hidden');
};

window.confirmDelete = async function () {
  if (!deletingId) return;
  await deleteDoc(doc(db, 'expenses', deletingId));
  closeModal('delete-modal');
  deletingId = null;
  if (deletingFrom === 'search') {
    runSearch(); // refresh search results
  } else {
    loadExpenses();
  }
};

// ── Helpers ───────────────────────────────────────────────────
function paymentIcon(p) {
  return { Cash:'💵', UPI:'📱', 'Debit Card':'💳', 'Credit Card':'💳', 'Bank Transfer':'🏦' }[p] || '💰';
}
window.closeModal = function (id) { document.getElementById(id).classList.add('hidden'); };
