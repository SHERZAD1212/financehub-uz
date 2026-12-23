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
let plShown = null;

// Davrdagi oylar (ko'pi bilan oxirgi 12 tasi)
function plMonths(from, to) {
  const end = to || currentMonth();
  let start = from;
  if (!start) start = firmOperations().reduce((m, o) => (o.accrualDate && monthOf(o.accrualDate) < m ? monthOf(o.accrualDate) : m), end);
  const out = [];
  for (let m = start; m <= end; m = addMonths(m, 1)) out.push(m);
  return out.slice(-12);
}

// Qatorlar tuzilishi: har qatorda qiymatni davr hisobidan oladigan pick() bor
function plRows(periods) {
  const rows = [];
  const row = (cls, label, pick, detail) => rows.push({ cls, label, pick, detail });
  const head = (cls, label) => rows.push({ cls, label });
  const has = pick => periods.some(x => Math.round(pick(x)));
  const lines = (section, sign) => {
    const names = new Set(periods.flatMap(x => Object.keys(x.lines[section] || {})));
    [...names].map(name => ({ name, value: x => sign * ((x.lines[section] || {})[name] || 0) }))
      .sort((a, b) => Math.abs(b.value(periods[0])) - Math.abs(a.value(periods[0])))
      .forEach(l => row('fs-line', l.name, l.value, section));
  };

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
  return rows;
}

function plModel() {
  const { from, to } = plRange();
  const mode = document.getElementById('plCompare').value;
  const p = computePL(from, to);
  const base = { p, from, to, title: 'Foyda yoki zarar hisoboti (P&L)', basis: 'hisoblash usuli',
    period: plPeriodLabel(from, to), curLabel: 'Joriy davr',
    footer: `<div class="fs-check">Qo'shimcha ko'rsatkich: EBITDA = ${fmt(p.ebitda)}</div>` };

  if (mode === 'months') {
    let months = plMonths(from, to);
    let list = months.map(m => computePL(m, m));
    // boshidagi bo'sh oylar ko'rsatilmaydi, aks holda jadval chiziqchalardan boshlanadi
    const first = Math.max(0, list.findIndex(x => !x.empty));
    months = months.slice(first); list = list.slice(first);
    const total = computePL(months[0], months[months.length - 1]);
    const all = [total].concat(list);
    return { ...base, p: total, from: months[0], to: months[months.length - 1], months, prevLabel: '',
      period: plPeriodLabel(months[0], months[months.length - 1]), empty: total.empty,
      footer: `<div class="fs-check">Qo'shimcha ko'rsatkich: EBITDA = ${fmt(total.ebitda)}</div>`,
      rows: plRows(all).map(r => r.pick ? { ...r, values: list.map(r.pick), cur: r.pick(total), prev: 0 } : r) };
  }

  const other = comparePeriod(from, to, mode);
  const q = other ? computePL(other.from, other.to) : null;
  return { ...base, months: null, prevLabel: q ? plPeriodLabel(other.from, other.to) : '', empty: p.empty && (!q || q.empty),
    rows: plRows(q ? [p, q] : [p]).map(r => r.pick ? { ...r, cur: r.pick(p), prev: q ? r.pick(q) : 0 } : r) };
}

// Bosilsa operatsiyalar ro'yxati ochiladi
function plRowHtml(r, i, hasPrev) {
  const html = statementRow(r, hasPrev);
  return r.detail ? html.replace('<tr class="fs-line"', `<tr class="fs-line fs-open" tabindex="0" onclick="openPLDetail(${i})" onkeydown="if(event.key==='Enter')this.click()"`) : html;
}

