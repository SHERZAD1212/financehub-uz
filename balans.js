/* ============================================================
   BALANS — moliyaviy holat to'g'risida hisobot (IAS 1 tartibida):
   aylanma / uzoq muddatli bo'linishi, taqqoslash davri, koeffitsiyentlar.
   Raqamlar bazadagi firm_balance_sheet dan olinadi.
   ============================================================ */

// Qarz va kreditlarda qaytarish muddati kiritilmaydi: qarzlar qisqa, bank krediti uzoq muddatli deb olinadi
const BALANCE_LAYOUT = [
  { title: 'AKTIVLAR', total: 'Jami aktivlar', totalKey: 'assets', groups: [
    { title: 'Aylanma aktivlar', total: 'Jami aylanma aktivlar', key: 'ca', lines: [
      ['Pul mablag\'lari', 'assets', 'cash'], ['Yo\'ldagi pul', 'assets', 'in_transit'],
      ['Debitorlik qarzi', 'assets', 'receivables', 'receivables'], ['Berilgan avanslar', 'assets', 'advances_paid'],
      ['Berilgan qarzlar', 'assets', 'loan_receivable']] },
    { title: 'Uzoq muddatli aktivlar', total: 'Jami uzoq muddatli aktivlar', key: 'nca', lines: [
      ['Asosiy vositalar (qoldiq qiymat)', 'assets', 'fixed_assets_net']] }
  ] },
  { title: 'KAPITAL', total: 'Jami kapital', totalKey: 'equity', groups: [
    { key: 'eq', lines: [
      ['Ustav kapitali', 'equity', 'paid_in_capital'], ['Investitsiyalar', 'equity', 'investments'],
      ['Boshlang\'ich qoldiq', 'equity', 'opening_balance'], ['Taqsimlanmagan foyda', 'equity', 'retained_earnings']] }
  ] },
  { title: 'MAJBURIYATLAR', total: 'Jami majburiyatlar', totalKey: 'liabilities', groups: [
    { title: 'Uzoq muddatli majburiyatlar', total: 'Jami uzoq muddatli majburiyatlar', key: 'ncl', lines: [
      ['Bank kreditlari', 'liabilities', 'credit_payable']] },
    { title: 'Qisqa muddatli majburiyatlar', total: 'Jami qisqa muddatli majburiyatlar', key: 'cl', lines: [
      ['Kreditorlik qarzi', 'liabilities', 'payables', 'payables'], ['To\'lanmagan soliqlar', 'liabilities', 'tax_payable'],
      ['Olingan avanslar', 'liabilities', 'advances_received'], ['Olingan qarzlar', 'liabilities', 'loan_payable']] }
  ] }
];

let balanceRequest = 0;

function balanceNumber(n) {
  const v = Math.round(Number(n) || 0);
  if (!v) return '—';
  const s = Math.abs(v).toLocaleString('ru-RU');
  return v < 0 ? `<span class="fs-neg">(${s})</span>` : s;
}

// Taqqoslash sanasi: o'tgan oy yoki o'tgan yil oxiri
function compareDate(asOf, mode) {
  const [y, m] = asOf.split('-').map(Number);
  return mode === 'year' ? `${y - 1}-12-31` : localDate(new Date(y, m - 1, 0));
}

function balanceValue(b, section, key) { return Number((b[section] || {})[key]) || 0; }
function balanceSum(b, group) { return group.lines.reduce((s, [, section, key]) => s + balanceValue(b, section, key), 0); }

function balanceRow(cls, label, cur, prev, attrs) {
  const diff = cur - prev;
  const pct = prev && diff ? `<small>${diff > 0 ? '▲' : '▼'} ${Math.abs(diff / prev * 100).toFixed(1)}%</small>` : '';
  return `<tr class="${cls}" ${attrs || ''}><td>${label}</td><td>${balanceNumber(cur)}</td>
    <td class="fs-prev">${balanceNumber(prev)}</td><td class="fs-diff">${balanceNumber(diff)} ${pct}</td></tr>`;
}

