/* ============================================================
   P&L (MHXS 18 tartibi) va CASH FLOW (IAS 7, to'g'ri usul).
   Hisob-kitob app.js dagi computePL / computeCashflow da, bu yerda ko'rinish.
   ============================================================ */

function addMonths(month, n) {
  const [y, m] = month.split('-').map(Number);
  return localDate(new Date(y, m - 1 + n, 1)).slice(0, 7);
}

// Taqqoslash davri. Boshlanish oyi tanlanmagan bo'lsa (barcha davr) taqqoslanmaydi.
function comparePeriod(from, to, mode) {
  if (!from) return null;
  const end = to || currentMonth();
  if (end < from) return null;
  if (mode === 'year') return { from: addMonths(from, -12), to: addMonths(end, -12) };
  const [fy, fm] = from.split('-').map(Number);
  const [ty, tm] = end.split('-').map(Number);
  const length = (ty - fy) * 12 + (tm - fm) + 1;
  return { from: addMonths(from, -length), to: addMonths(end, -length) };
}

// Hisobot birinchi ochilganda joriy yil ko'rsatiladi
function defaultPeriod(fromId, toId) {
  const f = document.getElementById(fromId), t = document.getElementById(toId);
  if (f.dataset.ready) return;
  f.dataset.ready = '1';
  if (!f.value && !t.value) { f.value = currentMonth().slice(0, 4) + '-01'; t.value = currentMonth(); }
}

function statementRow(r, hasPrev) {
  const cols = hasPrev ? 4 : 2;
  if (r.cls === 'fs-section' || r.cls === 'fs-group') return `<tr class="${r.cls}"><td colspan="${cols}">${escHtml(r.label)}</td></tr>`;
  if (hasPrev) return balanceRow(r.cls, escHtml(r.label), r.cur, r.prev);
  return `<tr class="${r.cls}"><td>${escHtml(r.label)}</td><td>${balanceNumber(r.cur)}</td></tr>`;
}

function statementSheet(model) {
  const firm = state.firms.find(f => f.id === activeFirmId);
  const hasPrev = !!model.prevLabel;
  return `<div class="fs-sheet">
    <div class="fs-head">
      <div class="fs-firm">${escHtml(firm ? firm.name : '')}</div>
      <div class="fs-title">${escHtml(model.title)}</div>
      <div class="fs-sub">${escHtml(model.period)} · so'mda · qavs ichidagi raqam manfiy · ${escHtml(model.basis)}</div>
    </div>
    <table class="fs-table">
      <thead><tr><th>Modda</th><th>${escHtml(model.curLabel)}</th>${hasPrev
        ? `<th class="fs-prev">${escHtml(model.prevLabel)}</th><th class="fs-diff">O'zgarish</th>` : ''}</tr></thead>
      <tbody>${model.rows.map(r => statementRow(r, hasPrev)).join('')}</tbody>
    </table>
    ${model.footer || ''}
  </div>`;
}

function statementCSV(model, filename) {
  const hasPrev = !!model.prevLabel;
  const rows = [[model.title], ['Davr', model.period], [], ['Modda', model.curLabel].concat(hasPrev ? [model.prevLabel, "O'zgarish"] : [])];
  model.rows.forEach(r => {
    if (r.cls === 'fs-section' || r.cls === 'fs-group') rows.push([r.label]);
    else rows.push([r.label, Math.round(r.cur)].concat(hasPrev ? [Math.round(r.prev), Math.round(r.cur - r.prev)] : []));
  });
  downloadCSV(rows, `${filename}_${today()}.csv`);
  toast('CSV yuklab olindi', 'success');
}

function printStatement(wrapId) {
  const sheet = document.querySelector(`#${wrapId} .fs-sheet`);
  if (!sheet) { toast('Chop etish uchun ma\'lumot yo\'q', 'warning'); return; }
  document.getElementById('printArea').innerHTML = sheet.outerHTML;
  window.print();
}

