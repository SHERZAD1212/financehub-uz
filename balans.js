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

// Koeffitsiyentlar: oddiy tilda nom va baho
function balanceRatios(b) {
  const current = balanceSum(b, BALANCE_LAYOUT[0].groups[0]);
  const shortDebt = balanceSum(b, BALANCE_LAYOUT[2].groups[1]);
  const assets = balanceValue(b, 'assets', 'total');
  const liquidity = shortDebt > 0 ? current / shortDebt : null;
  const debtShare = assets > 0 ? balanceValue(b, 'liabilities', 'total') / assets * 100 : null;
  const chip = (level, label, value, text) => `<div class="bl-chip ${level}"><span>${label}</span><strong>${value}</strong><em>${text}</em></div>`;
  return `<div class="bl-chips">
    ${liquidity === null ? chip('good', 'Qarzni to\'lay olish', '—', 'Qisqa muddatli qarz yo\'q')
      : chip(liquidity >= 1.5 ? 'good' : liquidity >= 1 ? 'mid' : 'bad', 'Qarzni to\'lay olish', liquidity.toFixed(1) + '×',
        liquidity >= 1 ? 'Aylanma aktiv qarzdan ko\'p' : 'Aylanma aktiv qarzga yetmaydi')}
    ${chip(current - shortDebt >= 0 ? 'good' : 'bad', 'Erkin aylanma mablag\'', fmt(current - shortDebt), 'Qisqa qarzlar ayirilgandan keyin')}
    ${debtShare === null ? '' : chip(debtShare <= 50 ? 'good' : debtShare <= 75 ? 'mid' : 'bad', 'Aktivdagi qarz ulushi', debtShare.toFixed(0) + '%',
      debtShare <= 50 ? 'Asosan o\'z mablag\'ingiz' : 'Asosan qarz hisobiga')}
  </div>`;
}

// O'zgarish belgisi. Majburiyatda o'sish yomon, shuning uchun rang teskari.
function balanceDelta(cur, prev, inverse) {
  const diff = Math.round(cur - prev);
  if (!diff) return '<span class="bl-delta">o\'zgarmadi</span>';
  const good = inverse ? diff < 0 : diff > 0;
  return `<span class="bl-delta ${good ? 'up' : 'down'}">${diff > 0 ? '▲' : '▼'} ${fmt(Math.abs(diff))}</span>`;
}

function balanceHero(cls, label, b, p, key, inverse) {
  const value = balanceValue(b, key, 'total');
  return `<div class="bl-hero ${cls}"><span>${label}</span><strong>${value < 0 ? '−' : ''}${Math.abs(Math.round(value)).toLocaleString('ru-RU')}</strong>
    <em>so'm</em>${balanceDelta(value, balanceValue(p, key, 'total'), inverse)}</div>`;
}

// Bitta bo'lim: har qatorda summa va bo'lim ichidagi ulushini ko'rsatuvchi chiziq
function balancePanel(section, cls, b, p, asOf, inverse) {
  const lines = section.groups.flatMap(g => g.lines)
    .filter(([, s, k]) => Math.round(balanceValue(b, s, k)) || Math.round(balanceValue(p, s, k)));
  const max = Math.max(1, ...lines.map(([, s, k]) => Math.abs(balanceValue(b, s, k))));
  return `<div class="bl-panel ${cls}">
    <h3>${section.title.charAt(0) + section.title.slice(1).toLowerCase()}</h3>
    ${lines.map(([label, s, k, debt]) => {
      const v = balanceValue(b, s, k);
      const attrs = debt ? ` class="bl-row click" role="button" tabindex="0" onclick="openDebtModal('${debt}', '${asOf}')" onkeydown="if(event.key==='Enter')this.click()"` : ' class="bl-row"';
      return `<div${attrs}>
        <div class="bl-line"><span>${label}${debt ? ' <i>kimlar ›</i>' : ''}</span><strong class="${v < 0 ? 'fs-neg' : ''}">${fmt(v)}</strong></div>
        <div class="bl-bar"><b class="${v < 0 ? 'neg' : ''}" style="width:${(Math.abs(v) / max * 100).toFixed(1)}%"></b></div>
        ${balanceDelta(v, balanceValue(p, s, k), inverse)}
      </div>`;
    }).join('') || '<div class="db-empty">Hozircha yozuv yo\'q</div>'}
  </div>`;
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
  const [assets, equity, liabilities] = BALANCE_LAYOUT;

  wrap.innerHTML = `
    ${cash < 0 ? `<div class="fs-note warn">⚠️ Pul qoldig'i manfiy: ${fmt(cash)}. Hisoblarning boshlang'ich qoldig'i kiritilmagan yoki to'lov noto'g'ri yozilgan bo'lishi mumkin.</div>` : ''}
    <div class="bl-heroes">
      ${balanceHero('a', 'Bizda bor (aktivlar)', b, p, 'assets')}
      <div class="bl-sign">=</div>
      ${balanceHero('l', 'Qarzimiz (majburiyatlar)', b, p, 'liabilities', true)}
      <div class="bl-sign">+</div>
      ${balanceHero('e', 'O\'zimizniki (kapital)', b, p, 'equity')}
    </div>
    <div class="bl-status ${ok ? 'ok' : 'bad'}">${ok ? '✓ Balans teng' : '⚠️ Balans yopilmadi. Farq: ' + fmt(check)} · ${formatDate(asOf)} holatiga, taqqoslash: ${formatDate(compare)}</div>
    ${balanceRatios(b)}
    <div class="bl-panels">
      ${balancePanel(assets, 'a', b, p, asOf)}
      <div class="bl-stack">${balancePanel(liabilities, 'l', b, p, asOf, true)}${balancePanel(equity, 'e', b, p, asOf)}</div>
    </div>
    <div class="bl-print"><div class="fs-sheet">
      <div class="fs-head">
        <div class="fs-firm">${escHtml(firm ? firm.name : '')}</div>
        <div class="fs-title">Moliyaviy holat to'g'risida hisobot (balans)</div>
        <div class="fs-sub">${formatDate(asOf)} holatiga · so'mda · qavs ichidagi raqam manfiy</div>
      </div>
      ${balanceTable(b, p, asOf, compare)}
    </div></div>`;
}

function printBalans() {
  const sheet = document.querySelector('#balansWrap .fs-sheet');
  if (!sheet) { toast('Chop etish uchun ma\'lumot yo\'q', 'warning'); return; }
  document.getElementById('printArea').innerHTML = sheet.outerHTML;
  window.print();
}
