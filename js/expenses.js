import { auth, db } from './firebase-config.js';
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js";
import {
  collection, query, where, getDocs, addDoc, updateDoc,
  deleteDoc, doc, getDoc, orderBy
} from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";

let currentUser      = null;
let userProfile      = null;
let currentAccountId = null;
let allExpenses      = [];
let allIncomes       = [];
let editingId        = null;
let editingIncomeId  = null;
let deletingId       = null;
let deletingFrom     = 'expense';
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
  { group: '👨‍👩‍👧 Family',        items: ['Children','Parents','Gifts','Festival / Function'] },
  { group: '📦 Other',          items: ['Subscription','Donation / Charity','Miscellaneous'] },
];
const ALL_CATS = CATEGORIES.flatMap(g => g.items);

// ── Local date helper (avoids UTC off-by-one for IST users) ──
function localDateStr() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
}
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
  loadAllEntries();
});

// ── Accounts ──────────────────────────────────────────────────
async function loadAccounts() {
  const snap = await getDocs(query(
    collection(db, 'expenseAccounts'), where('uid', '==', currentUser.uid)));
  const sel = document.getElementById('account-select');
  sel.innerHTML = '';
  if (snap.empty) {
    const opt = document.createElement('option');
    opt.value = '';
    opt.textContent = 'No accounts — go to Dashboard to create one';
    sel.appendChild(opt);
    currentAccountId = '';
    document.getElementById('page-account-name').textContent = 'No Accounts';
    document.getElementById('unified-list').innerHTML =
      '<div class="empty-state"><div class="empty-icon">📁</div><div class="empty-text">No expense accounts found</div><div class="empty-sub"><a href="dashboard.html">Go to Dashboard</a> to create one</div></div>';
    return;
  }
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
  loadAllEntries();
};

// ── Load ALL entries for this account ─────────────────────────
async function loadAllEntries() {
  if (!currentAccountId) return;
  document.getElementById('unified-list').innerHTML =
    '<div class="loading-text" style="padding:20px;text-align:center">⏳ Loading...</div>';
  try {
    const [expSnap, incSnap] = await Promise.all([
      getDocs(query(collection(db, 'expenses'),
        where('uid',       '==', currentUser.uid),
        where('accountId', '==', currentAccountId))),
      getDocs(query(collection(db, 'incomes'),
        where('uid',       '==', currentUser.uid),
        where('accountId', '==', currentAccountId)))
    ]);
    allExpenses = [];
    allIncomes  = [];
    expSnap.forEach(d => allExpenses.push({ id: d.id, ...d.data(), _type: 'expense' }));
    incSnap.forEach(d => allIncomes.push({ id: d.id, ...d.data(), _type: 'income' }));

    // compute next voucher counter
    voucherCounter = 1;
    allExpenses.forEach(e => {
      const match = e.voucher && e.voucher.match(/-0*(\d+)$/);
      if (match) voucherCounter = Math.max(voucherCounter, parseInt(match[1]) + 1);
    });

    applyFilters();
  } catch (err) {
    console.error('loadAllEntries error:', err);
  }
}

// ── Filter + Render ───────────────────────────────────────────
window.applyFilters = function () {
  const keyword = (document.getElementById('f-keyword')?.value || '').trim().toLowerCase();
  const from    = document.getElementById('f-from')?.value || '';
  const to      = document.getElementById('f-to')?.value || '';
  const type    = document.getElementById('f-type')?.value || '';
  const pay     = document.getElementById('f-payment')?.value || '';

  const merged = [
    ...allExpenses.filter(e => {
      if (type === 'income') return false;
      if (from && e.date < from) return false;
      if (to   && e.date > to)   return false;
      if (pay  && e.payment !== pay) return false;
      if (keyword && !e.category.toLowerCase().includes(keyword)
                  && !(e.description || '').toLowerCase().includes(keyword)) return false;
      return true;
    }),
    ...allIncomes.filter(i => {
      if (type === 'expense') return false;
      if (from && i.date < from) return false;
      if (to   && i.date > to)   return false;
      if (pay  && i.payment !== pay) return false;
      if (keyword && !(i.receivedFrom || '').toLowerCase().includes(keyword)
                  && !(i.note || '').toLowerCase().includes(keyword)) return false;
      return true;
    })
  ];

  // Sort newest first: by date desc, then createdAt desc
  merged.sort((a, b) => {
    const dateDiff = b.date.localeCompare(a.date);
    if (dateDiff !== 0) return dateDiff;
    return (b.createdAt || '').localeCompare(a.createdAt || '');
  });

  renderUnifiedList(merged);
};

window.clearFilters = function () {
  document.getElementById('f-keyword').value  = '';
  document.getElementById('f-from').value     = '';
  document.getElementById('f-to').value       = '';
  document.getElementById('f-type').value     = '';
  document.getElementById('f-payment').value  = '';
  applyFilters();
};