function ratioCards(cards) {
  return `<div class="fs-ratios">${cards.map(([label, value, hint]) => `<div class="fs-ratio">
    <div class="fs-ratio-label">${label}</div><div class="fs-ratio-value">${value}</div><div class="fs-ratio-hint">${hint}</div></div>`).join('')}</div>`;
}

// ── Foyda va zarar ──
function plModel() {
  const { from, to } = plRange();
  const other = comparePeriod(from, to, document.getElementById('plCompare').value);
  const p = computePL(from, to);
  const q = other ? computePL(other.from, other.to) : null;
  const rows = [];
  const row = (cls, label, pick) => rows.push({ cls, label, cur: pick(p), prev: q ? pick(q) : 0 });
  const head = (cls, label) => rows.push({ cls, label });
  const lines = (section, sign) => {
    const names = new Set(Object.keys(p.lines[section] || {}).concat(Object.keys((q && q.lines[section]) || {})));
    [...names].map(name => ({ name, value: x => sign * ((x.lines[section] || {})[name] || 0) }))
      .sort((a, b) => Math.abs(b.value(p)) - Math.abs(a.value(p)))
      .forEach(l => row('fs-line', l.name, l.value));
  };
  const has = pick => Math.round(pick(p)) || (q && Math.round(pick(q)));

  head('fs-section', 'OPERATSION FAOLIYAT');
  head('fs-group', 'Daromad'); lines('revenue', 1); row('fs-subtotal', 'Jami daromad', x => x.revenue);
  if (has(x => x.cogs)) { head('fs-group', 'Xizmat tannarxi'); lines('cogs', -1); }
  row('fs-total', 'Yalpi foyda', x => x.grossProfit);
  if (has(x => x.opex) || has(x => x.depreciation) || has(x => x.disposal)) {
    head('fs-group', 'Operatsion xarajatlar'); lines('opex', -1);
    if (has(x => x.depreciation)) row('fs-line', 'Amortizatsiya', x => -x.depreciation);
    if (has(x => x.disposal)) row('fs-line', 'Asosiy vosita sotuvi natijasi', x => x.disposal);
  }
  row('fs-total', 'Operatsion foyda', x => x.ebit);
  // Investitsion daromad turi hozircha yo'q, shuning uchun bu oraliq jami operatsion foydaga teng
  row('fs-subtotal', 'Moliyalashtirish va soliqdan oldingi foyda', x => x.ebit);
  if (has(x => x.interest)) { head('fs-section', 'MOLIYALASHTIRISH'); lines('interest', -1); }
  row('fs-total', 'Soliqqacha foyda', x => x.ebt);
  if (has(x => x.tax)) { head('fs-section', 'SOLIQLAR'); lines('tax', -1); }
  row('fs-grand', 'Davr sof foydasi (zarari)', x => x.netProfit);

  return { p, rows, empty: p.empty && (!q || q.empty), title: 'Foyda yoki zarar hisoboti (P&L)', basis: 'hisoblash usuli',
    period: plPeriodLabel(from, to), curLabel: 'Joriy davr', prevLabel: q ? plPeriodLabel(other.from, other.to) : '',
    footer: `<div class="fs-check">Qo'shimcha ko'rsatkich: EBITDA = ${fmt(p.ebitda)}</div>` };
}

function renderPL() {
  defaultPeriod('plMonthFrom', 'plMonthTo');
  const m = plModel();
  const cards = document.getElementById('plCards'), wrap = document.getElementById('plWrap');
  if (m.empty) { cards.innerHTML = ''; wrap.innerHTML = emptyState('📑', 'Ma\'lumot yo\'q', 'Tanlangan davr uchun operatsiya topilmadi'); return; }
  const margin = v => m.p.revenue > 0 ? (v / m.p.revenue * 100).toFixed(1) + '%' : '—';
  cards.innerHTML = ratioCards([
    ['Yalpi marja', margin(m.p.grossProfit), 'Yalpi foyda ÷ daromad'],
    ['Operatsion marja', margin(m.p.ebit), 'Operatsion foyda ÷ daromad'],
    ['Sof marja', margin(m.p.netProfit), 'Sof foyda ÷ daromad'],
    ['EBITDA marja', margin(m.p.ebitda), 'Amortizatsiyagacha']
  ]);
  wrap.innerHTML = statementSheet(m);
}