function plSheet(m) {
  const firm = state.firms.find(f => f.id === activeFirmId);
  const hasPrev = !!m.prevLabel;
  const headCells = m.months
    ? m.months.map(k => `<th>${monthLabel(k)}</th>`).join('') + '<th>Jami</th>'
    : `<th>${m.curLabel}</th>${hasPrev ? `<th class="fs-prev">${escHtml(m.prevLabel)}</th><th class="fs-diff">O'zgarish</th>` : ''}`;
  const body = m.rows.map((r, i) => {
    if (!m.months) return plRowHtml(r, i, hasPrev);
    if (!r.pick) return `<tr class="${r.cls}"><td colspan="${m.months.length + 2}">${escHtml(r.label)}</td></tr>`;
    const click = r.detail ? ` fs-open" tabindex="0" onclick="openPLDetail(${i})" onkeydown="if(event.key==='Enter')this.click()` : '';
    return `<tr class="${r.cls}${click}"><td>${escHtml(r.label)}</td>${r.values.map(v => `<td>${balanceNumber(v)}</td>`).join('')}<td><strong>${balanceNumber(r.cur)}</strong></td></tr>`;
  }).join('');
  return `<div class="fs-sheet ${m.months ? 'fs-wide' : ''}">
    <div class="fs-head">
      <div class="fs-firm">${escHtml(firm ? firm.name : '')}</div>
      <div class="fs-title">${m.title}</div>
      <div class="fs-sub">${escHtml(m.period)} · so'mda · qavs ichidagi raqam manfiy · ${m.basis} · qatorni bossangiz tafsiloti ochiladi</div>
    </div>
    <div class="fs-scroll"><table class="fs-table"><thead><tr><th>Modda</th>${headCells}</tr></thead><tbody>${body}</tbody></table></div>
    ${m.footer}
  </div>`;
}

function inPlPeriod(o, from, to) {
  const month = monthOf(o.accrualDate);
  return (!from || month >= from) && (!to || month <= to);
}

function openPLDetail(index) {
  const row = plShown.rows[index];
  const ops = firmOperations().filter(o => {
    const c = catById(o.categoryId);
    return c && c.pnlSection === row.detail && c.name === row.label && inPlPeriod(o, plShown.from, plShown.to);
  }).sort((a, b) => b.accrualDate.localeCompare(a.accrualDate));
  const total = ops.reduce((s, o) => s + o.amount, 0);
  const expense = row.detail !== 'revenue';
  const body = ops.length ? `${plDocs(ops, expense)}<div class="pd-total"><span>Jami: ${ops.length} ta</span><strong>${fmt(total)}</strong></div>`
    : `<div style="color:var(--text-muted)">Bu qator operatsiyalardan emas, avtomatik hisoblangan.</div>`;
  openModal(`${escHtml(row.label)} · ${escHtml(plShown.period)}`, body, '<button class="btn btn-secondary" onclick="closeModal()">Yopish</button>', true);
}

// Daromad qaysi mijozdan kelgan
function revenueByClient(from, to) {
  const sums = {};
  firmOperations().forEach(o => {
    const c = catById(o.categoryId);
    if (!c || c.pnlSection !== 'revenue' || !inPlPeriod(o, from, to)) return;
    const name = contragentName(o.contragentId) || 'Kontragent ko\'rsatilmagan';
    sums[name] = (sums[name] || 0) + (c.type === 'revenue' ? o.amount : -o.amount);
  });
  return Object.entries(sums).sort((a, b) => b[1] - a[1]);
}

// ── Shablonlar ──
function plTemplate() { return document.getElementById('plTemplate').value; }

function setPLTemplate(value) {
  localStorage.setItem('plTemplate', value);
  renderPL();
}

const plMoney = v => (v < 0 ? '−' : '') + Math.abs(Math.round(v)).toLocaleString('ru-RU');

function plDelta(cur, prev, inverse) {
  const diff = Math.round(cur - prev);
  if (!diff) return '';
  return `<span class="bl-delta ${(inverse ? diff < 0 : diff > 0) ? 'up' : 'down'}">${diff > 0 ? '▲' : '▼'} ${plMoney(Math.abs(diff))}</span>`;
}

// Sodda: tushumdan sof foydagacha, har bir bo'lim alohida ochiladi
function plSteps(x) {
  const other = x.depreciation - x.disposal;          // amortizatsiya va asosiy vosita natijasi
  return { revenue: x.revenue, cogs: x.cogs, gross: x.grossProfit, opex: x.opex + other, ebit: x.ebit,
    finance: x.interest + x.tax, net: x.netProfit,
    sga: x.opex, ebitda: x.ebitda, da: other, interest: x.interest, ebt: x.ebt, tax: x.tax };
}

