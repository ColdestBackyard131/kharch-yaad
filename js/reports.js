import { auth, db } from './firebase-config.js';
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js";
import { collection, query, where, getDocs, getDoc, doc } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";

let currentUser = null;
let userProfile = null;
let reportData = [];
let incomeData = [];
let pieChartInstance = null;
let barChartInstance = null;

onAuthStateChanged(auth, async (user) => {
  if (!user) { window.location.href = 'index.html'; return; }
  currentUser = user;
  const snap = await getDoc(doc(db, 'users', user.uid));
  userProfile = snap.exists() ? snap.data() : {};
  initReports();
});

async function initReports() {
  populateYears();
  setDefaultDates();
  await loadAccountOptions();
  await loadCategoryOptions();
}

function populateYears() {
  const now = new Date();
  ['monthly-year', 'yearly-year'].forEach(id => {
    const sel = document.getElementById(id);
    for (let y = now.getFullYear(); y >= now.getFullYear() - 5; y--) {
      const opt = document.createElement('option');
      opt.value = y; opt.textContent = y;
      sel.appendChild(opt);
    }
  });
  // Set current month
  document.getElementById('monthly-month').value = now.getMonth();
}

function setDefaultDates() {
  const now = new Date();
  const y = now.getFullYear(), m = now.getMonth();
  document.getElementById('custom-from').value = new Date(y, m, 1).toISOString().split('T')[0];
  document.getElementById('custom-to').value = now.toISOString().split('T')[0];
}

async function loadAccountOptions() {
  const q = query(collection(db, 'expenseAccounts'), where('uid', '==', currentUser.uid));
  const snap = await getDocs(q);
  ['monthly-account', 'yearly-account', 'custom-account'].forEach(id => {
    const sel = document.getElementById(id);
    snap.forEach(d => {
      const opt = document.createElement('option');
      opt.value = d.id;
      opt.textContent = `${d.data().icon} ${d.data().name}`;
      sel.appendChild(opt);
    });
  });
}

async function loadCategoryOptions() {
  const cats = ['Grocery','Vegetables & Fruits','Milk & Dairy','Household Items','Electricity Bill','Water Bill','Gas / LPG','Internet Bill','Mobile Recharge','Rent','Maintenance','Petrol','Diesel','CNG','Vehicle Repair','Vehicle Service','Insurance','Parking / Toll','Public Transport','Taxi / Auto / Cab','School Fees','College Fees','Tuition / Coaching','Books & Stationery','Online Courses','Loan Repayment','EMI','Credit Card Payment','Investment','Insurance Premium','Medicine','Doctor / Consultation','Hospital','Dental','Health Insurance','Restaurant','Food Delivery','Snacks & Tea','Clothing','Electronics','Online Shopping','Personal Items','Children','Parents','Gifts','Festival / Function','Subscription','Donation / Charity','Miscellaneous'];
  const sel = document.getElementById('custom-category');
  cats.forEach(c => { const opt = document.createElement('option'); opt.value = c; opt.textContent = c; sel.appendChild(opt); });
}

// ===== GENERATE REPORT =====
window.generateReport = async function (type) {
  document.getElementById('report-results').classList.add('hidden');
  document.getElementById('report-empty').classList.add('hidden');
  document.getElementById('report-loading').classList.remove('hidden');

  let fromDate, toDate, accountId, category, payment;

  if (type === 'monthly') {
    const m = parseInt(document.getElementById('monthly-month').value);
    const y = parseInt(document.getElementById('monthly-year').value);
    fromDate = new Date(y, m, 1).toISOString().split('T')[0];
    toDate = new Date(y, m + 1, 0).toISOString().split('T')[0];
    accountId = document.getElementById('monthly-account').value;
  } else if (type === 'yearly') {
    const y = parseInt(document.getElementById('yearly-year').value);
    fromDate = `${y}-01-01`;
    toDate = `${y}-12-31`;
    accountId = document.getElementById('yearly-account').value;
  } else {
    fromDate = document.getElementById('custom-from').value;
    toDate = document.getElementById('custom-to').value;
    accountId = document.getElementById('custom-account').value;
    category = document.getElementById('custom-category').value;
    payment = document.getElementById('custom-payment').value;
  }

  let q = query(collection(db, 'expenses'), where('uid', '==', currentUser.uid), where('date', '>=', fromDate), where('date', '<=', toDate));
  if (accountId && accountId !== 'all') q = query(collection(db, 'expenses'), where('uid', '==', currentUser.uid), where('accountId', '==', accountId), where('date', '>=', fromDate), where('date', '<=', toDate));

  const snap = await getDocs(q);
  reportData = [];
  snap.forEach(d => reportData.push({ id: d.id, ...d.data() }));

  // Fetch incomes for same period — simple query, sort client-side
  let iq = query(collection(db, 'incomes'), where('uid', '==', currentUser.uid), where('date', '>=', fromDate), where('date', '<=', toDate));
  if (accountId && accountId !== 'all') iq = query(collection(db, 'incomes'), where('uid', '==', currentUser.uid), where('accountId', '==', accountId), where('date', '>=', fromDate), where('date', '<=', toDate));
  const iSnap = await getDocs(iq);
  incomeData = [];
  iSnap.forEach(d => incomeData.push({ id: d.id, ...d.data() }));
  incomeData.sort((a, b) => a.date.localeCompare(b.date));

  // Apply extra filters
  if (category && category !== 'all') reportData = reportData.filter(e => e.category === category);
  if (payment && payment !== 'all') reportData = reportData.filter(e => e.payment === payment);

  // Sort by date
  reportData.sort((a, b) => a.date.localeCompare(b.date));

  document.getElementById('report-loading').classList.add('hidden');

  if (reportData.length === 0 && incomeData.length === 0) {
    document.getElementById('report-empty').classList.remove('hidden');
    return;
  }

  renderReport(reportData, type);
  document.getElementById('report-results').classList.remove('hidden');
};