function exportPLCSV() {
  const m = plModel();
  if (m.empty) { toast('Eksport uchun ma\'lumot yo\'q', 'warning'); return; }
  statementCSV(m, 'pl_hisobot');
}
function printPL() { printStatement('plWrap'); }

// ── Pul oqimi ──
function cashflowModel() {
  const { from, to } = cashflowRange();
  const other = comparePeriod(from, to, document.getElementById('cfCompare').value);
  const cf = computeCashflow(from, to);
  const old = other ? computeCashflow(other.from, other.to) : null;
  const sum = (x, activity, name) => x ? x.pays.filter(p => p.cfActivity === activity && p.category === name).reduce((s, p) => s + p.amount, 0) : 0;
  const rows = [];
  const row = (cls, label, pick) => rows.push({ cls, label, cur: pick(cf), prev: old ? pick(old) : 0 });
  const titles = { operating: 'OPERATSION FAOLIYAT', investing: 'INVESTITSION FAOLIYAT', financing: 'MOLIYAVIY FAOLIYAT' };
  const totals = { operating: 'Operatsion faoliyatdan sof pul', investing: 'Investitsion faoliyatdan sof pul', financing: 'Moliyaviy faoliyatdan sof pul' };
  Object.keys(titles).forEach(a => {
    const names = [...new Set(cf.pays.concat(old ? old.pays : []).filter(p => p.cfActivity === a).map(p => p.category))];
    rows.push({ cls: 'fs-section', label: titles[a] });
    names.sort((x, y) => sum(cf, a, y) - sum(cf, a, x)).forEach(n => rows.push({ cls: 'fs-line', label: n, cur: sum(cf, a, n), prev: sum(old, a, n) }));
    row('fs-total', totals[a], x => x.byActivity[a]);
  });
  row('fs-total', "Pul mablag'larining sof o'zgarishi", x => x.net);
  row('fs-line', 'Davr boshidagi qoldiq', x => x.startBalance);
  if (cf.openingSum || (old && old.openingSum)) row('fs-line', "Kiritilgan boshlang'ich qoldiq", x => x.openingSum);
  row('fs-grand', 'Davr oxiridagi qoldiq', x => x.endBalance);

  const gap = cf.startBalance + cf.openingSum + cf.net - cf.endBalance;
  return { cf, rows, empty: !cf.pays.length && (!old || !old.pays.length), title: "Pul oqimlari to'g'risida hisobot (Cash Flow)", basis: "to'g'ri usul",
    period: plPeriodLabel(from, to), curLabel: 'Joriy davr', prevLabel: old ? plPeriodLabel(other.from, other.to) : '',
    footer: Math.abs(gap) < 1 ? '<div class="fs-check ok">✓ Boshidagi qoldiq + oqim = oxirgi qoldiq</div>'
      : `<div class="fs-check bad">⚠️ Qoldiq mos kelmadi. Farq: ${fmt(gap)}. Hisobga bog'lanmagan to'lov bo'lishi mumkin.</div>` };
}