// Hujjat: nima olindi/sotildi, kimdan, qachon, qanday to'langan
function plDocs(ops, expense) {
  return ops.slice().sort((a, b) => b.accrualDate.localeCompare(a.accrualDate)).map(o => {
    const pays = state.payments.filter(p => p.operationId === o.id).sort((a, b) => a.paymentDate.localeCompare(b.paymentDate));
    const rest = Math.max(0, o.amount - pays.reduce((s, p) => s + p.amount, 0));
    const who = contragentName(o.contragentId);
    const meta = [formatDate(o.accrualDate), who ? (expense ? 'Kimdan: ' : 'Kimga: ') + who : 'Kontragent ko\'rsatilmagan', o.number ? '№ ' + o.number : ''];
    const paid = pays.map(p => {
      const acc = state.accounts.find(x => x.id === p.accountId);
      return `<span>${formatDate(p.paymentDate)} · ${escHtml(acc ? acc.name : p.paymentMethod)} · ${fmt(p.amount)}${p.note ? ' · ' + escHtml(p.note) : ''}</span>`;
    }).join('');
    const state_ = !rest ? '<em class="pd-tag ok">To\'langan</em>'
      : `<em class="pd-tag ${pays.length ? 'part' : 'debt'}">${pays.length ? 'Qisman, qoldi ' : 'To\'lanmagan: '}${fmt(rest)}</em>`;
    return `<div class="pd">
      <div class="pd-main">
        <b class="${o.description ? '' : 'pd-none'}">${escHtml(o.description || (expense ? 'Nima olingani yozilmagan' : 'Nima sotilgani yozilmagan'))}</b>
        <small>${escHtml(meta.filter(Boolean).join(' · '))}</small>
        ${paid ? `<div class="pd-pays">${paid}</div>` : ''}
      </div>
      <div class="pd-side"><strong>${fmt(o.amount)}</strong>${state_}
        <button type="button" class="pd-edit" onclick="openOperationModal('${o.id}')">${o.description ? 'Tahrirlash' : 'Izoh yozish'}</button></div>
    </div>`;
  }).join('');
}

// Ochilgan bo'limlar qayta chizilganda ham ochiq qoladi
const plOpen = new Set();
function plToggle(el) { el.open ? plOpen.add(el.dataset.k) : plOpen.delete(el.dataset.k); }
function plOpenAll(btn) {
  const all = [...btn.closest('.wf').querySelectorAll('details')];
  const open = all.some(d => !d.open);
  all.forEach(d => { d.open = open; plToggle(d); });
  btn.textContent = open ? 'Hammasini yopish' : 'Hammasini ochish';
}
const plAttrs = key => `data-k="${escHtml(key)}" ontoggle="plToggle(this)"${plOpen.has(key) ? ' open' : ''}`;

// Bo'lim ichidagi moddalar; har biri ochilsa hujjatlari chiqadi
function plGroup(x, section, expense) {
  return Object.entries(x.lines[section] || {}).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).map(([name, value]) => {
    const docs = x.ops.filter(o => { const c = catById(o.categoryId); return c && c.pnlSection === section && c.name === name; });
    const sum = `<span class="wf-sum">${balanceNumber(expense ? -value : value)}</span>`;
    if (!docs.length) return `<div class="wf-cat"><span>${escHtml(name)}<small>avtomatik hisoblangan</small></span>${sum}</div>`;
    return `<details ${plAttrs(section + ':' + name)}><summary class="wf-cat"><span>▸ ${escHtml(name)}<small>${docs.length} ta yozuv</small></span>${sum}</summary>${plDocs(docs, expense)}</details>`;
  }).join('');
}