function renderReport(data, type) {
  const currency = userProfile.currency || '₹';
  const total = data.reduce((s, e) => s + e.amount, 0);
  const totalIncome = incomeData.reduce((s, i) => s + i.amount, 0);
  const highest = data.length ? Math.max(...data.map(e => e.amount)) : 0;
  const avg = data.length ? total / data.length : 0;

  document.getElementById('rpt-total').textContent   = `${currency}${total.toLocaleString('en-IN')}`;
  document.getElementById('rpt-count').textContent   = data.length;
  document.getElementById('rpt-highest').textContent = `${currency}${highest.toLocaleString('en-IN')}`;
  document.getElementById('rpt-avg').textContent     = `${currency}${Math.round(avg).toLocaleString('en-IN')}`;
  document.getElementById('rpt-income').textContent  = `${currency}${totalIncome.toLocaleString('en-IN')}`;
  document.getElementById('rpt-balance').textContent = `${currency}${(totalIncome - total).toLocaleString('en-IN')}`;
  document.getElementById('rpt-balance').style.color = (totalIncome - total) >= 0 ? '#16a34a' : '#dc2626';

  // Category breakdown
  const catMap = {};
  data.forEach(e => {
    catMap[e.category] = catMap[e.category] || { count: 0, amount: 0 };
    catMap[e.category].count++;
    catMap[e.category].amount += e.amount;
  });

  // Pie chart
  const labels = Object.keys(catMap);
  const amounts = labels.map(l => catMap[l].amount);
  const colors = generateColors(labels.length);

  if (pieChartInstance) pieChartInstance.destroy();
  pieChartInstance = new Chart(document.getElementById('pie-chart'), {
    type: 'doughnut',
    data: { labels, datasets: [{ data: amounts, backgroundColor: colors, borderWidth: 2, borderColor: '#fff' }] },
    options: {
      responsive: true,
      plugins: {
        legend: { position: 'bottom', labels: { font: { size: 11 }, padding: 12 } },
        tooltip: { callbacks: { label: ctx => ` ${currency}${ctx.parsed.toLocaleString('en-IN')} (${((ctx.parsed / total) * 100).toFixed(1)}%)` } }
      }
    }
  });

  // Bar chart for yearly
  if (type === 'yearly') {
    const monthMap = {};
    data.forEach(e => {
      const m = e.date.substring(0, 7);
      monthMap[m] = (monthMap[m] || 0) + e.amount;
    });
    const mLabels = Object.keys(monthMap).sort();
    const mData = mLabels.map(m => monthMap[m]);
    const mNames = mLabels.map(m => new Date(m + '-01').toLocaleDateString('en-IN', { month: 'short' }));

    if (barChartInstance) barChartInstance.destroy();
    barChartInstance = new Chart(document.getElementById('bar-chart'), {
      type: 'bar',
      data: { labels: mNames, datasets: [{ label: 'Monthly Expenses', data: mData, backgroundColor: '#6c63ff', borderRadius: 6 }] },
      options: {
        responsive: true,
        plugins: { legend: { display: false } },
        scales: { y: { ticks: { callback: v => `${currency}${v.toLocaleString('en-IN')}` } } }
      }
    });
    document.getElementById('bar-chart-card').style.display = 'block';
  } else {
    document.getElementById('bar-chart-card').style.display = 'none';
  }

  // Category table
  const catBody = document.getElementById('category-table-body');
  catBody.innerHTML = '';
  Object.entries(catMap).sort((a, b) => b[1].amount - a[1].amount).forEach(([cat, v]) => {
    const tr = document.createElement('tr');
    tr.innerHTML = `<td>${cat}</td><td>${v.count}</td><td><strong>${currency}${v.amount.toLocaleString('en-IN')}</strong></td>`;
    catBody.appendChild(tr);
  });

  // Detail table — merge expenses + incomes, sort by date, show running balance
  const detBody = document.getElementById('detail-table-body');
  detBody.innerHTML = '';

  // Build merged list
  const merged = [
    ...data.map(e => ({ ...e, _type: 'expense' })),
    ...incomeData.map(i => ({ ...i, _type: 'income' }))
  ].sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt));

  let balance = 0;
  merged.forEach(row => {
    const tr = document.createElement('tr');
    if (row._type === 'income') {
      balance += row.amount;
      tr.className = 'income-row';
      tr.innerHTML = `<td style="font-family:monospace;font-size:0.75rem">💰 RCV</td><td>${formatDate(row.date)}</td><td>Received Amount</td><td>From: ${row.receivedFrom}${row.note ? ' — ' + row.note : ''}</td><td>${row.payment}</td><td style="color:#16a34a"><strong>+${currency}${row.amount.toLocaleString('en-IN')}</strong></td><td style="color:${balance>=0?'#16a34a':'#dc2626'}"><strong>${currency}${balance.toLocaleString('en-IN')}</strong></td>`;
    } else {
      balance -= row.amount;
      tr.innerHTML = `<td style="font-family:monospace;font-size:0.75rem">${row.voucher}</td><td>${formatDate(row.date)}</td><td>${row.category}</td><td>${row.description || '—'}</td><td>${row.payment}</td><td><strong>${currency}${row.amount.toLocaleString('en-IN')}</strong></td><td style="color:${balance>=0?'#16a34a':'#dc2626'}"><strong>${currency}${balance.toLocaleString('en-IN')}</strong></td>`;
    }
    detBody.appendChild(tr);
  });
}

