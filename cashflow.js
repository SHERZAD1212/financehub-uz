/* ============================================================
   CASH FLOW — pul oqimlari to'g'risida hisobot.
   Tuzilishi: IAS 7 (IFRS 18 o'zgarishlari bilan), to'g'ri usul:
     CFO — operatsion, CFI — investitsion, CFF — moliyaviy faoliyat.
   Uch ko'rinish: davr jami (taqqoslash bilan), oyma-oy, kunma-kun.
   ============================================================ */

const CF_CODES = { operating: 'CFO', investing: 'CFI', financing: 'CFF' };
const CF_COLORS = { light: { operating: '#1baf7a', investing: '#2a78d6', financing: '#eb6834' },
                    dark:  { operating: '#199e70', investing: '#3987e5', financing: '#d95926' } };
let cfShown = null;

// Operatsion faoliyat ichidagi guruh. Ish haqi alohida ko'rinadi, chunki standart ham xodimlarga to'lovni ajratadi.
function cfGroup(x) {
  if (x.cfActivity !== 'operating') return '';
  if (x.section === 'opex' && /^ish haqi/i.test(x.category)) return 'staff';
  return x.section || 'opex';
}
const cfKey = x => [x.cfActivity, cfGroup(x), x.category].join('|');

// Bir davr (yoki bir kun, bir oy) uchun yig'indi
function cfBucket(items) {
  const b = { sums: {}, groups: {}, operating: 0, investing: 0, financing: 0, net: 0, count: items.length, start: 0, opening: 0, end: 0 };
  items.forEach(x => {
    const k = cfKey(x), g = cfGroup(x);
    b.sums[k] = (b.sums[k] || 0) + x.amount;
    if (g) b.groups[g] = (b.groups[g] || 0) + x.amount;
    b[x.cfActivity] += x.amount;
    b.net += x.amount;
  });
  return b;
}

function cfPeriodBucket(from, to) {
  const c = computeCashflow(from, to);
  return { ...cfBucket(c.pays), start: c.startBalance, opening: c.openingSum, end: c.endBalance, items: c.pays };
}

// Ustunlar: har biri o'z boshi va oxiridagi qoldig'i bilan
function cfColumns(keys, bucketOf, items, startBalance) {
  const byKey = {}, opening = {};
  items.forEach(x => { (byKey[bucketOf(x.date)] = byKey[bucketOf(x.date)] || []).push(x); });
  firmAccounts(true).forEach(a => {
    const k = bucketOf(a.openingBalanceDate || '');
    opening[k] = (opening[k] || 0) + a.openingBalance;
  });
  let balance = startBalance;
  return keys.map(key => {
    const b = cfBucket(byKey[key] || []);
    b.key = key; b.start = balance; b.opening = opening[key] || 0;
    balance += b.opening + b.net;
    b.end = balance;
    return b;
  });
}