function balanceTable(b, p, asOf, compare) {
  let body = '';
  BALANCE_LAYOUT.forEach(section => {
    body += `<tr class="fs-section"><td colspan="4">${section.title}</td></tr>`;
    section.groups.forEach(g => {
      const lines = g.lines.filter(([, s, k]) => Math.round(balanceValue(b, s, k)) || Math.round(balanceValue(p, s, k)));
      if (!lines.length) return;   // bo'sh guruh ko'rsatilmaydi
      if (g.title) body += `<tr class="fs-group"><td colspan="4">${g.title}</td></tr>`;
      lines.forEach(([label, s, k, debt]) => {
        body += balanceRow('fs-line' + (debt ? ' fs-open' : ''),
          debt ? `${label} <span class="fs-more">ko'rish ›</span>` : label,
          balanceValue(b, s, k), balanceValue(p, s, k),
          debt ? `onclick="openDebtModal('${debt}', '${asOf}')" tabindex="0" onkeydown="if(event.key==='Enter')this.click()"` : '');
      });
      if (g.total) body += balanceRow('fs-subtotal', g.total, balanceSum(b, g), balanceSum(p, g));
    });
    body += balanceRow('fs-total', section.total, balanceValue(b, section.totalKey, 'total'), balanceValue(p, section.totalKey, 'total'));
  });
  body += balanceRow('fs-grand', 'Jami kapital va majburiyatlar',
    balanceValue(b, 'equity', 'total') + balanceValue(b, 'liabilities', 'total'),
    balanceValue(p, 'equity', 'total') + balanceValue(p, 'liabilities', 'total'));
  return `<table class="fs-table">
    <thead><tr><th>Modda</th><th>${formatDate(asOf)}</th><th class="fs-prev">${formatDate(compare)}</th><th class="fs-diff">O'zgarish</th></tr></thead>
    <tbody>${body}</tbody></table>`;
}

function balanceRatios(b) {
  const current = balanceSum(b, BALANCE_LAYOUT[0].groups[0]);
  const shortDebt = balanceSum(b, BALANCE_LAYOUT[2].groups[1]);
  const assets = balanceValue(b, 'assets', 'total');
  const card = (label, value, hint) => `<div class="fs-ratio"><div class="fs-ratio-label">${label}</div>
    <div class="fs-ratio-value">${value}</div><div class="fs-ratio-hint">${hint}</div></div>`;
  return `<div class="fs-ratios">
    ${card('Joriy likvidlik', shortDebt > 0 ? (current / shortDebt).toFixed(2) : '—', 'Aylanma aktiv ÷ qisqa muddatli qarz')}
    ${card('Sof aylanma kapital', fmt(current - shortDebt), 'Aylanma aktiv − qisqa muddatli qarz')}
    ${card('Qarz ulushi', assets > 0 ? (balanceValue(b, 'liabilities', 'total') / assets * 100).toFixed(1) + '%' : '—', 'Majburiyat ÷ jami aktiv')}
    ${card('O\'z kapitali ulushi', assets > 0 ? (balanceValue(b, 'equity', 'total') / assets * 100).toFixed(1) + '%' : '—', 'Kapital ÷ jami aktiv')}
  </div>`;
}

async function renderBalans() {
  const dateEl = document.getElementById('balansDate');
  if (dateEl && !dateEl.value) dateEl.value = today();
  const asOf = (dateEl && dateEl.value) || today();
  const compare = compareDate(asOf, document.getElementById('balansCompare').value);
  const wrap = document.getElementById('balansWrap');
  wrap.innerHTML = skeletonRows(10);

  const request = ++balanceRequest;
  const [cur, prev] = await Promise.all([asOf, compare].map(d => sb.rpc('firm_balance_sheet', { f: activeFirmId, as_of: d })));
  if (request !== balanceRequest) return;   // eskirgan javob
  const error = cur.error || prev.error;
  if (error) { wrap.innerHTML = emptyState('⚠️', 'Balansni hisoblab bo\'lmadi', error.message); return; }

  const b = cur.data, p = prev.data;
  const firm = state.firms.find(f => f.id === activeFirmId);
  const check = Number(b.balance_check) || 0;
  const ok = Math.abs(check) < 1;
  const cashWarning = balanceValue(b, 'assets', 'cash') < 0
    ? `<div class="fs-note warn">⚠️ Pul qoldig'i manfiy: ${fmt(balanceValue(b, 'assets', 'cash'))}. Hisoblarning boshlang'ich qoldig'i kiritilmagan yoki to'lov noto'g'ri yozilgan bo'lishi mumkin.</div>` : '';

  wrap.innerHTML = `
    ${cashWarning}
    ${balanceRatios(b)}
    <div class="fs-sheet">
      <div class="fs-head">
        <div class="fs-firm">${escHtml(firm ? firm.name : '')}</div>
        <div class="fs-title">Moliyaviy holat to'g'risida hisobot (balans)</div>
        <div class="fs-sub">${formatDate(asOf)} holatiga · so'mda · qavs ichidagi raqam manfiy</div>
      </div>
      ${balanceTable(b, p, asOf, compare)}
      <div class="fs-check ${ok ? 'ok' : 'bad'}">${ok ? '✓ Aktivlar = Kapital + Majburiyatlar'
        : '⚠️ Balans yopilmadi. Farq: ' + fmt(check)}</div>
    </div>`;
}

function printBalans() {
  const sheet = document.querySelector('#balansWrap .fs-sheet');
  if (!sheet) return;
  document.getElementById('printArea').innerHTML = sheet.outerHTML;
  window.print();
}