// ===== EXPORT PDF =====
window.exportPDF = function () {
  const { jsPDF } = window.jspdf;
  const pdf = new jsPDF();

  // Use plain Rs. instead of ₹ — jsPDF default font doesn't support it
  const fmt = n => `Rs.${Number(n).toLocaleString('en-IN')}`;
  const total = reportData.reduce((s, e) => s + e.amount, 0);
  const totalIncome = incomeData.reduce((s, i) => s + i.amount, 0);

  const merged = [
    ...reportData.map(e => ({ ...e, _type: 'expense' })),
    ...incomeData.map(i => ({ ...i, _type: 'income' }))
  ].sort((a, b) => a.date.localeCompare(b.date));

  // Derive actual date range from merged data
  const allDates = merged.map(r => r.date).sort();
  const fromDate = allDates[0] || '';
  const toDate   = allDates[allDates.length - 1] || '';

  const M = 19; // 0.75 inch margin in mm
  const pageW = 210;
  const contentW = pageW - M * 2; // 172mm

  pdf.setFontSize(20); pdf.setTextColor(108, 99, 255);
  pdf.text('Kharch Yaad', M, 20);
  pdf.setFontSize(12); pdf.setTextColor(100);
  pdf.text('Har Kharch, Yaad Rahe', M, 28);
  pdf.setDrawColor(108, 99, 255); pdf.line(M, 32, pageW - M, 32);
  pdf.setFontSize(11); pdf.setTextColor(0);
  pdf.text(`Report Period: ${fromDate} to ${toDate}`, M, 42);
  pdf.text(`Total Expenses: ${fmt(total)}`, M, 50);
  pdf.text(`Total Received: ${fmt(totalIncome)}`, M, 58);
  pdf.text(`Balance: ${fmt(totalIncome - total)}`, M, 66);

  let bal = 0;
  const body = merged.map(row => {
    if (row._type === 'income') {
      bal += row.amount;
      return [
        'RCV',
        row.date,
        `Received from ${row.receivedFrom}`,
        row.note || '-',
        row.payment,
        `+${fmt(row.amount)}`,
        fmt(bal)
      ];
    }
    bal -= row.amount;
    return [
      row.voucher || '-',
      row.date,
      row.category,
      row.description || '-',
      row.payment,
      fmt(row.amount),
      fmt(bal)
    ];
  });

  // Column widths must sum to contentW (172mm)
  pdf.autoTable({
    startY: 74,
    margin: { left: M, right: M },
    head: [['Voucher', 'Date', 'Category', 'Description', 'Payment', 'Amount', 'Balance']],
    body,
    styles: { font: 'helvetica', fontSize: 9, cellPadding: 3 },
    headStyles: { fillColor: [108, 99, 255], textColor: 255, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [243, 240, 255] },
    columnStyles: {
      0: { cellWidth: 30 },
      1: { cellWidth: 22 },
      2: { cellWidth: 28 },
      3: { cellWidth: 28 },
      4: { cellWidth: 18 },
      5: { cellWidth: 23, halign: 'right' },
      6: { cellWidth: 23, halign: 'right' }
    },
    foot: [['', '', '', '', 'TOTAL', fmt(total), fmt(totalIncome - total)]],
    footStyles: { fillColor: [108, 99, 255], textColor: 255, fontStyle: 'bold' }
  });
  pdf.save(`KharchYaad_Report_${new Date().toISOString().split('T')[0]}.pdf`);
};