// Qatorlar: pick(bucket) qiymatni beradi, key bosilganda ro'yxat ochish uchun
function cfRows(buckets) {
  const rows = [];
  const head = (cls, label) => rows.push({ cls, label });
  const row = (cls, label, pick, key) => rows.push({ cls, label, pick, key });
  const keys = [...new Set(buckets.flatMap(b => Object.keys(b.sums)))];
  const weight = k => buckets[0].sums[k] || 0;
  const lines = prefix => {
    const list = keys.filter(k => k.startsWith(prefix + '|')).sort((a, b) => weight(b) - weight(a));
    // kirimlar kattasidan, chiqimlar ham kattasidan boshlab
    list.filter(k => weight(k) >= 0).concat(list.filter(k => weight(k) < 0).reverse())
      .forEach(k => row('fs-line', k.split('|').slice(2).join('|'), b => b.sums[k] || 0, k));
    return list.length;
  };
  const has = g => keys.some(k => k.startsWith(`operating|${g}|`));
  const g = (b, name) => b.groups[name] || 0;

  head('fs-section', 'OPERATSION FAOLIYAT (CFO)');
  if (has('revenue')) { head('fs-group', 'Tushumlar'); lines('operating|revenue'); row('fs-subtotal', 'Jami tushum', b => g(b, 'revenue')); }
  const out = [['cogs', "Yetkazib beruvchilarga va tannarx bo'yicha to'lovlar"], ['staff', "Xodimlarga to'lovlar"],
    ['opex', "Boshqa operatsion to'lovlar"], ['interest', "To'langan foizlar"]].filter(x => has(x[0]));
  out.forEach(([name, label]) => { head('fs-group', label); lines('operating|' + name); });
  if (out.length) row('fs-subtotal', "Jami to'lovlar", b => out.reduce((s, x) => s + g(b, x[0]), 0));
  if (has('tax')) {
    row('fs-subtotal', 'Soliqlargacha operatsion pul oqimi', b => b.operating - g(b, 'tax'));
    head('fs-group', "To'langan soliqlar"); lines('operating|tax');
  }
  row('fs-total', 'Operatsion faoliyatdan sof pul (CFO)', b => b.operating);

  head('fs-section', 'INVESTITSION FAOLIYAT (CFI)');
  lines('investing|');
  row('fs-total', 'Investitsion faoliyatdan sof pul (CFI)', b => b.investing);

  head('fs-section', 'MOLIYAVIY FAOLIYAT (CFF)');
  lines('financing|');
  row('fs-total', 'Moliyaviy faoliyatdan sof pul (CFF)', b => b.financing);

  row('fs-total', "Pulning sof o'zgarishi (CFO + CFI + CFF)", b => b.net);
  row('fs-line', 'Davr boshidagi qoldiq', b => b.start);
  if (buckets.some(b => b.opening)) row('fs-line', "Kiritilgan boshlang'ich qoldiq", b => b.opening);
  row('fs-grand', 'Davr oxiridagi qoldiq', b => b.end);
  return rows;
}

// ── Boshqaruv: ko'rinish, oy, bo'sh kunlar ──
const cfEl = id => document.getElementById(id);
const cfView = () => cfEl('cfView').value;

function setCashflowView(value) {
  localStorage.setItem('cfView', value);
  renderCashflow();
}
function shiftCashflowDay(step) {
  cfEl('cfDayMonth').value = addMonths(cfEl('cfDayMonth').value || currentMonth(), step);
  renderCashflow();
}
function cfSetup() {
  const view = cfEl('cfView');
  if (!view.dataset.ready) {
    view.dataset.ready = '1';
    const saved = localStorage.getItem('cfView');
    if (['total', 'months', 'days'].includes(saved)) view.value = saved;
  }
  defaultPeriod('cfMonthFrom', 'cfMonthTo');
  const day = cfEl('cfDayMonth');
  if (!day.value || day.dataset.firm !== activeFirmId) {
    // yangi ochilganda oxirgi harakat bo'lgan oy ko'rsatiladi, bo'sh oy emas
    const last = cashItems().reduce((m, x) => (monthOf(x.date) > m && monthOf(x.date) <= currentMonth() ? monthOf(x.date) : m), '');
    day.value = last || currentMonth();
    day.dataset.firm = activeFirmId;
  }
  const days = view.value === 'days';
  document.querySelectorAll('#view-cashflow [data-cf]').forEach(el => { el.hidden = !el.dataset.cf.split(' ').includes(view.value); });
  return days;
}