function plSimple(m) {
  const other = m.prevLabel ? comparePeriod(m.from, m.to, document.getElementById('plCompare').value) : null;
  const cur = plSteps(m.p), prev = other ? plSteps(computePL(other.from, other.to)) : null;
  const share = v => cur.revenue > 0 ? Math.round(v / cur.revenue * 100) + '%' : '';
  const cells = (label, key, sign) => `<span class="wf-name">${label}</span>
    <span class="wf-prev">${prev ? balanceNumber(sign * prev[key]) : ''}</span>
    <span class="wf-val">${balanceNumber(sign * cur[key])}</span><span class="wf-pct">${share(cur[key])}</span>`;
  const section = (label, key, sign, body) => `<details class="wf-sec" ${plAttrs(key)}><summary class="wf-row">${cells('▸ ' + label, key, sign)}</summary>
    <div class="wf-body">${body || '<div class="wf-cat"><span>Bu davrda yozuv yo\'q</span></div>'}</div></details>`;
  const total = (cls, label, key) => `<div class="wf-row wf-total ${cls}">${cells('= ' + label, key, 1)}</div>`;
  const extra = [['Amortizatsiya', m.p.depreciation], ['Asosiy vosita sotuvi natijasi', -m.p.disposal]]
    .filter(([, v]) => Math.round(v))
    .map(([name, v]) => `<div class="wf-cat"><span>${name}<small>avtomatik hisoblangan</small></span><span class="wf-sum">${balanceNumber(-v)}</span></div>`).join('');
  const margin = cur.revenue > 0 ? (cur.net / cur.revenue * 100).toFixed(0) + '%' : '—';

  return `<div class="wf">
    <section class="bx-panel">
      <div class="wf-tools"><span>Qator ustiga bosing: ichida nima borligi ochiladi</span>
        <button type="button" class="btn btn-secondary" onclick="plOpenAll(this)">Hammasini ochish</button></div>
      <div class="wf-row wf-head"><span class="wf-name">Modda (so'm)</span><span class="wf-prev">${prev ? escHtml(m.prevLabel) : ''}</span>
        <span class="wf-val">${escHtml(m.period)}</span><span class="wf-pct">Ulushi</span></div>
      ${section('Sotuvdan tushum (Revenue)', 'revenue', 1, plGroup(m.p, 'revenue', false))}
      ${section('Tannarx (COGS)', 'cogs', -1, plGroup(m.p, 'cogs', true))}
      ${total('', 'Yalpi foyda (Gross Profit)', 'gross')}
      ${section('Operatsion xarajatlar (OPEX)', 'sga', -1, plGroup(m.p, 'opex', true))}
      ${total('', 'EBITDA (amortizatsiyagacha foyda)', 'ebitda')}
      ${section('Amortizatsiya va aktiv sotuvi', 'da', -1, extra)}
      ${total('', 'Operatsion foyda (EBIT)', 'ebit')}
      ${section('Foizlar', 'interest', -1, plGroup(m.p, 'interest', true))}
      ${total('', 'EBT (soliqgacha foyda)', 'ebt')}
      ${section('Soliqlar', 'tax', -1, plGroup(m.p, 'tax', true))}
      ${total('net', 'Sof foyda (Net Income)', 'net')}
    </section>
    <section class="bx-panel wf-side">
      <h3>Tushumdan sof foydagacha</h3>
      <div class="wf-chart"><canvas id="plBridge"></canvas></div>
      ${plFormulas(cur)}
      <div class="wf-margin ${cur.net < 0 ? 'bad' : ''}">Sof foyda marjasi = ${fmt(cur.net)} / ${fmt(cur.revenue)} = <b>${margin}</b></div>
    </section>
  </div>
  <div class="bl-print">${plSheet(m)}</div>`;
}

// Har bir foyda ko'rsatkichi ochilsa qanday hisoblangani chiqadi
function plFormulas(c) {
  const list = [
    ['gross', 'Yalpi foyda', 'Sotishdan qolgan pul', [['Tushum', c.revenue], ['Tannarx', -c.cogs]]],
    ['ebitda', 'EBITDA', 'Asosiy faoliyat foydasi, amortizatsiyasiz', [['Yalpi foyda', c.gross], ['Operatsion xarajatlar', -c.sga]]],
    ['ebit', 'EBIT', 'Operatsion foyda', [['EBITDA', c.ebitda], ['Amortizatsiya va aktiv sotuvi', -c.da]]],
    ['ebt', 'EBT', 'Soliqgacha foyda', [['EBIT', c.ebit], ['Foizlar', -c.interest]]],
    ['net', 'Sof foyda', 'Egasiga qoladigani', [['EBT', c.ebt], ['Soliqlar', -c.tax]]]
  ];
  return `<div class="pf">${list.map(([key, name, hint, parts]) => `<details ${plAttrs('f-' + key)}>
    <summary><span>▸ ${name}<small>${hint}</small></span><b>${plMoney(c[key])}</b></summary>
    ${parts.map(([n, v]) => `<div><span>${v < 0 ? '−' : '+'} ${n}</span><span>${plMoney(Math.abs(v))}</span></div>`).join('')}
    <div class="pf-pct"><span>Tushumga nisbati</span><span>${c.revenue > 0 ? Math.round(c[key] / c.revenue * 100) + '%' : '—'}</span></div>
  </details>`).join('')}</div>`;
}

