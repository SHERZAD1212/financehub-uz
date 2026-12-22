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

// Koeffitsiyentlar: pastdagi ixcham qator
function balanceRatios(b) {
  const current = balanceSum(b, BALANCE_LAYOUT[0].groups[0]);
  const shortDebt = balanceSum(b, BALANCE_LAYOUT[2].groups[1]);
  const assets = balanceValue(b, 'assets', 'total');
  const liquidity = shortDebt > 0 ? current / shortDebt : null;
  const debtShare = assets > 0 ? balanceValue(b, 'liabilities', 'total') / assets * 100 : null;
  const item = (level, label, value) => `<div class="bl-ratio ${level}"><span>${label}</span><strong>${value}</strong></div>`;
  return `<div class="bl-ratios">
    ${item(liquidity === null || liquidity >= 1.5 ? 'good' : liquidity >= 1 ? 'mid' : 'bad', 'Qarzni to\'lay olish', liquidity === null ? 'qarz yo\'q' : liquidity.toFixed(1) + '×')}
    ${item(current - shortDebt >= 0 ? 'good' : 'bad', 'Erkin aylanma mablag\'', fmt(current - shortDebt))}
    ${debtShare === null ? '' : item(debtShare <= 50 ? 'good' : debtShare <= 75 ? 'mid' : 'bad', 'Qarz ulushi', debtShare.toFixed(0) + '%')}
  </div>`;
}

// O'zgarish belgisi. Majburiyatda o'sish yomon, shuning uchun rang teskari.
function balanceDelta(cur, prev, inverse) {
  const diff = Math.round(cur - prev);
  if (!diff) return '';
  const good = inverse ? diff < 0 : diff > 0;
  return `<span class="bl-delta ${good ? 'up' : 'down'}">${diff > 0 ? '▲' : '▼'} ${Math.abs(diff).toLocaleString('ru-RU')}</span>`;
}

const BALANCE_COLORS = {
  assets: ['#0F9D63', '#2F80ED', '#7C5CDB', '#12A5B8', '#8BB828', '#5B6B8C'],
  liabilities: ['#E8920C', '#E5563C', '#D9457A', '#B7791F', '#C2410C'],
  equity: ['#2F80ED', '#12A5B8', '#7C5CDB', '#5B6B8C']
};
let balanceCharts = [];

// Bo'lim qatorlari: rang, qiymat va o'tgan davr qiymati
function balanceItems(sectionKey, b, p) {
  const section = BALANCE_LAYOUT.find(x => x.totalKey === sectionKey);
  return section.groups.flatMap(g => g.lines)
    .filter(([, s, k]) => Math.round(balanceValue(b, s, k)) || Math.round(balanceValue(p, s, k)))
    .map(([label, s, k, debt], i) => ({ label, debt, value: balanceValue(b, s, k), prev: balanceValue(p, s, k),
      color: BALANCE_COLORS[sectionKey][i % BALANCE_COLORS[sectionKey].length] }));
}

function balanceRows(items, asOf, inverse) {
  return items.map(it => {
    const attrs = it.debt ? `class="bl-row click" role="button" tabindex="0" onclick="openDebtModal('${it.debt}', '${asOf}')" onkeydown="if(event.key==='Enter')this.click()"` : 'class="bl-row"';
    return `<div ${attrs}><i style="background:${it.value < 0 ? '#D64545' : it.color}"></i>
      <span>${it.label}${it.debt ? ' <u>kimlar ›</u>' : ''}</span>
      <div><strong class="${it.value < 0 ? 'neg' : ''}">${it.value < 0 ? '−' : ''}${Math.abs(Math.round(it.value)).toLocaleString('ru-RU')}</strong>${balanceDelta(it.value, it.prev, inverse)}</div></div>`;
  }).join('');
}

function balanceColumn(title, total, prevTotal, chartId, hasSlices, body) {
  return `<div class="bl-col">
    <div class="bl-col-head"><h3>${title}</h3><div><strong>${total < 0 ? '−' : ''}${fmt(total).replace('−', '')}</strong>${balanceDelta(total, prevTotal)}</div></div>
    <div class="bl-donut">${hasSlices ? `<canvas id="${chartId}"></canvas>` : '<div class="db-empty">Diagramma uchun musbat summa yo\'q</div>'}</div>
    ${body || '<div class="db-empty">Hozircha yozuv yo\'q</div>'}
  </div>`;
}