// ── Hisobot modeli ──
function cashflowModel() {
  const view = cfView(), days = view === 'days';
  const range = cashflowRange();
  const from = days ? cfEl('cfDayMonth').value : range.from, to = days ? from : range.to;
  const total = cfPeriodBucket(from, to);
  const other = view === 'total' ? comparePeriod(from, to, cfEl('cfCompare').value) : null;
  const old = other ? cfPeriodBucket(other.from, other.to) : null;

  // Ustunlar (grafik uchun ham shu ishlatiladi)
  let cols;
  if (days) {
    const keys = [];
    for (let d = 1, n = Number(monthEnd(from).slice(8)); d <= n; d++) keys.push(`${from}-${String(d).padStart(2, '0')}`);
    cols = cfColumns(keys, d => d, total.items, total.start);
  } else {
    const dates = total.items.map(x => x.date).concat(firmAccounts(true).filter(a => a.openingBalance).map(a => a.openingBalanceDate)).map(monthOf)
      .filter(m => m && (!from || m >= from) && (!to || m <= to)).sort();
    const last = dates[dates.length - 1] || '';
    let end = to || currentMonth();
    if (end > currentMonth()) end = last > currentMonth() ? last : currentMonth();
    if (last > end) end = last;
    const keys = [];
    for (let m = dates[0] || end; m <= end; m = addMonths(m, 1)) keys.push(m);
    cols = cfColumns(keys, monthOf, total.items, total.start);
  }

  const table = view === 'total' ? null : !cfEl('cfAllDays').checked ? cols.filter(c => c.count || c.opening) : cols;
  const rows = cfRows([total].concat(old ? [old] : []))
    .map(r => (r.pick ? { ...r, cur: r.pick(total), prev: old ? r.pick(old) : 0, values: table ? table.map(r.pick) : null } : r));
  const gap = total.start + total.opening + total.net - total.end;
  return {
    view, from, to, total, cols, table, rows, prevLabel: old ? plPeriodLabel(other.from, other.to) : '',
    empty: !total.count && (!old || !old.count) && !(table && table.length && !days),
    title: "Pul oqimlari to'g'risida hisobot (Cash Flow)", basis: "to'g'ri usul, IAS 7", curLabel: 'Joriy davr',
    period: days ? `${monthLabel(from)}, kunma-kun` : plPeriodLabel(from, to),
    footer: (Math.abs(gap) < 1 ? '<div class="fs-check ok">✓ Boshidagi qoldiq + CFO + CFI + CFF = oxirgi qoldiq</div>'
      : `<div class="fs-check bad">⚠️ Qoldiq mos kelmadi. Farq: ${fmt(gap)}. Hisobga bog'lanmagan to'lov bo'lishi mumkin.</div>`)
  };
}

const cfColLabel = key => (key.length > 7 ? `${key.slice(8)}.${key.slice(5, 7)}` : monthLabel(key));

// cols berilsa faqat o'sha ustunlar chiziladi (chop etishda jadval bo'laklarga bo'linadi)
function cfTable(m, start, end, withTotal) {
  const hasPrev = !!m.prevLabel, cols = m.table ? m.table.slice(start, end) : [];
  const n = 1 + cols.length + (withTotal ? 1 : 0) + (hasPrev ? 2 : 0);
  const open = (r, i) => (r.key ? ` tabindex="0" onclick="openCashflowDetail(${i}, event)" onkeydown="if(event.key==='Enter')openCashflowDetail(${i}, event)"` : '');
  const headCells = m.table
    ? cols.map(c => `<th>${cfColLabel(c.key)}</th>`).join('') + (withTotal ? '<th class="cf-sum">Jami</th>' : '')
    : `<th>${m.curLabel}</th>${hasPrev ? `<th class="fs-prev">${escHtml(m.prevLabel)}</th><th class="fs-diff">O'zgarish</th>` : ''}`;
  const body = m.rows.map((r, i) => {
    if (!r.pick) return `<tr class="${r.cls}"><td colspan="${n}">${escHtml(r.label)}</td></tr>`;
    const cls = r.cls + (r.key ? ' fs-open' : '');
    if (!m.table) return hasPrev ? balanceRow(cls, escHtml(r.label), r.cur, r.prev, open(r, i))
      : `<tr class="${cls}"${open(r, i)}><td>${escHtml(r.label)}</td><td>${balanceNumber(r.cur)}</td></tr>`;
    return `<tr class="${cls}"${open(r, i)}><td>${escHtml(r.label)}</td>${r.values.slice(start, end)
      .map((v, j) => `<td data-k="${cols[j].key}">${balanceNumber(v)}</td>`).join('')}${withTotal ? `<td class="cf-sum"><strong>${balanceNumber(r.cur)}</strong></td>` : ''}</tr>`;
  }).join('');
  return `<table class="fs-table"><thead><tr><th>Modda</th>${headCells}</tr></thead><tbody>${body}</tbody></table>`;
}