let plBridgeInstance = null;
function drawBridge(x) {
  const canvas = document.getElementById('plBridge');
  if (!canvas) return;
  const v = plSteps(x), data = [v.revenue, v.gross, v.ebitda, v.ebit, v.ebt, v.net];
  const tc = chartColors();
  const short = n => !n ? '0' : Math.abs(n) >= 1e6 ? (n / 1e6).toFixed(1).replace('.0', '') + ' mln' : Math.round(n / 1000) + ' ming';
  plBridgeInstance = new Chart(canvas, {
    type: 'bar',
    data: { labels: ['Tushum', 'Yalpi foyda', 'EBITDA', 'EBIT', 'EBT', 'Sof foyda'],
      datasets: [{ data, backgroundColor: data.map((n, i) => n < 0 ? '#E5636C' : ['#4F7DB8', '#5E8CC4', '#6E9BD1', '#8FB8E8', '#A9CBEF', '#24D07A'][i]) }] },
    options: { responsive: true, maintainAspectRatio: false, layout: { padding: { top: 22 } },
      plugins: { legend: { display: false }, tooltip: { callbacks: { label: c => ' ' + fmt(c.raw) } } },
      scales: { x: { ticks: { color: tc.tick }, grid: { display: false } },
        y: { beginAtZero: true, ticks: { color: tc.tick, callback: short }, grid: { color: tc.grid } } } },
    // ustun tepasiga qiymatini yozish
    plugins: [{ id: 'values', afterDatasetsDraw(chart) {
      const ctx = chart.ctx; ctx.save(); ctx.fillStyle = tc.legend; ctx.font = '600 12px Space Grotesk'; ctx.textAlign = 'center';
      chart.getDatasetMeta(0).data.forEach((bar, i) => ctx.fillText(short(data[i]), bar.x, Math.min(bar.y, bar.base) - 6));
      ctx.restore(); } }]
  });
}

function plSheetHead(m, title) {
  const firm = state.firms.find(f => f.id === activeFirmId);
  return `<div class="fs-head"><div class="fs-firm">${escHtml(firm ? firm.name : '')}</div><div class="fs-title">${title}</div>
    <div class="fs-sub">${escHtml(m.period)} · so'mda · qavs ichidagi raqam manfiy</div></div>`;
}

// Tahlil: har bir modda daromadning necha foizi
function plAnalysis(m) {
  const hasPrev = !!m.prevLabel;
  const base = m.rows.find(r => r.label === 'Jami daromad') || {};
  const pct = (v, total) => total > 0 ? (v / total * 100).toFixed(1) + '%' : '—';
  const body = m.rows.map((r, i) => {
    if (!r.pick) return `<tr class="${r.cls}"><td colspan="${hasPrev ? 6 : 3}">${escHtml(r.label)}</td></tr>`;
    const click = r.detail ? ` fs-open" tabindex="0" onclick="openPLDetail(${i})" onkeydown="if(event.key==='Enter')this.click()` : '';
    return `<tr class="${r.cls}${click}"><td>${escHtml(r.label)}</td><td>${balanceNumber(r.cur)}</td><td>${pct(r.cur, base.cur)}</td>${hasPrev
      ? `<td class="fs-prev">${balanceNumber(r.prev)}</td><td class="fs-prev">${pct(r.prev, base.prev)}</td><td class="fs-diff">${balanceNumber(r.cur - r.prev)}</td>` : ''}</tr>`;
  }).join('');
  return `<div class="fs-sheet fs-wide">${plSheetHead(m, 'Foyda va zarar tahlili')}
    <div class="fs-scroll"><table class="fs-table"><thead><tr><th>Modda</th><th>Summa</th><th>Daromadga %</th>${hasPrev
      ? `<th class="fs-prev">${escHtml(m.prevLabel)}</th><th class="fs-prev">%</th><th class="fs-diff">O'zgarish</th>` : ''}</tr></thead><tbody>${body}</tbody></table></div></div>`;
}