function renderUnifiedList(merged) {
  const currency = userProfile.currency || '₹';
  const list     = document.getElementById('unified-list');
  list.innerHTML = '';

  // Summary bar
  const expTotal = merged.filter(r => r._type === 'expense').reduce((s, e) => s + e.amount, 0);
  const incTotal = merged.filter(r => r._type === 'income').reduce((s, i) => s + i.amount, 0);
  document.getElementById('u-count').textContent         = `${merged.length} entr${merged.length !== 1 ? 'ies' : 'y'}`;
  document.getElementById('u-expense-total').textContent = `Exp: ${currency}${expTotal.toLocaleString('en-IN')}`;
  document.getElementById('u-income-total').textContent  = `Rcv: +${currency}${incTotal.toLocaleString('en-IN')}`;

  if (merged.length === 0) {
    list.innerHTML = '<div class="empty-state"><div class="empty-icon">📋</div><div class="empty-text">No entries found</div><div class="empty-sub">Tap ➕ to add an expense or 💰 to add received amount</div></div>';
    return;
  }

  // Group by date
  const groups = {};
  merged.forEach(row => {
    if (!groups[row.date]) groups[row.date] = [];
    groups[row.date].push(row);
  });

  Object.keys(groups).sort((a, b) => b.localeCompare(a)).forEach(date => {
    // Date header
    const header = document.createElement('div');
    header.className = 'list-date-header';
    const dayTotal = groups[date]
      .filter(r => r._type === 'expense').reduce((s, e) => s + e.amount, 0);
    const dayIncome = groups[date]
      .filter(r => r._type === 'income').reduce((s, i) => s + i.amount, 0);
    const dateEl = document.createElement('span');
    dateEl.textContent = formatDate(date);
    const totEl = document.createElement('span');
    totEl.className = 'list-date-total';
    totEl.textContent = dayIncome > 0
      ? `−${currency}${dayTotal.toLocaleString('en-IN')}  +${currency}${dayIncome.toLocaleString('en-IN')}`
      : `−${currency}${dayTotal.toLocaleString('en-IN')}`;
    header.append(dateEl, totEl);
    list.appendChild(header);

    groups[date].forEach(row => {
      list.appendChild(row._type === 'income'
        ? makeIncomeCard(row, currency)
        : makeExpenseCard(row, currency));
    });
  });
}

// ── Cards ─────────────────────────────────────────────────────
function makeExpenseCard(e, currency) {
  const card = document.createElement('div');
  card.className = 'expense-card';

  const left = document.createElement('div');
  left.className = 'expense-card-left';
  const voucher = document.createElement('div'); voucher.className = 'expense-voucher'; voucher.textContent = e.voucher;
  const cat  = document.createElement('div'); cat.className  = 'expense-cat';     cat.textContent  = e.category;
  const desc = document.createElement('div'); desc.className = 'expense-desc';    desc.textContent = e.description || '—';
  const pay  = document.createElement('div'); pay.className  = 'expense-payment'; pay.textContent  = `${paymentIcon(e.payment)} ${e.payment}`;
  left.append(voucher, cat, desc, pay);

  const right = document.createElement('div');
  right.className = 'expense-card-right';
  const amt     = document.createElement('div'); amt.className = 'expense-amount'; amt.textContent = `${currency}${e.amount.toLocaleString('en-IN')}`;
  const actions = document.createElement('div'); actions.className = 'expense-actions';
  const editBtn = document.createElement('button'); editBtn.className = 'edit-btn'; editBtn.textContent = '✏️'; editBtn.onclick = () => openEditExpense(e.id);
  const delBtn  = document.createElement('button'); delBtn.className  = 'del-btn';  delBtn.textContent  = '🗑️'; delBtn.onclick  = () => openDeleteExpense(e.id);
  actions.append(editBtn, delBtn);
  right.append(amt, actions);

  card.append(left, right);
  return card;
}

function makeIncomeCard(inc, currency) {
  const card = document.createElement('div');
  card.className = 'income-card';

  const left = document.createElement('div');
  left.className = 'expense-card-left';
  const badge = document.createElement('div'); badge.className = 'income-badge'; badge.textContent = '💰 RECEIVED';
  const cat  = document.createElement('div'); cat.className  = 'expense-cat';     cat.textContent  = `From: ${inc.receivedFrom}`;
  const desc = document.createElement('div'); desc.className = 'expense-desc';    desc.textContent = inc.note || '—';
  const pay  = document.createElement('div'); pay.className  = 'expense-payment'; pay.textContent  = `${paymentIcon(inc.payment)} ${inc.payment}`;
  left.append(badge, cat, desc, pay);

  const right = document.createElement('div');
  right.className = 'expense-card-right';
  const amt     = document.createElement('div'); amt.className = 'income-amount'; amt.textContent = `+${currency}${inc.amount.toLocaleString('en-IN')}`;
  const actions = document.createElement('div'); actions.className = 'expense-actions';
  const editBtn = document.createElement('button'); editBtn.className = 'edit-btn'; editBtn.textContent = '✏️'; editBtn.onclick = () => openEditIncome(inc.id);
  const delBtn  = document.createElement('button'); delBtn.className  = 'del-btn';  delBtn.textContent  = '🗑️'; delBtn.onclick  = () => deleteIncome(inc.id);
  actions.append(editBtn, delBtn);
  right.append(amt, actions);

  card.append(left, right);
  return card;
}