function drawDonut(id, items) {
  const canvas = document.getElementById(id);
  if (!canvas) return;
  const sum = items.reduce((s, x) => s + x.value, 0);
  balanceCharts.push(new Chart(canvas, {
    type: 'doughnut',
    data: { labels: items.map(x => x.label), datasets: [{ data: items.map(x => x.value), backgroundColor: items.map(x => x.color), borderColor: '#FFFFFF', borderWidth: 3 }] },
    options: { responsive: true, maintainAspectRatio: false, cutout: '66%',
      plugins: { legend: { display: false }, tooltip: { callbacks: { label: c => ` ${fmt(c.raw)} (${(c.raw / sum * 100).toFixed(0)}%)` } } } }
  }));
}

function balanceEmpty(asOf) {
  return `<div class="bl-empty">
    <div class="bl-empty-icon">⚖️</div>
    <h3>${formatDate(asOf)} holatiga balans bo'sh</h3>
    <p>Bu firmada hali pul, qarz yoki mulk yozilmagan. Quyidagilardan birini kiriting, balans o'zi to'ladi.</p>
    <div class="bl-empty-actions">
      <button class="btn btn-primary buxgalter-only" onclick="showView('hisoblar')">1. Boshlang'ich qoldiq kiritish</button>
      <button class="btn btn-secondary buxgalter-only" onclick="openQuickEntryModal()">2. Kirim yoki chiqim yozish</button>
      <button class="btn btn-secondary" onclick="showView('moliyalash')">3. Kapital va qarzlar</button>
    </div></div>`;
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
  const filled = x => BALANCE_LAYOUT.some(sec => sec.groups.some(g => g.lines.some(([, s, k]) => Math.round(balanceValue(x, s, k)))));
  if (!filled(b) && !filled(p)) { wrap.innerHTML = balanceEmpty(asOf); return; }

  const firm = state.firms.find(f => f.id === activeFirmId);
  const check = Number(b.balance_check) || 0;
  const ok = Math.abs(check) < 1;
  const cash = balanceValue(b, 'assets', 'cash');
  const assets = balanceItems('assets', b, p);
  const debts = balanceItems('liabilities', b, p);
  const own = balanceItems('equity', b, p);
  // doira diagrammaga faqat musbat summalar tushadi
  const assetSlices = assets.filter(x => x.value > 0);
  const sourceSlices = debts.concat(own).filter(x => x.value > 0);
  const total = (x, key) => balanceValue(x, key, 'total');

  balanceCharts.forEach(c => c.destroy());
  balanceCharts = [];
  const group = (title, rows) => rows ? `<div class="bl-group">${title}</div>${rows}` : '';

  wrap.innerHTML = `
    <div class="bl-board">
      <div class="bl-top">
        <div><strong>${escHtml(firm ? firm.name : '')}</strong> · balans, ${formatDate(asOf)} holatiga <small>so'mda, o'zgarish: ${formatDate(compare)} ga nisbatan</small></div>
        <div class="bl-status ${ok ? 'ok' : 'bad'}">${ok ? '✓ Balans teng' : '⚠️ Farq: ' + fmt(check)}</div>
      </div>
      ${cash < 0 ? `<div class="bl-warn">⚠️ Pul qoldig'i manfiy (${fmt(cash)}): boshlang'ich qoldiqlarni tekshiring.</div>` : ''}
      <div class="bl-cols">
        ${balanceColumn('Aktivlar', total(b, 'assets'), total(p, 'assets'), 'blAssets', assetSlices.length, balanceRows(assets, asOf))}
        ${balanceColumn('Qarz va kapital', total(b, 'liabilities') + total(b, 'equity'), total(p, 'liabilities') + total(p, 'equity'), 'blSources', sourceSlices.length,
          group(`Majburiyatlar · ${fmt(total(b, 'liabilities'))}`, balanceRows(debts, asOf, true)) + group(`Kapital · ${fmt(total(b, 'equity'))}`, balanceRows(own, asOf)))}
      </div>
      ${balanceRatios(b)}
    </div>
    <div class="bl-print"><div class="fs-sheet">
      <div class="fs-head">
        <div class="fs-firm">${escHtml(firm ? firm.name : '')}</div>
        <div class="fs-title">Moliyaviy holat to'g'risida hisobot (balans)</div>
        <div class="fs-sub">${formatDate(asOf)} holatiga · so'mda · qavs ichidagi raqam manfiy</div>
      </div>
      ${balanceTable(b, p, asOf, compare)}
    </div></div>`;
  drawDonut('blAssets', assetSlices);
  drawDonut('blSources', sourceSlices);
}

function printBalans() {
  const sheet = document.querySelector('#balansWrap .fs-sheet');
  if (!sheet) { toast('Chop etish uchun ma\'lumot yo\'q', 'warning'); return; }
  document.getElementById('printArea').innerHTML = sheet.outerHTML;
  window.print();
}