// Reja va fakt: xarajatlar Byudjet bo'limidagi limitlar bilan solishtiriladi
function plBudget(m) {
  const plan = {};
  state.budgets.forEach(b => {
    if (b.firmId === activeFirmId && (!m.from || b.month >= m.from) && b.month <= (m.to || currentMonth()))
      plan[b.category] = (plan[b.category] || 0) + b.limit;
  });
  if (!Object.keys(plan).length) return `<div class="bl-empty"><h3>Bu davr uchun reja kiritilmagan</h3>
    <p>Byudjet bo'limida xarajat turlariga oylik limit qo'ying, shunda reja va haqiqiy xarajat solishtiriladi.</p>
    <button class="btn btn-primary" onclick="showView('byudjet')">Byudjetga o'tish</button></div>`;
  const fact = {};
  Object.entries(m.p.lines).forEach(([section, lines]) => {
    if (section !== 'revenue') Object.entries(lines).forEach(([name, v]) => { fact[name] = (fact[name] || 0) + v; });
  });
  const row = (cls, label, planned, spent) => {
    const used = planned > 0 ? spent / planned * 100 : null;
    const level = used === null ? '' : used > 100 ? 'bad' : used > 85 ? 'mid' : 'good';
    return `<tr class="${cls}"><td>${escHtml(label)}</td><td>${balanceNumber(planned)}</td><td>${balanceNumber(spent)}</td>
      <td class="fs-prev">${balanceNumber(planned - spent)}</td><td><span class="pt-used ${level}">${used === null ? 'rejasiz' : used.toFixed(0) + '%'}</span></td></tr>`;
  };
  const names = [...new Set(Object.keys(plan).concat(Object.keys(fact)))].sort((a, b) => (fact[b] || 0) - (fact[a] || 0));
  const sum = x => names.reduce((s, n) => s + (x[n] || 0), 0);
  return `<div class="fs-sheet">${plSheetHead(m, 'Xarajatlar: reja va fakt')}
    <div class="fs-scroll"><table class="fs-table"><thead><tr><th>Xarajat turi</th><th>Reja</th><th>Fakt</th><th class="fs-prev">Qoldi</th><th>Bajarildi</th></tr></thead>
    <tbody>${names.map(n => row('fs-line', n, plan[n] || 0, fact[n] || 0)).join('')}${row('fs-grand', 'Jami', sum(plan), sum(fact))}</tbody></table></div></div>`;
}

function plMonthly(months) {
  const list = months.map(k => ({ k, p: computePL(k, k) })).filter(x => !x.p.empty).reverse();
  const max = Math.max(1, ...list.flatMap(x => [x.p.revenue, x.p.revenue - x.p.netProfit]).map(Math.abs));
  const bar = (label, cls, value) => `<div class="pm-line"><span>${label}</span>
    <i><em class="${cls}" style="width:${(Math.max(0, value) / max * 100).toFixed(1)}%"></em></i><b>${plMoney(value)}</b></div>`;
  return `<div class="bx-panel pm"><h3>Oylar bo'yicha natija</h3>${list.map(({ k, p }) => {
    const profit = p.netProfit;
    return `<div class="pm-row">
      <div class="pm-month">${monthLabel(k)}</div>
      <div>${bar('Daromad', 'in', p.revenue)}${bar('Xarajat', 'out', p.revenue - profit)}</div>
      <div class="pm-result ${profit < 0 ? 'bad' : ''}"><small>${profit < 0 ? 'Zarar' : 'Foyda'}</small><strong>${plMoney(profit)}</strong>
        <small>${p.revenue > 0 ? 'marja ' + Math.round(profit / p.revenue * 100) + '%' : ''}</small></div>
    </div>`;
  }).join('') || '<div class="db-empty">Bu davrda yozuv yo\'q</div>'}</div>`;
}

