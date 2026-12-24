/* ============================================================
   BOSHQARUV PANELI — rahbar uchun: hozirgi holat, e'tibor
   talab qiladigan ishlar, 30 kunlik pul prognozi.
   ============================================================ */

function addDays(date, n) {
  const [y, m, d] = date.split('-').map(Number);
  return localDate(new Date(y, m - 1, d + n));
}

// To'liq to'lanmagan operatsiyalar (pul hisobiga bog'langan to'lovlar bo'yicha)
function openItems() {
  const now = today(), paid = {};
  state.payments.forEach(p => {
    if (p.accountId && p.paymentDate <= now) paid[p.operationId] = (paid[p.operationId] || 0) + p.amount;
  });
  return firmOperations().map(o => {
    const c = catById(o.categoryId);
    const rest = o.amount - (paid[o.id] || 0);
    return c && rest > 0 ? { type: c.type, due: o.dueDate, accrual: o.accrualDate, rest,
      text: contragentName(o.contragentId) || o.description || c.name } : null;
  }).filter(Boolean);
}

// Keyingi 30 kun. Muddati o'tgan tushum kutilmaydi (ehtiyotkor hisob), muddati o'tgan to'lov esa kiradi.
function cashForecast(items) {
  const now = today(), end = addDays(now, 30);
  const sum = list => list.reduce((s, i) => s + i.rest, 0);
  const inflow = items.filter(i => i.type === 'revenue' && i.due && i.due >= now && i.due <= end);
  const outflow = items.filter(i => i.type === 'expense' && i.due && i.due <= end);
  const noDue = items.filter(i => !i.due);
  const start = totalCash(now);
  return { start, inflow: sum(inflow), outflow: sum(outflow), end: start + sum(inflow) - sum(outflow),
    lateIn: sum(items.filter(i => i.type === 'revenue' && i.due && i.due < now)),
    noDueIn: sum(noDue.filter(i => i.type === 'revenue')), noDueOut: sum(noDue.filter(i => i.type === 'expense')),
    upcoming: outflow.sort((a, b) => a.due.localeCompare(b.due)) };
}

function dashboardAlerts(forecast, items) {
  const now = today(), list = [];
  const add = (level, text, action) => list.push({ level, text, action });
  const overdue = type => items.filter(i => i.type === type && i.due && i.due < now);
  const total = l => fmt(l.reduce((s, i) => s + i.rest, 0));

  if (forecast.start < 0) add('danger', `Pul qoldig'i manfiy: ${fmt(forecast.start)}. Hisoblarning boshlang'ich qoldig'ini tekshiring.`, "showView('hisoblar')");
  else if (forecast.end < 0) add('danger', `30 kun ichida pul yetmaydi: ${fmt(forecast.end)}.`, "showView('debitor')");
  if (overdue('expense').length) add('danger', `Muddati o'tgan to'lovlaringiz: ${overdue('expense').length} ta, ${total(overdue('expense'))}.`, "showView('debitor')");
  if (overdue('revenue').length) add('warning', `Mijozlar kechiktirgan: ${overdue('revenue').length} ta, ${total(overdue('revenue'))}.`, "showView('debitor')");

  const reports = firmReports().filter(r => r.status !== 'Topshirilgan' && r.dueDate && r.dueDate <= addDays(now, 7));
  if (reports.length) add('warning', `Hisobot topshirish muddati yaqin yoki o'tgan: ${reports.length} ta.`, "showView('hisobotlar')");

  payrollAlerts().forEach(a => list.push(a));

  const last = addMonths(currentMonth(), -1);
  if (!activeLock(last) && firmOperations().some(o => monthOf(o.accrualDate) === last)) {
    add('info', `${monthLabel(last)} hali yopilmagan.`, "showView('davr')");
  }
  return list;
}

function dashboardCard(label, value, hint, onclick) {
  const attrs = onclick ? `class="fs-ratio db-click" role="button" tabindex="0" onclick="${onclick}" onkeydown="if(event.key==='Enter')this.click()"` : 'class="fs-ratio"';
  return `<div ${attrs}><div class="fs-ratio-label">${label}</div><div class="fs-ratio-value">${value}</div><div class="fs-ratio-hint">${hint}</div></div>`;
}