function renderCashflow() {
  defaultPeriod('cfMonthFrom', 'cfMonthTo');
  const m = cashflowModel(), cf = m.cf;
  const cards = document.getElementById('cashflowCards'), wrap = document.getElementById('cashflowWrap');
  const accountsEl = document.getElementById('cashflowAccountsWrap');
  const chartBox = document.getElementById('cashflowDetailChart').closest('.chart-card');
  if (cashflowDetailChartInstance) { cashflowDetailChartInstance.destroy(); cashflowDetailChartInstance = null; }
  chartBox.style.display = cf.pays.length ? '' : 'none';
  if (m.empty) {
    cards.innerHTML = ''; accountsEl.innerHTML = '';
    wrap.innerHTML = emptyState('📈', 'Ma\'lumot yo\'q', 'Tanlangan davr uchun to\'lov topilmadi');
    return;
  }

  const totalIn = cf.sorted.reduce((s, k) => s + cf.months[k].in, 0);
  const totalOut = cf.sorted.reduce((s, k) => s + cf.months[k].out, 0);
  cards.innerHTML = ratioCards([
    ['Jami kirim', fmt(totalIn), 'Davr ichida kelgan pul'],
    ['Jami chiqim', fmt(totalOut), 'Davr ichida ketgan pul'],
    ['Operatsion pul oqimi', fmt(cf.byActivity.operating), 'Asosiy faoliyatdan'],
    ['Joriy kassa qoldig\'i', fmt(totalCash()), 'Bugungi holat']
  ]);
  wrap.innerHTML = statementSheet(m);

  if (cf.pays.length) {
    const tc = chartColors();
    const set = (label, key, color, fill) => ({ label, data: cf.sorted.map(k => cf.months[k][key] / 1e6),
      borderColor: color, backgroundColor: fill, fill: true, tension: .4, pointRadius: 4 });
    const axis = extra => ({ ticks: { color: tc.tick, font: { family: 'Space Grotesk' }, ...extra }, grid: { color: tc.grid } });
    cashflowDetailChartInstance = new Chart(document.getElementById('cashflowDetailChart'), {
      type: 'line',
      data: { labels: cf.sorted.map(monthLabel), datasets: [
        set('Kirim', 'in', '#24D07A', 'rgba(36,208,122,0.10)'), set('Chiqim', 'out', '#E5636C', 'rgba(229,99,108,0.10)')] },
      options: { responsive: true, maintainAspectRatio: false,
        plugins: { legend: { labels: { color: tc.legend, usePointStyle: true, pointStyle: 'circle', font: { family: 'Space Grotesk', size: 12 } } } },
        scales: { x: axis(), y: axis({ callback: v => v + ' mln' }) } }
    });
  }

  const accs = firmAccounts(true);
  accountsEl.innerHTML = accs.length ? `
    <div class="chart-card" style="margin-top:16px;padding:0;overflow:hidden">
      <div style="padding:14px 20px;background:var(--bg-3)"><strong style="font-size:14px">Hisoblar kesimida joriy qoldiq</strong></div>
      <div class="table-wrap"><table>
        <thead><tr><th>Hisob</th><th>Turi</th><th style="text-align:right">Qoldiq</th></tr></thead>
        <tbody>
          ${accs.map(a => `<tr><td><strong>${escHtml(a.name)}</strong></td>
            <td><span class="badge info">${escHtml(accountTypeLabel(a.accountType))}</span></td>
            <td style="text-align:right;font-weight:600">${fmtSign(accountBalance(a.id))}</td></tr>`).join('')}
          ${inTransitTotal() ? `<tr><td colspan="2">🚚 Yo'ldagi pul</td><td style="text-align:right;font-weight:600">${fmt(inTransitTotal())}</td></tr>` : ''}
          <tr style="border-top:2px solid var(--border);background:var(--bg-3)">
            <td colspan="2"><strong>Jami kassa</strong></td><td style="text-align:right"><strong>${fmt(totalCash())}</strong></td></tr>
        </tbody></table></div></div>` : '';
}

function exportCashflowCSV() {
  const m = cashflowModel();
  if (m.empty) { toast('Eksport uchun ma\'lumot yo\'q', 'warning'); return; }
  statementCSV(m, 'cashflow');
}
function printCashflow() { printStatement('cashflowWrap'); }