function renderPL() {
  defaultPeriod('plMonthFrom', 'plMonthTo');
  const select = document.getElementById('plTemplate');
  if (!select.dataset.ready) { select.dataset.ready = '1'; select.value = localStorage.getItem('plTemplate') || 'simple'; }
  if (!select.value) select.value = 'simple';
  const template = plTemplate();
  // "Oyma-oy" faqat rasmiy shablonda; reja-faktda taqqoslash yo'q
  const compare = document.getElementById('plCompare');
  compare.querySelector('option[value="months"]').disabled = template !== 'official';
  if (template !== 'official' && compare.value === 'months') compare.value = 'prev';
  compare.closest('.range-field').style.display = template === 'budget' ? 'none' : '';
  const m = plModel();
  plShown = m;
  const cards = document.getElementById('plCards'), wrap = document.getElementById('plWrap');
  if (plBridgeInstance) { plBridgeInstance.destroy(); plBridgeInstance = null; }
  if (m.empty) { cards.innerHTML = ''; wrap.innerHTML = emptyState('📑', 'Ma\'lumot yo\'q', 'Tanlangan davr uchun operatsiya topilmadi'); return; }
  const official = template === 'official';
  const margin = v => m.p.revenue > 0 ? (v / m.p.revenue * 100).toFixed(1) + '%' : '—';
  cards.innerHTML = ratioCards([
    ['Yalpi marja', margin(m.p.grossProfit), 'Yalpi foyda ÷ daromad'],
    ['Operatsion marja', margin(m.p.ebit), 'Operatsion foyda ÷ daromad'],
    ['Sof marja', margin(m.p.netProfit), 'Sof foyda ÷ daromad'],
    ['EBITDA marja', margin(m.p.ebitda), 'Amortizatsiyagacha']
  ]);
  if (template === 'simple' || template === 'budget') cards.innerHTML = '';

  const clients = revenueByClient(m.from, m.to);
  const clientTotal = clients.reduce((s, c) => s + c[1], 0);
  const top = clients.slice(0, 7);
  const rest = clients.slice(7).reduce((s, c) => s + c[1], 0);
  if (rest) top.push([`Boshqalar (${clients.length - 7} ta)`, rest]);
  let months = plMonths(m.from, m.to);
  months = months.slice(Math.max(0, months.findIndex(k => !computePL(k, k).empty)));

  const view = { simple: plSimple, analysis: plAnalysis, budget: plBudget }[template] || plSheet;
  wrap.innerHTML = view(m) + (template === 'budget' ? '' : `
    <div class="pl-extra">
      ${plMonthly(months)}
      ${!official ? '' : `<div class="chart-card db-box"><h3>Daromad mijozlar bo'yicha</h3>
        ${top.length ? `<table class="fs-table"><tbody>${top.map(([name, v]) => `<tr class="fs-line"><td>${escHtml(name)}</td>
          <td>${balanceNumber(v)}</td><td class="fs-prev">${clientTotal > 0 ? (v / clientTotal * 100).toFixed(0) + '%' : '—'}</td></tr>`).join('')}</tbody></table>`
          : '<div class="db-empty">Bu davrda daromad yo\'q</div>'}
        ${clients.length > 1 && clientTotal > 0 && clients[0][1] / clientTotal > 0.5 ? '<div class="db-note">⚠️ Daromadning yarmidan ko\'pi bitta manbadan.</div>' : ''}
      </div>`}
    </div>`);
  if (template === 'budget') return;
  if (template === 'simple') drawBridge(m.p);
}

function exportPLCSV() {
  const m = plModel();
  if (m.empty) { toast('Eksport uchun ma\'lumot yo\'q', 'warning'); return; }
  if (!m.months) { statementCSV(m, 'pl_hisobot'); return; }
  const rows = [[m.title], ['Davr', m.period], [], ['Modda'].concat(m.months.map(monthLabel), ['Jami'])];
  m.rows.forEach(r => rows.push(r.pick ? [r.label].concat(r.values.map(Math.round), [Math.round(r.cur)]) : [r.label]));
  downloadCSV(rows, `pl_oyma_oy_${today()}.csv`);
  toast('CSV yuklab olindi', 'success');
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