function cfSheet(m, forPrint) {
  const firm = state.firms.find(f => f.id === activeFirmId);
  const parts = [];
  const count = m.table ? m.table.length : 0;
  if (forPrint && count > 12) {                       // bir betga 12 tagacha ustun, betlarga teng bo'linadi
    const size = Math.ceil(count / Math.ceil(count / 12));
    for (let i = 0; i < count; i += size) parts.push(cfTable(m, i, i + size, i + size >= count));
  } else parts.push(cfTable(m, 0, undefined, true));
  const head = `<div class="fs-head"><div class="fs-firm">${escHtml(firm ? firm.name : '')}</div>
    <div class="fs-title">${m.title}</div>
    <div class="fs-sub">${escHtml(m.period)} · so'mda · qavs ichidagi raqam chiqim · ${m.basis}${forPrint ? '' : ' · raqamni bossangiz yozuvlari ochiladi'}</div></div>`;
  return parts.map((t, i) => `<div class="fs-sheet ${m.table ? 'fs-wide cf-wide' : ''}">${head}<div class="fs-scroll">${t}</div>
    ${i === parts.length - 1 ? m.footer : ''}</div>`).join('');
}

// Qator yoki bitta katak ortidagi yozuvlar
function openCashflowDetail(index, event) {
  const m = cfShown, r = m.rows[index];
  const cell = event && event.type === 'click' && event.target.closest('td[data-k]');
  const col = cell ? cell.dataset.k : '';
  const list = m.total.items.filter(x => cfKey(x) === r.key && (!col || x.date.startsWith(col)))
    .sort((a, b) => b.date.localeCompare(a.date));
  const when = !col ? m.period : col.length > 7 ? formatDate(col) : monthLabel(col);
  const body = !list.length ? '<div style="color:var(--text-muted)">Bu davrda harakat bo\'lmagan.</div>'
    : `<div class="table-wrap"><table><thead><tr><th>Sana</th><th>Izoh</th><th>Hisob</th><th style="text-align:right">Summa</th></tr></thead><tbody>${list.map(x => `<tr>
      <td style="white-space:nowrap">${formatDate(x.date)}</td><td>${escHtml(cfItemText(x)) || '—'}</td>
      <td>${escHtml((accById(x.accountId) || {}).name || "Hisob ko'rsatilmagan")}</td>
      <td style="text-align:right;white-space:nowrap">${balanceNumber(x.amount)}</td></tr>`).join('')}</tbody></table></div>
      <div class="pd-total"><span>Jami: ${list.length} ta</span><strong>${fmt(list.reduce((s, x) => s + x.amount, 0))}</strong></div>`;
  openModal(`${escHtml(r.label)} · ${escHtml(when)}`, body, '<button class="btn btn-secondary" onclick="closeModal()">Yopish</button>', true);
}
function cfItemText(x) {
  const op = x.operationId ? opById(x.operationId) : null;
  return [op ? contragentName(op.contragentId) : '', op ? op.description : '', x.detail].filter(Boolean).join(' · ');
}

