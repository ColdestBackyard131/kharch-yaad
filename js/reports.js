import { auth, db } from './firebase-config.js';
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js";
import { collection, query, where, getDocs, getDoc, doc } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";

let currentUser = null;
let userProfile = null;
let reportData = [];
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

  // Apply extra filters
  if (category && category !== 'all') reportData = reportData.filter(e => e.category === category);
  if (payment && payment !== 'all') reportData = reportData.filter(e => e.payment === payment);

  // Sort by date
  reportData.sort((a, b) => a.date.localeCompare(b.date));

  document.getElementById('report-loading').classList.add('hidden');

  if (reportData.length === 0) {
    document.getElementById('report-empty').classList.remove('hidden');
    return;
  }

  renderReport(reportData, type);
  document.getElementById('report-results').classList.remove('hidden');
};

function renderReport(data, type) {
  const currency = userProfile.currency || '₹';
  const total = data.reduce((s, e) => s + e.amount, 0);
  const highest = Math.max(...data.map(e => e.amount));
  const avg = total / data.length;

  document.getElementById('rpt-total').textContent = `${currency}${total.toLocaleString('en-IN')}`;
  document.getElementById('rpt-count').textContent = data.length;
  document.getElementById('rpt-highest').textContent = `${currency}${highest.toLocaleString('en-IN')}`;
  document.getElementById('rpt-avg').textContent = `${currency}${Math.round(avg).toLocaleString('en-IN')}`;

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

  // Detail table
  const detBody = document.getElementById('detail-table-body');
  detBody.innerHTML = '';
  data.forEach(e => {
    const tr = document.createElement('tr');
    tr.innerHTML = `<td style="font-family:monospace;font-size:0.75rem">${e.voucher}</td><td>${formatDate(e.date)}</td><td>${e.category}</td><td>${e.description || '—'}</td><td>${e.payment}</td><td><strong>${currency}${e.amount.toLocaleString('en-IN')}</strong></td>`;
    detBody.appendChild(tr);
  });
}

// ===== EXPORT PDF =====
window.exportPDF = function () {
  const { jsPDF } = window.jspdf;
  const pdf = new jsPDF();
  const currency = userProfile.currency || '₹';
  const total = reportData.reduce((s, e) => s + e.amount, 0);

  pdf.setFontSize(20);
  pdf.setTextColor(108, 99, 255);
  pdf.text('Kharch Yaad', 14, 20);
  pdf.setFontSize(12);
  pdf.setTextColor(100);
  pdf.text('Har Kharch, Yaad Rahe', 14, 28);
  pdf.setDrawColor(108, 99, 255);
  pdf.line(14, 32, 196, 32);

  pdf.setFontSize(11);
  pdf.setTextColor(0);
  pdf.text(`Report Period: ${reportData[0]?.date || ''} to ${reportData[reportData.length - 1]?.date || ''}`, 14, 42);
  pdf.text(`Total Expenses: ${currency}${total.toLocaleString('en-IN')}`, 14, 50);
  pdf.text(`Total Transactions: ${reportData.length}`, 14, 58);

  pdf.autoTable({
    startY: 66,
    head: [['Voucher', 'Date', 'Category', 'Description', 'Payment', 'Amount']],
    body: reportData.map(e => [e.voucher, e.date, e.category, e.description || '—', e.payment, `${currency}${e.amount.toLocaleString('en-IN')}`]),
    headStyles: { fillColor: [108, 99, 255], textColor: 255, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [243, 240, 255] },
    foot: [['', '', '', '', 'TOTAL', `${currency}${total.toLocaleString('en-IN')}`]],
    footStyles: { fillColor: [108, 99, 255], textColor: 255, fontStyle: 'bold' }
  });

  pdf.save(`KharchYaad_Report_${new Date().toISOString().split('T')[0]}.pdf`);
};

// ===== EXPORT EXCEL =====
window.exportExcel = function () {
  const currency = userProfile.currency || '₹';
  const total = reportData.reduce((s, e) => s + e.amount, 0);

  // Sheet 1: Details
  const detailData = [
    ['Voucher', 'Date', 'Category', 'Description', 'Payment Method', 'Amount'],
    ...reportData.map(e => [e.voucher, e.date, e.category, e.description || '', e.payment, e.amount]),
    ['', '', '', '', 'TOTAL', total]
  ];

  // Sheet 2: Category Summary
  const catMap = {};
  reportData.forEach(e => { catMap[e.category] = catMap[e.category] || { count: 0, amount: 0 }; catMap[e.category].count++; catMap[e.category].amount += e.amount; });
  const catData = [['Category', 'Transactions', 'Total Amount'], ...Object.entries(catMap).sort((a, b) => b[1].amount - a[1].amount).map(([c, v]) => [c, v.count, v.amount])];

  // Sheet 3: Payment Summary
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
  const rows = [['Voucher', 'Date', 'Category', 'Description', 'Payment', 'Amount']];
  reportData.forEach(e => rows.push([e.voucher, e.date, e.category, e.description || '', e.payment, e.amount]));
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