// ===== EXPORT EXCEL =====
window.exportExcel = function () {
  const currency = userProfile.currency || '₹';
  const total = reportData.reduce((s, e) => s + e.amount, 0);
  const totalIncome = incomeData.reduce((s, i) => s + i.amount, 0);

  const merged = [
    ...reportData.map(e => ({ ...e, _type: 'expense' })),
    ...incomeData.map(i => ({ ...i, _type: 'income' }))
  ].sort((a, b) => a.date.localeCompare(b.date));

  let bal = 0;
  const detailData = [
    ['Voucher', 'Date', 'Category / Source', 'Description', 'Payment Method', 'Amount', 'Balance'],
    ...merged.map(row => {
      if (row._type === 'income') { bal += row.amount; return ['RCV', row.date, `Received from ${row.receivedFrom}`, row.note || '', row.payment, row.amount, bal]; }
      bal -= row.amount;
      return [row.voucher, row.date, row.category, row.description || '', row.payment, -row.amount, bal];
    }),
    ['', '', '', '', 'TOTAL EXPENSE', total, ''],
    ['', '', '', '', 'TOTAL RECEIVED', totalIncome, ''],
    ['', '', '', '', 'BALANCE', totalIncome - total, '']
  ];

  const catMap = {};
  reportData.forEach(e => { catMap[e.category] = catMap[e.category] || { count: 0, amount: 0 }; catMap[e.category].count++; catMap[e.category].amount += e.amount; });
  const catData = [['Category', 'Transactions', 'Total Amount'], ...Object.entries(catMap).sort((a, b) => b[1].amount - a[1].amount).map(([c, v]) => [c, v.count, v.amount])];

  const payMap = {};
  reportData.forEach(e => { payMap[e.payment] = payMap[e.payment] || { count: 0, amount: 0 }; payMap[e.payment].count++; payMap[e.payment].amount += e.amount; });
  const payData = [['Payment Method', 'Transactions', 'Total Amount'], ...Object.entries(payMap).map(([p, v]) => [p, v.count, v.amount])];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(detailData), 'Expense Details');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(catData), 'Category Summary');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(payData), 'Payment Summary');
  XLSX.writeFile(wb, `KharchYaad_Report_${new Date().toISOString().split('T')[0]}.xlsx`);
};

// ===== EXPORT CSV =====
window.exportCSV = function () {
  const merged = [
    ...reportData.map(e => ({ ...e, _type: 'expense' })),
    ...incomeData.map(i => ({ ...i, _type: 'income' }))
  ].sort((a, b) => a.date.localeCompare(b.date));

  const rows = [['Voucher', 'Date', 'Category / Source', 'Description', 'Payment', 'Amount', 'Balance']];
  let bal = 0;
  merged.forEach(row => {
    if (row._type === 'income') { bal += row.amount; rows.push(['RCV', row.date, `Received from ${row.receivedFrom}`, row.note || '', row.payment, row.amount, bal]); }
    else { bal -= row.amount; rows.push([row.voucher, row.date, row.category, row.description || '', row.payment, row.amount, bal]); }
  });
  const csv = rows.map(r => r.map(v => `"${v}"`).join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `KharchYaad_Report_${new Date().toISOString().split('T')[0]}.csv`;
  a.click();
};

// ===== TABS =====
window.switchReportTab = function (tab, el) {
  document.querySelectorAll('.report-tab').forEach(t => t.classList.remove('active'));
  el.classList.add('active');
  ['monthly', 'yearly', 'custom'].forEach(t => {
    document.getElementById(`tab-${t}`).classList.toggle('hidden', t !== tab);
  });
  document.getElementById('report-results').classList.add('hidden');
  document.getElementById('report-empty').classList.add('hidden');
};

// ===== HELPERS =====
function formatDate(d) { return new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }); }

function generateColors(n) {
  const palette = ['#6c63ff','#ff6584','#43e97b','#f59e0b','#3b82f6','#ec4899','#10b981','#f97316','#8b5cf6','#06b6d4','#84cc16','#ef4444'];
  return Array.from({ length: n }, (_, i) => palette[i % palette.length]);
}