// ── Chizish ──
function drawCashflowChart(m) {
  const box = cfEl('cashflowDetailChart').closest('.chart-card');
  if (cashflowDetailChartInstance) { cashflowDetailChartInstance.destroy(); cashflowDetailChartInstance = null; }
  box.style.display = m.total.count ? '' : 'none';
  if (!m.total.count) return;
  cfEl('cfChartTitle').textContent = m.view === 'days' ? `CFO, CFI va CFF: ${monthLabel(m.from)}, kunlik (mln so'm)` : "CFO, CFI va CFF: oylik (mln so'm)";
  const tc = chartColors(), colors = CF_COLORS[document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark'];
  const names = { operating: 'CFO (operatsion)', investing: 'CFI (investitsion)', financing: 'CFF (moliyaviy)' };
  const font = { family: 'Space Grotesk', size: 12 };
  cashflowDetailChartInstance = new Chart(cfEl('cashflowDetailChart'), {
    type: 'bar',
    data: { labels: m.cols.map(c => cfColLabel(c.key)), datasets: Object.keys(CF_CODES).map(a => ({
      label: names[a], data: m.cols.map(c => c[a] / 1e6), backgroundColor: colors[a], borderRadius: 4, maxBarThickness: 22, categoryPercentage: .7, barPercentage: .9 })) },
    options: { responsive: true, maintainAspectRatio: false, interaction: { mode: 'index', intersect: false },
      plugins: { legend: { labels: { color: tc.legend, usePointStyle: true, pointStyle: 'rectRounded', font } },
        tooltip: { callbacks: { label: c => ` ${c.dataset.label}: ${fmt(m.cols[c.dataIndex][Object.keys(CF_CODES)[c.datasetIndex]])}`,
          footer: list => `Qoldiq: ${fmt(m.cols[list[0].dataIndex].end)}` } } },
      scales: { x: { ticks: { color: tc.tick, font }, grid: { display: false } },
        y: { ticks: { color: tc.tick, font }, grid: { color: tc.grid }, border: { display: false } } } }
  });
}

function renderCashflow() {
  cfSetup();
  const m = cfShown = cashflowModel();
  const cards = cfEl('cashflowCards'), wrap = cfEl('cashflowWrap'), accountsEl = cfEl('cashflowAccountsWrap');
  drawCashflowChart(m);
  if (m.empty) {
    cards.innerHTML = ''; accountsEl.innerHTML = '';
    wrap.innerHTML = emptyState('📈', 'Ma\'lumot yo\'q', m.view === 'days' ? `${monthLabel(m.from)} oyida pul harakati bo'lmagan` : 'Tanlangan davr uchun to\'lov topilmadi');
    return;
  }
  const t = m.total;
  cards.innerHTML = ratioCards([
    ['CFO: operatsion', fmt(t.operating), 'Asosiy ishdan kelgan sof pul'],
    ['CFI: investitsion', fmt(t.investing), 'Asosiy vosita va berilgan qarzlar'],
    ['CFF: moliyaviy', fmt(t.financing), 'Kredit, olingan qarz, kapital, dividend'],
    ['Davr oxiridagi qoldiq', fmt(t.end), `Davr boshida: ${fmt(t.start)}`]
  ]);
  const accs = firmAccounts(true);
  // Pul qoldig'i manfiy bo'la olmaydi: sababini aytamiz
  const minus = t.end < 0 ? `<div class="fs-note warn">⚠️ Pul qoldig'i manfiy chiqdi. ${accs.some(a => a.openingBalance)
    ? 'Kiritilmagan kirim bo\'lishi mumkin.' : 'Hisoblarga boshlang\'ich qoldiq kiritilmagan yoki kirimning bir qismi yozilmagan.'}</div>` : '';
  wrap.innerHTML = minus + cfSheet(m);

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
  if (!m.table) { statementCSV(m, 'cashflow'); return; }
  const rows = [[m.title], ['Davr', m.period], [], ['Modda'].concat(m.table.map(c => (c.key.length > 7 ? c.key : monthLabel(c.key))), ['Jami'])];
  m.rows.forEach(r => rows.push(r.pick ? [r.label].concat(r.values.map(Math.round), [Math.round(r.cur)]) : [r.label]));
  downloadCSV(rows, `cashflow_${m.view === 'days' ? 'kunlik_' + m.from : 'oylik'}_${today()}.csv`);
  toast('CSV yuklab olindi', 'success');
}

function printCashflow() {
  const m = cashflowModel();
  if (m.empty) { toast('Chop etish uchun ma\'lumot yo\'q', 'warning'); return; }
  cfEl('printArea').innerHTML = cfSheet(m, true);
  window.print();
}