function renderDashboard() {
  const now = today(), month = currentMonth();
  const items = openItems();
  const forecast = cashForecast(items);
  const debtors = debtBreakdown('receivables', now);
  const debt = debtors.reduce((s, g) => s + g.total, 0);
  const late = debtors.reduce((s, g) => s + g.items.filter(i => i.due && i.due < now).reduce((t, i) => t + i.rest, 0), 0);
  // balans bilan bir xil: kreditorlik soliqsiz, soliq alohida qator
  const payables = debtBreakdown('payables', now).reduce((s, g) => s + g.total, 0);
  const profit = computePL(month, month).netProfit;
  const before = computePL(addMonths(month, -1), addMonths(month, -1)).netProfit;
  const change = before ? `${profit >= before ? '▲' : '▼'} o'tgan oy: ${fmt(before)}` : 'O\'tgan oyda ma\'lumot yo\'q';
  const red = v => (v < 0 ? `<span class="fs-neg">${fmt(v)}</span>` : fmt(v));

  document.getElementById('dashboardCards').innerHTML =
    dashboardCard('Kassa qoldig\'i', red(forecast.start), 'Bugungi holat', "showView('cashflow')") +
    dashboardCard('Mijozlar qarzi', fmt(debt), late ? `Muddati o'tgan: ${fmt(late)}` : 'Muddati o\'tgan yo\'q', `openDebtModal('receivables','${now}')`) +
    dashboardCard('Bizning qarzimiz', fmt(payables), 'Kreditorlik (soliqsiz)', `openDebtModal('payables','${now}')`) +
    dashboardCard('Shu oy foydasi', red(profit), change, "showView('pl')");

  const alerts = dashboardAlerts(forecast, items);
  document.getElementById('dashboardAlerts').innerHTML = alerts.map(a =>
    `<button class="db-alert ${a.level}" onclick="${a.action}"><span>${escHtml(a.text)}</span><span>›</span></button>`).join('');

  const row = (label, value, cls) => `<tr class="${cls || 'fs-line'}"><td>${label}</td><td>${balanceNumber(value)}</td></tr>`;
  const list = rows => rows.length ? `<table class="fs-table"><tbody>${rows.join('')}</tbody></table>` : '<div class="db-empty">Yo\'q</div>';
  const notes = [
    forecast.lateIn && `Muddati o'tgan ${fmt(forecast.lateIn)} tushum hisobga olinmadi.`,
    (forecast.noDueIn || forecast.noDueOut) && `Muddati kiritilmagan: tushum ${fmt(forecast.noDueIn)}, to'lov ${fmt(forecast.noDueOut)} — prognozga kirmagan.`,
    'Qarz va kredit to\'lovlari, hali yozilmagan xarajatlar kirmaydi.'
  ].filter(Boolean);

  document.getElementById('dashboardInsights').innerHTML = `
    <div class="chart-card db-box"><h3>Keyingi 30 kun</h3>
      ${list([row('Hozirgi qoldiq', forecast.start), row('Kutilayotgan tushum', forecast.inflow),
        row('Qilinadigan to\'lov', -forecast.outflow), row('Kutilayotgan qoldiq', forecast.end, 'fs-grand')])}
      <div class="db-note">${notes.join(' ')}</div></div>
    <div class="chart-card db-box"><h3>Eng katta qarzdorlar</h3>
      ${list(debtors.slice(0, 5).map(g => row(escHtml(g.name), g.total)))}</div>
    <div class="chart-card db-box"><h3>Yaqin to'lovlar</h3>
      ${list(forecast.upcoming.slice(0, 5).map(i => row(`${escHtml(i.text)}<div class="db-note">${formatDate(i.due)}${i.due < now ? ' · muddati o\'tgan' : ''}</div>`, i.rest)))}</div>`;

  const recent = [...firmPayments()].sort((a, b) => (b.paymentDate || '').localeCompare(a.paymentDate || '')).slice(0, 6);
  document.getElementById('recentTransactions').innerHTML = recent.length ? `
    <div class="table-wrap"><table>
      <thead><tr><th>Kategoriya</th><th>Hisob</th><th style="text-align:right">Summa</th></tr></thead>
      <tbody>${recent.map(p => {
        const cat = paymentCategory(p);
        const op = opById(p.operationId);
        const party = op && contragentName(op.contragentId);
        return `<tr>
          <td><div class="tx-party"><div class="tx-av">${escHtml(avatarInitials(party || (cat ? cat.name : '—')))}</div>
            <div><div class="tx-nm">${escHtml(cat ? cat.name : '—')}</div>
            <div class="tx-mt">${formatDate(p.paymentDate)}${party ? ' · ' + escHtml(party) : ''}</div></div></div></td>
          <td>${escHtml((accById(p.accountId) || {}).name || '—')}</td>
          <td style="text-align:right">${fmtSign(paymentSigned(p))}</td></tr>`;
      }).join('')}</tbody></table></div>`
    : emptyState('💳', 'Hali to\'lov yo\'q', 'Kassa bo\'limidan birinchi kirim yoki chiqimni qo\'shing — dashboard jonlanadi');

  updateChart();
  updateCategoryChart();
}