// ── Add / Edit Income ─────────────────────────────────────────
window.openAddIncome = function () {
  editingIncomeId = null;
  document.getElementById('income-modal-title').textContent = '💰 Add Received Amount';
  document.getElementById('save-income-text').textContent   = 'SAVE RECEIVED AMOUNT';
  document.getElementById('inc-date').value   = localDateStr();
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
        createdAt: localDateStr() + 'T' + new Date().toTimeString().slice(0,8)
      });
    }
    closeModal('income-modal');
    loadAllEntries();
  } catch (err) {
    errEl.textContent = 'Failed to save. Check your internet.';
    errEl.classList.remove('hidden');
  }
  btn.disabled = false;
  document.getElementById('save-income-text').textContent = editingIncomeId ? 'UPDATE RECEIVED AMOUNT' : 'SAVE RECEIVED AMOUNT';
};

window.deleteIncome = function (id) {
  deletingId   = id;
  deletingFrom = 'income';
  document.getElementById('delete-modal-title').textContent = 'Delete Received Amount?';
  document.getElementById('delete-modal-msg').textContent   = 'Are you sure you want to delete this received amount? This cannot be undone.';
  document.getElementById('delete-modal').classList.remove('hidden');
};

// ── Add / Edit Expense ────────────────────────────────────────
window.openAddExpense = function () {
  editingId = null;
  document.getElementById('expense-modal-title').textContent = 'Add Expense';
  document.getElementById('save-btn-text').textContent       = 'SAVE EXPENSE';
  document.getElementById('exp-amount').value      = '';
  document.getElementById('exp-description').value = '';
  document.getElementById('exp-date').value        = localDateStr();
  document.querySelector('input[name="payment"][value="Cash"]').checked = true;
  document.getElementById('exp-error').classList.add('hidden');
  catClear();
  const dateStr = localDateStr().replace(/-/g, '');
  document.getElementById('voucher-number').textContent = `EXP-${dateStr}-${String(voucherCounter).padStart(4,'0')}`;
  document.getElementById('expense-modal').classList.remove('hidden');
};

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
  document.getElementById('cat-search').value      = e.category;
  document.getElementById('exp-category').value    = e.category;
  document.getElementById('cat-clear').style.display = 'flex';
  document.getElementById('cat-dropdown').classList.add('hidden');
  const payRadio = document.querySelector(`input[name="payment"][value="${e.payment}"]`);
  if (payRadio) payRadio.checked = true;
  document.getElementById('exp-error').classList.add('hidden');
  document.getElementById('expense-modal').classList.remove('hidden');
};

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
        createdAt: localDateStr() + 'T' + new Date().toTimeString().slice(0,8)
      });
      voucherCounter++;
    }
    closeModal('expense-modal');
    loadAllEntries();
  } catch (err) {
    errEl.textContent = 'Failed to save. Check your internet.';
    errEl.classList.remove('hidden');
  }
  btn.disabled = false;
  document.getElementById('save-btn-text').textContent = editingId ? 'UPDATE EXPENSE' : 'SAVE EXPENSE';
};

// ── Delete ────────────────────────────────────────────────────
window.openDeleteExpense = function (id) {
  deletingId   = id;
  deletingFrom = 'expense';
  document.getElementById('delete-modal-title').textContent = 'Delete Expense?';
  document.getElementById('delete-modal-msg').textContent   = 'Are you sure you want to delete this expense? This cannot be undone.';
  document.getElementById('delete-modal').classList.remove('hidden');
};

window.confirmDelete = async function () {
  if (!deletingId) return;
  const id   = deletingId;
  const from = deletingFrom;
  deletingId   = null;
  deletingFrom = 'expense';
  closeModal('delete-modal');
  if (from === 'income') {
    await deleteDoc(doc(db, 'incomes', id));
  } else {
    await deleteDoc(doc(db, 'expenses', id));
  }
  loadAllEntries();
};

// ── Helpers ───────────────────────────────────────────────────
function formatDate(d) {
  if (!d) return '';
  const [y, m, day] = d.split('-');
  const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  return `${day} ${months[parseInt(m)-1]} ${y}`;
}
function paymentIcon(p) {
  return { Cash:'💵', UPI:'📱', 'Debit Card':'💳', 'Credit Card':'💳', 'Bank Transfer':'🏦' }[p] || '💰';
}
window.closeModal = function (id) { document.getElementById(id).classList.add('hidden'); };
