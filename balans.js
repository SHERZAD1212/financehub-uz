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

// Oddiy tildagi nomlar: buxgalter bo'lmagan odam ham tushunsin
const PLAIN_NAMES = {
  cash: 'Qo\'ldagi va bankdagi pul', in_transit: 'Yo\'lda kelayotgan pul', receivables: 'Mijozlar bizga berishi kerak',
  advances_paid: 'Oldindan to\'lab qo\'yganimiz', loan_receivable: 'Qarzga berganimiz', fixed_assets_net: 'Texnika va mulkimiz',
  payables: 'Xizmat va tovar uchun to\'lashimiz kerak', tax_payable: 'Soliq', advances_received: 'Mijozlar oldindan bergan pul',
  loan_payable: 'Qarzga olganimiz', credit_payable: 'Bank krediti'
};

function plainMoney(v) {
  return (v < 0 ? '−' : '') + Math.abs(Math.round(v)).toLocaleString('ru-RU') + ' so\'m';
}

// O'zgarish belgisi. Majburiyatda o'sish yomon, shuning uchun rang teskari.
function balanceDelta(cur, prev, inverse) {
  const diff = Math.round(cur - prev);
  if (!diff) return '';
  const good = inverse ? diff < 0 : diff > 0;
  return `<span class="bl-delta ${good ? 'up' : 'down'}">${diff > 0 ? '▲' : '▼'} ${Math.abs(diff).toLocaleString('ru-RU')}</span>`;
}

// Modda ichidagi tafsilot: pul — hisoblar bo'yicha, qarz — kontragentlar bo'yicha
function balanceDetail(key, total, asOf) {
  let rows = [];
  if (key === 'cash') rows = firmAccounts(true).map(a => [a.name, accountBalance(a.id, asOf)]);
  else if (key === 'receivables' || key === 'payables') rows = debtBreakdown(key, asOf).map(g => [g.name, g.total]);
  else return '';
  rows = rows.filter(([, v]) => Math.round(v));
  const rest = Math.round(total - rows.reduce((sum, [, v]) => sum + v, 0));
  if (rest && rows.length) rows.push(['Boshqa yozuvlar', rest]);
  const line = ([name, v]) => `<div class="bx-sub"><span>${escHtml(name)}</span><span class="${v < 0 ? 'neg' : ''}">${plainMoney(v)}</span></div>`;
  const more = rows.slice(6);
  return rows.slice(0, 6).map(line).join('') +
    (more.length ? `<details class="bx-more"><summary>Yana ${more.length} ta</summary>${more.map(line).join('')}</details>` : '');
}

// Aktivlar to'liq ko'rsatiladi (nol bo'lsa ham), qarzlarda faqat bor moddalar
function balanceSection(b, p, section, asOf) {
  const inverse = section === 'liabilities';
  const lines = BALANCE_LAYOUT.find(x => x.totalKey === section).groups.flatMap(g => g.lines)
    .filter(([, s, k]) => !inverse || Math.round(balanceValue(b, s, k)));
  return lines.map(([, s, k, debt]) => {
    const v = balanceValue(b, s, k);
    return `<div class="bx-item${Math.round(v) ? '' : ' zero'}">
      <div class="bx-line"><span>${PLAIN_NAMES[k]}</span><strong class="${v < 0 ? 'neg' : ''}">${plainMoney(v)}</strong></div>
      <div class="bx-meta">${balanceDelta(v, balanceValue(p, s, k), inverse)}
        ${debt && Math.round(v) ? `<button class="bx-link" onclick="openDebtModal('${debt}', '${asOf}')">Hujjatlarini ko'rish ›</button>` : ''}</div>
      ${balanceDetail(k, v, asOf)}
    </div>`;
  }).join('') || '<div class="bx-item zero"><div class="bx-line"><span>Qarzimiz yo\'q</span><strong>0 so\'m</strong></div></div>';
}

// Eng muhim xulosalar, oddiy gap bilan
function plainAdvice(b, p) {
  const list = [];
  const cash = balanceValue(b, 'assets', 'cash');
  const owed = balanceValue(b, 'assets', 'receivables');
  const debt = balanceValue(b, 'liabilities', 'total');
  if (cash < 0) list.push(['bad', 'Pul hisobi minusda. Bunday bo\'lmasligi kerak: boshlang\'ich pulni kiritish esdan chiqqan yoki biror yozuv xato.']);
  else if (cash < debt) list.push(['mid', 'Hozirgi pul hamma qarzni to\'lashga yetmaydi.']);
  else if (debt > 0) list.push(['good', 'Hozirgi pul hamma qarzni to\'lashga yetadi.']);
  if (owed > 0 && owed > cash) list.push(['mid', `Pulingizning katta qismi mijozlarda: ${plainMoney(owed)}. Shuni undirish kerak.`]);
  return list.map(([level, text]) => `<li class="${level}">${text}</li>`).join('');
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
  const own = balanceValue(b, 'equity', 'total');
  const total = key => balanceValue(b, key, 'total');
  wrap.innerHTML = `
    ${ok ? '' : `<div class="fs-note warn">⚠️ Hisob yopilmadi, farq: ${plainMoney(check)}. Buxgalterga ko'rsating.</div>`}
    <div class="bx-tiles">
      <div class="bx-tile"><span>Bizda nima bor</span><strong>${plainMoney(total('assets'))}</strong>${balanceDelta(total('assets'), balanceValue(p, 'assets', 'total'))}</div>
      <div class="bx-tile"><span>Biz beradigan qarz</span><strong class="warn">${plainMoney(total('liabilities'))}</strong>${balanceDelta(total('liabilities'), balanceValue(p, 'liabilities', 'total'), true)}</div>
      <div class="bx-tile main"><span>O'zimizga qoladi</span><strong class="${own < 0 ? 'neg' : ''}">${plainMoney(own)}</strong>${balanceDelta(own, balanceValue(p, 'equity', 'total'))}</div>
    </div>
    <div class="bx-note">${escHtml(firm ? firm.name : '')} · ${formatDate(asOf)} kungi holat · o'zgarish ${formatDate(compare)} ga nisbatan</div>
    <ul class="sd-advice">${plainAdvice(b, p)}</ul>
    <div class="bx-cols">
      <section class="bx-panel"><h3><span>Bizda nima bor (aktivlar)</span><b>${plainMoney(total('assets'))}</b></h3>${balanceSection(b, p, 'assets', asOf)}</section>
      <section class="bx-panel"><h3><span>Biz kimga qancha beramiz</span><b>${plainMoney(total('liabilities'))}</b></h3>${balanceSection(b, p, 'liabilities', asOf)}</section>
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
