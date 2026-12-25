/* ============================================================
   ISH HAQI — xodimlar, oylik hisobi, to'lov, vedomost.
   Faqat imzolangan buyruqlar hisobga olinadi (buyruqlar.js).
   Tasdiqlangan oylik bo'lim nomi bilan operatsiya bo'lib yoziladi, shuning uchun
   P&L, Kassa, Cash Flow va Balansga o'zi tushadi.
   ============================================================ */

const HR_TABLES = { settings: 'hr_settings', departments: 'departments', employees: 'employees', orders: 'hr_orders',
  terms: 'employee_terms', docs: 'employee_docs', runs: 'payroll_runs', items: 'payroll_items', taxOps: 'payroll_tax_ops' };

const HR_DEFAULTS = { director_name: '', director_title: 'Direktor', city: '', week_days: 5, advance_day: null, salary_day: 5,
  income_tax: 12, pension_rate: 0.1, social_tax: 12, order_start: 1 };

const mineHr = key => state.hr[key].filter(x => x.firm_id === activeFirmId);
function hrSettings() { return mineHr('settings')[0] || HR_DEFAULTS; }
function hrDepartments() { return mineHr('departments').sort((a, b) => a.name.localeCompare(b.name)); }
function hrEmployee(id) { return state.hr.employees.find(e => e.id === id) || null; }
const departmentName = id => (state.hr.departments.find(d => d.id === id) || {}).name || '—';

// Oylik hisobidan kelgan operatsiyami (P&L da tahrirlash tugmasi chiqmaydi)
function isPayrollOp(id) {
  return !!state.hr && memo('payrollOps', () => new Set([...state.hr.items, ...state.hr.taxOps].map(x => x.operation_id))).has(id);
}

// ── Kunlar ──
// Mehnat kodeksi 208-modda. Hayit sanalari har yili o'zgaradi, ular uchun ish kuni soni qo'lda tuzatiladi
const HOLIDAYS = ['01-01', '03-08', '03-21', '05-09', '09-01', '10-01', '12-08'];
const isHoliday = date => HOLIDAYS.includes(date.slice(5));
const weekDay = date => new Date(date + 'T00:00:00Z').getUTCDay();
const isOff = date => weekDay(date) === 0 || (weekDay(date) === 6 && num(hrSettings().week_days) === 5);
function countDays(from, to, test) {
  let n = 0;
  for (let t = Date.parse(from + 'T00:00:00Z'), end = Date.parse(to + 'T00:00:00Z'); t <= end; t += 86400000) {
    if (test(new Date(t).toISOString().slice(0, 10))) n++;
  }
  return n;
}
const workDays = (from, to) => from > to ? 0 : countDays(from, to, d => !isOff(d) && !isHoliday(d));
// Bayram dam olish kuniga tushsa, dam olish kuni keyingi ish kuniga ko'chadi
function autoNorm(month) {
  const from = month + '-01', to = monthEnd(month);
  return workDays(from, to) - countDays(from, to, d => isOff(d) && isHoliday(d));
}
const maxDate = (a, b) => (a > b ? a : b);
const minDate = (a, b) => (a < b ? a : b);

// ── Xodimning ish davrlari va shartlari ──
const signedOrders = (employeeId, ...types) => state.hr.orders.filter(o => o.employee_id === employeeId && o.status === 'signed' && types.includes(o.type));

function workPeriods(employeeId) {
  const ends = signedOrders(employeeId, 'dismiss').map(o => o.effective_date).sort();
  return signedOrders(employeeId, 'hire').map(o => o.effective_date).sort()
    .map(from => ({ from, to: ends.find(d => d >= from) || '9999-12-31' }));
}
function termList(employeeId) {
  return state.hr.terms.filter(t => t.employee_id === employeeId).sort((a, b) => a.from_date.localeCompare(b.from_date));
}
function lastTerm(employeeId, date) { return termList(employeeId).filter(t => t.from_date <= date).pop() || null; }

// Oy ichida shart o'zgarsa, oy bo'laklarga bo'linadi
function monthSegments(employeeId, month) {
  const from = month + '-01', to = monthEnd(month), terms = termList(employeeId), out = [];
  workPeriods(employeeId).forEach(p => terms.forEach((t, i) => {
    const next = terms[i + 1];
    const a = [p.from, t.from_date, from].reduce(maxDate);
    const b = [p.to, next ? dayBefore(next.from_date) : '9999-12-31', to].reduce(minDate);
    if (a <= b) out.push({ from: a, to: b, term: t });
  }));
  return out.sort((a, b) => a.from.localeCompare(b.from));
}

const payrollRun = month => mineHr('runs').find(r => monthOf(r.month) === month) || null;
const payrollItem = (run, employeeId) => run ? state.hr.items.find(i => i.run_id === run.id && i.employee_id === employeeId) || null : null;
const taxShare = () => num(hrSettings().income_tax) / 100;
const toGross = (value, isNet) => isNet ? value / (1 - taxShare()) : value;

// O'rtacha kunlik ish haqi (Mehnat kodeksi 257-modda): oxirgi 12 oy, oyiga 25,3 kun
function averageDaily(employeeId, month, term) {
  let earned = 0, days = 0;
  mineHr('runs').filter(r => r.status === 'posted' && monthOf(r.month) < month && monthOf(r.month) >= addMonths(month, -12)).forEach(r => {
    const d = (payrollItem(r, employeeId) || {}).detail;
    if (!d || !d.worked) return;
    earned += num(d.earned);
    days += d.worked >= d.norm ? 25.3 : 25.3 / d.norm * d.worked;
  });
  if (days) return earned / days;
  return term && term.pay_type === 'fixed' ? toGross(num(term.rate), term.is_net) / 25.3 : 0;
}

// ── Bitta xodimning bir oylik hisobi ──
function payrollCalc(employeeId, month, input = {}, normDays) {
  const segments = monthSegments(employeeId, month);
  if (!segments.length) return null;
  const s = hrSettings(), from = month + '-01', to = monthEnd(month);
  const norm = num(normDays) || autoNorm(month), full = workDays(from, to);
  const term = segments[segments.length - 1].term;
  const parts = [], warnings = [];
  const add = (label, value, kind = 'earned') => { if (value) parts.push({ label, value, kind }); };
  const inMonth = o => o.effective_date <= to && o.effective_date >= from;
  const overlap = signedOrders(employeeId, 'leave', 'unpaid_leave').map(o => ({ type: o.type, from: maxDate(o.effective_date, from), to: minDate(o.date_to, to) })).filter(o => o.from <= o.to);

  const absent = Math.min(num(input.absent), norm);
  let presentDays = 0;
  segments.forEach((g, i) => {
    const away = overlap.reduce((n, o) => n + workDays(maxDate(o.from, g.from), minDate(o.to, g.to)), 0);
    let share = (workDays(g.from, g.to) - away) / full;
    presentDays += share * norm;
    const last = i === segments.length - 1;
    if (g.term.pay_type !== 'fixed') return;
    if (last && g.term.by_days) share = Math.max(0, share - absent / norm);
    const days = Math.round(share * norm * 10) / 10;
    add(`Oylik ${sumText(g.term.rate)}${days < norm ? `, ${days} / ${norm} ish kuni` : ''}`, toGross(num(g.term.rate) * share, g.term.is_net));
  });

  const qty = num(input.qty), base = num(input.base);
  const unit = { daily: 'kun', hourly: 'soat', piece: 'birlik' }[term.pay_type];
  if (unit) {
    if (qty) add(`${qty} ${unit} × ${sumText(term.rate)}`, toGross(qty * num(term.rate), term.is_net));
    else warnings.push(`Nechta ${unit} yozilmagan`);
  }
  if (num(term.percent)) {
    if (base) add(`${sumText(base)} dan ${num(term.percent)}%`, toGross(base * num(term.percent) / 100, term.is_net));
    else if (term.pay_type === 'percent') warnings.push('Foiz olinadigan summa yozilmagan');
  }
  if (term.pay_type === 'manual') {
    if (num(input.amount)) add("Qo'lda yozilgan oylik", toGross(num(input.amount), term.is_net));
    else warnings.push('Oylik summasi yozilmagan');
  }
  signedOrders(employeeId, 'bonus').filter(inMonth).forEach(o =>
    add(`${o.data.kind === 'aid' ? 'Moddiy yordam' : 'Mukofot'} (buyruq № ${o.number})`, toGross(num(o.data.amount), o.data.is_net)));

  // Ta'til haqi: yakshanba va bayram kunlariga to'lanmaydi
  const average = num(input.average) || averageDaily(employeeId, month, term);
  const leaveDays = overlap.filter(o => o.type === 'leave').reduce((n, o) => n + countDays(o.from, o.to, d => weekDay(d) !== 0 && !isHoliday(d)), 0);
  const compDays = signedOrders(employeeId, 'dismiss').filter(inMonth).reduce((n, o) => n + num(o.data.comp_days), 0);
  if (leaveDays) add(`Ta'til haqi: ${leaveDays} kun × ${sumText(average)}`, leaveDays * average, 'leave');
  if (compDays) add(`Ta'til kompensatsiyasi: ${compDays} kun × ${sumText(average)}`, compDays * average, 'leave');
  if ((leaveDays || compDays) && !average) warnings.push("O'rtacha kunlik haqni qo'lda kiriting");

  // Avval jami yaxlitlanadi: qo'lga kelishilgan summa 1 so'mga ham farq qilmasin
  const gross = Math.round(parts.reduce((n, p) => n + p.value, 0));
  parts.forEach(p => { p.value = Math.round(p.value); });
  if (parts.length) parts[0].value += gross - parts.reduce((n, p) => n + p.value, 0);
  const tax = Math.round(gross * taxShare());
  const pension = Math.min(tax, Math.round(gross * num(s.pension_rate) / 100));   // INPS daromad solig'i ichidan ajratiladi
  const wanted = signedOrders(employeeId, 'fine', 'deduction').filter(inMonth);
  const wantedSum = wanted.reduce((n, o) => n + num(o.data.amount), 0);
  // Mehnat kodeksi 270-modda: jami ushlanma (soliq bilan) hisoblanganning 50 foizidan oshmaydi
  const deduction = Math.min(wantedSum, Math.max(0, Math.floor(gross * 0.5) - tax));
  if (deduction < wantedSum) warnings.push(`${sumText(wantedSum - deduction)} ushlanmay qoldi (50 foiz chegarasi). Qolgani uchun keyingi oyga yangi buyruq kerak`);

  const worked = unit === 'kun' ? Math.min(qty, norm) : Math.max(0, presentDays - (term.pay_type === 'fixed' ? absent : 0));
  return { employee_id: employeeId, department_id: term.department_id, term, parts, warnings, gross, income_tax: tax - pension, pension, deduction,
    social_tax: Math.round(gross * num(s.social_tax) / 100), net: gross - tax - deduction, average, needAverage: !!(leaveDays || compDays),
    detail: { worked: Math.round(worked * 100) / 100, norm, earned: parts.filter(p => p.kind === 'earned').reduce((n, p) => n + p.value, 0),
      parts, position: term.position, wanted: wanted.map(o => ({ label: `${ORDER_TYPES[o.type]} (buyruq № ${o.number})`, value: num(o.data.amount) })) } };
}

// Oydagi barcha xodimlar: tasdiqlangan bo'lsa saqlangan raqamlar, bo'lmasa jonli hisob
function payrollRows(month) {
  const run = payrollRun(month), posted = !!run && run.status === 'posted';
  return mineHr('employees').map(e => {
    const item = payrollItem(run, e.id);
    const input = (item && item.input) || {};
    let r;
    if (posted) {
      if (!item || !item.detail.parts) return null;
      r = { ...item, term: lastTerm(e.id, monthEnd(month)) || {}, parts: item.detail.parts, warnings: [] };
      ['gross', 'income_tax', 'pension', 'social_tax', 'deduction', 'net'].forEach(k => { r[k] = num(item[k]); });
    } else r = payrollCalc(e.id, month, input, run && run.norm_days);
    if (!r) return null;
    const paid = item && item.operation_id ? state.payments.filter(p => p.operationId === item.operation_id).reduce((n, p) => n + p.amount, 0) : 0;
    return { ...r, employee: e, input, paid, rest: r.net - paid };
  }).filter(Boolean).sort((a, b) => departmentName(a.department_id).localeCompare(departmentName(b.department_id)) || a.employee.full_name.localeCompare(b.employee.full_name));
}

// ── Sahifa ──
let hrTab = 'oylik', hrMonth = '';
function setHrTab(tab) { hrTab = tab; renderIshHaqi(); }
function setHrMonth(value) { if (value) { hrMonth = value; renderIshHaqi(); } }

function renderIshHaqi() {
  if (!hrMonth) hrMonth = currentMonth();
  const waiting = mineHr('orders').filter(o => o.status === 'draft').length;
  const tabs = [['oylik', 'Oylik hisobi'], ['xodimlar', 'Xodimlar'], ['buyruqlar', `Buyruqlar${waiting ? ` <em>${waiting}</em>` : ''}`], ['sozlama', 'Sozlama']];
  const body = { oylik: hrPayrollTab, xodimlar: hrEmployeesTab, buyruqlar: hrOrdersTab, sozlama: hrSettingsTab }[hrTab]();
  document.getElementById('ishhaqiWrap').innerHTML =
    `<div class="hr-tabs" role="tablist">${tabs.map(([k, l]) => `<button role="tab" aria-selected="${k === hrTab}" class="${k === hrTab ? 'on' : ''}" onclick="setHrTab('${k}')">${l}</button>`).join('')}</div>${body}`;
  if (hrTab === 'sozlama') renderBlankBox();
}

const hrCard = (label, value, hint) => `<div class="hr-card"><span>${label}</span><b>${value}</b><small>${hint || ''}</small></div>`;
const hrTable = (head, rows, empty) => `<div class="chart-card hr-tablecard"><div class="table-wrap"><table><thead><tr>${head.map(h => `<th>${h}</th>`).join('')}</tr></thead>
  <tbody>${rows.length ? rows.join('') : `<tr><td colspan="${head.length}" class="hr-muted">${empty}</td></tr>`}</tbody></table></div></div>`;
const hrBtn = (label, call, cls = 'btn-secondary') => `<button class="btn btn-sm ${cls} buxgalter-only" onclick="${call}">${label}</button>`;

// Oyda kiritiladigan raqam: kelishuv turiga qarab
function hrInputCell(r, locked) {
  const t = r.term, id = r.employee.id;
  const field = (key, label, money) => {
    const v = num(r.input[key]);
    if (locked || !canEdit()) return v ? `<div class="hr-in"><span>${label}: <b>${v.toLocaleString('ru-RU')}</b></span></div>` : '';
    return `<label class="hr-in"><span>${label}</span><input ${money ? 'type="text" inputmode="numeric" oninput="formatAmountInput(this)"' : 'type="number" min="0" step="0.5"'}
      value="${v ? (money ? v.toLocaleString('ru-RU') : v) : ''}" onchange="saveHrInput('${id}','${key}',this)"></label>`;
  };
  const out = [];
  if (t.pay_type === 'fixed' && t.by_days) out.push(field('absent', 'Kelmagan kun'));
  if (t.pay_type === 'daily') out.push(field('qty', 'Ishlagan kun'));
  if (t.pay_type === 'hourly') out.push(field('qty', 'Ishlagan soat'));
  if (t.pay_type === 'piece') out.push(field('qty', 'Bajarilgan ish'));
  if (num(t.percent)) out.push(field('base', `${num(t.percent)}% nimadan`, true));
  if (t.pay_type === 'manual') out.push(field('amount', t.is_net ? "Qo'lga summa" : 'Oylik summa', true));
  if (r.needAverage) out.push(field('average', "O'rtacha kunlik", true));
  return out.join('') || '<span class="hr-muted">Har oy bir xil</span>';
}

function hrPayrollTab() {
  const run = payrollRun(hrMonth), posted = !!run && run.status === 'posted';
  const rows = payrollRows(hrMonth), sum = k => rows.reduce((n, r) => n + r[k], 0);
  const norm = (run && num(run.norm_days)) || autoNorm(hrMonth);
  const drafts = mineHr('orders').filter(o => o.status === 'draft' && monthOf(o.effective_date) <= hrMonth).length;
  const warnings = rows.filter(r => r.warnings.length);
  const taxes = sum('income_tax') + sum('pension') + sum('social_tax');
  const byDept = {};
  rows.forEach(r => { const d = byDept[r.department_id] = byDept[r.department_id] || { n: 0, gross: 0, social: 0, ded: 0 }; d.n++; d.gross += r.gross; d.social += r.social_tax; d.ded += r.deduction; });

  return `<div class="section-toolbar">
      <div class="toolbar-left"><input type="month" value="${hrMonth}" onchange="setHrMonth(this.value)" aria-label="Oy">
        <label class="hr-norm">Ish kuni <input type="number" min="1" max="31" value="${norm}" ${posted || !canEdit() ? 'disabled' : ''} onchange="saveHrNorm(this)"></label>
        <span class="badge ${posted ? 'success' : 'warning'}">${posted ? 'Tasdiqlangan' : 'Tasdiqlanmagan'}</span></div>
      <div class="toolbar-right">
        <button class="btn btn-secondary" onclick="printPayroll()">Vedomost</button>
        ${posted ? '<button class="btn btn-secondary" onclick="printPayslips()">Hisob varaqalari</button>' : ''}
        ${rows.some(r => r.rest > 0) ? `<button class="btn ${posted ? 'btn-primary' : 'btn-secondary'} buxgalter-only" onclick="openBulkPay()">${posted ? "Hammaga to'lash" : 'Hammaga avans'}</button>` : ''}
        ${posted ? `<button class="btn btn-secondary buxgalter-only" onclick="unpostPayroll()">Tasdiqni bekor qilish</button>`
          : `<button class="btn btn-primary buxgalter-only" onclick="postPayroll(this)" ${rows.length ? '' : 'disabled'}>Oylikni tasdiqlash</button>`}
      </div></div>
    ${drafts ? `<div class="hr-note">${drafts} ta buyruq hali imzolanmagan va bu hisobga kirmagan. <a onclick="setHrTab('buyruqlar')">Ko'rish</a></div>` : ''}
    <div class="hr-cards">
      ${hrCard('Hisoblangan oylik', fmt(sum('gross')), `${rows.length} xodim`)}
      ${hrCard("Qo'lga beriladi", fmt(sum('net')), sum('deduction') ? 'ushlanma: ' + fmt(sum('deduction')) : "soliq ushlangandan keyin")}
      ${hrCard('Soliqlar', fmt(taxes), `ijtimoiy soliq: ${fmt(sum('social_tax'))}`)}
      ${hrCard("Xodimlarga to'lash qoldi", fmt(sum('rest')), `to'langan: ${fmt(sum('paid'))}`)}
    </div>
    ${hrTable(['Xodim', 'Shu oy uchun', 'Hisoblangan', 'Soliq va ushlanma', "Qo'lga", 'Qoldi', ''], rows.map(r => `<tr>
      <td><b>${escHtml(r.employee.full_name)}</b><small class="hr-sub">${escHtml(departmentName(r.department_id))} · ${escHtml((r.detail && r.detail.position) || r.term.position || '')}</small>
        ${r.warnings.map(w => `<small class="hr-sub hr-warn">${escHtml(w)}</small>`).join('')}</td>
      <td>${hrInputCell(r, posted)}</td><td>${plMoney(r.gross)}</td><td>${plMoney(r.income_tax + r.pension + r.deduction)}</td>
      <td><b>${plMoney(r.net)}</b></td><td class="${r.rest < 0 ? 'hr-warn' : ''}">${plMoney(r.rest)}${r.paid ? `<small class="hr-sub">berilgan: ${plMoney(r.paid)}</small>` : ''}</td>
      <td><div class="row-actions"><button class="btn btn-sm btn-secondary" onclick="openPayrollDetail('${r.employee.id}')">Tafsilot</button>
        ${r.rest > 0 || !posted ? hrBtn(posted ? "To'lash" : 'Avans', `openPayrollPay('${r.employee.id}')`, 'btn-primary') : ''}</div></td></tr>`),
      mineHr('employees').length ? 'Bu oyda ishlagan xodim yo\'q. Ishga qabul qilish buyrug\'i imzolanganini tekshiring.' : 'Hali xodim yo\'q. "Xodimlar" bo\'limida qo\'shing.')}
    ${payrollTaxTable()}
    ${rows.length ? `<h3 class="hr-h">P&L'ga tushadigan xarajat, bo'limlar bo'yicha</h3>
      ${hrTable(["Bo'lim", 'Xodim', 'Oylik', 'Ijtimoiy soliq', 'Jami xarajat'], Object.entries(byDept).map(([id, d]) =>
        `<tr><td>${escHtml(departmentName(id))}</td><td>${d.n}</td><td>${plMoney(d.gross - d.ded)}</td><td>${plMoney(d.social)}</td><td><b>${plMoney(d.gross - d.ded + d.social)}</b></td></tr>`), '')}` : ''}
    ${warnings.length && !posted ? '<div class="field-hint">Sariq yozuvli xodimlarda ma\'lumot to\'liq emas.</div>' : ''}`;
}

async function saveHrRun(norm, inputs) {
  const { error } = await sb.rpc('payroll_save_input', { p_firm: activeFirmId, p_month: hrMonth + '-01', p_norm: norm, p_inputs: inputs });
  if (error) toast('Xatolik: ' + error.message, 'error', 5000);
  await refreshAndRender();
}
function saveHrInput(employeeId, key, el) {
  const run = payrollRun(hrMonth), item = payrollItem(run, employeeId);
  const value = num(el.value.replace(/[^\d.,]/g, '').replace(',', '.'));
  return saveHrRun(run ? run.norm_days : null, [{ employee_id: employeeId, input: { ...((item && item.input) || {}), [key]: value } }]);
}
function saveHrNorm(el) {
  const v = num(el.value);
  if (!(v > 0 && v <= 31)) { toast('Ish kuni 1 dan 31 gacha', 'warning'); return renderIshHaqi(); }
  return saveHrRun(v === autoNorm(hrMonth) ? null : v, []);
}

async function postPayroll(btn) {
  const rows = payrollRows(hrMonth), over = rows.filter(r => r.rest < 0), bad = rows.filter(r => r.warnings.length);
  const notes = [bad.length ? `${bad.length} ta xodimda ma'lumot to'liq emas.` : '', over.length ? `${over.length} ta xodimga hisoblanganidan ko'p to'langan.` : '',
    hrMonth === currentMonth() ? 'Oy hali tugamagan.' : ''].filter(Boolean).join(' ');
  const cost = rows.reduce((n, r) => n + r.gross - r.deduction + r.social_tax, 0);
  if (!(await confirmDialog(`${monthLabel(hrMonth)} oyligi tasdiqlanadi: ${rows.length} xodim, jami xarajat ${fmt(cost)}. P&L va balansga yoziladi. ${notes}`, { okText: 'Tasdiqlash', danger: false }))) return;
  const run = payrollRun(hrMonth);
  await moneyWrite(sb.rpc('payroll_post', { p_firm: activeFirmId, p_month: hrMonth + '-01', p_norm: run ? run.norm_days : null,
    p_items: rows.map(r => ({ employee_id: r.employee.id, department_id: r.department_id, input: r.input, detail: r.detail, gross: r.gross,
      income_tax: r.income_tax, pension: r.pension, social_tax: r.social_tax, deduction: r.deduction, net: r.net })) }), btn, 'Oylik tasdiqlandi');
}
async function unpostPayroll() {
  if (!(await confirmDialog("Tasdiq bekor qilinadi: hisoblangan oylik va soliqlar P&L dan olinadi. Berilgan pullar joyida qoladi. Davom etasizmi?", { okText: 'Ha, bekor qilish' }))) return;
  await moneyWrite(sb.rpc('payroll_unpost', { p_firm: activeFirmId, p_month: hrMonth + '-01' }), null, 'Tasdiq bekor qilindi');
}

function openPayrollDetail(employeeId) {
  const r = payrollRows(hrMonth).find(x => x.employee.id === employeeId);
  const line = (l, v, cls = '') => `<div class="hr-line ${cls}"><span>${escHtml(l)}</span><b>${plMoney(v)}</b></div>`;
  const s = hrSettings();
  openModal(`${escHtml(r.employee.full_name)} · ${monthLabel(hrMonth)}`, `
    ${r.parts.map(p => line(p.label, p.value)).join('') || '<div class="hr-muted">Hisoblangan summa yo\'q</div>'}
    ${line('Jami hisoblangan', r.gross, 'total')}
    ${line(`Daromad solig'i`, -r.income_tax)}${line(`INPS (${num(s.pension_rate)}%, daromad solig'i ichidan)`, -r.pension)}
    ${((r.detail && r.detail.wanted) || []).map(w => line(w.label + ' bo\'yicha so\'ralgan: ' + sumText(w.value), 0, 'muted')).join('')}
    ${r.deduction ? line('Jami ushlanma', -r.deduction) : ''}
    ${line("Qo'lga beriladi", r.net, 'total')}${line("To'langan", -r.paid)}${line('Qoldi', r.rest, 'total')}
    ${line("Firma to'laydigan ijtimoiy soliq", r.social_tax, 'muted')}
    ${r.warnings.map(w => `<div class="field-hint hr-warn">${escHtml(w)}</div>`).join('')}`,
    `<button class="btn btn-secondary" onclick="closeModal()">Yopish</button>
     ${(payrollRun(hrMonth) || {}).status === 'posted' ? `<button class="btn btn-primary" onclick="printPayslips('${employeeId}')">Hisob varaqasi</button>` : ''}`);
}

function openPayrollPay(employeeId) {
  if (needAccount()) return;
  const r = payrollRows(hrMonth).find(x => x.employee.id === employeeId), run = payrollRun(hrMonth), posted = !!run && run.status === 'posted';
  moneyForm(`${posted ? "Oylik to'lash" : 'Avans berish'}: ${escHtml(r.employee.full_name)}`, [
    { id: 'amount', label: "Summa (so'm)", type: 'money', hint: `${posted ? 'Qoldi' : 'Hozirgi hisob bo\'yicha qoldi'}: ${fmt(r.rest)}` },
    { id: 'date', label: 'Sana', type: 'date' },
    { id: 'account', label: 'Qaysi hisobdan', type: 'account' }
  ], async (v, btn) => {
    if (posted && v.amount > r.rest) { toast('Summa qoldiqdan katta', 'warning'); return; }
    if (!posted && v.amount > r.rest && !(await confirmDialog(`Bu summa hisoblangan oylikdan ko'p (qoldi: ${fmt(r.rest)}). Baribir berilsinmi?`, { okText: 'Ha, berish', danger: false }))) return;
    await moneyWrite(sb.rpc('payroll_pay', { p_firm: activeFirmId, p_month: hrMonth + '-01', p_employee: employeeId, p_department: r.department_id,
      p_amount: v.amount, p_account: v.account, p_date: v.date, p_method: methodForAccount(v.account) }), btn, "To'lov yozildi");
  });
  if (posted) document.getElementById('m_amount').value = Math.max(0, Math.round(r.rest)).toLocaleString('ru-RU');
}

function printPayroll() {
  const rows = payrollRows(hrMonth);
  if (!rows.length) { toast('Chop etish uchun xodim yo\'q', 'warning'); return; }
  const firm = state.firms.find(f => f.id === activeFirmId), s = hrSettings(), run = payrollRun(hrMonth);
  const cols = [r => r.gross, r => r.income_tax + r.pension, r => r.deduction, r => r.net, r => r.paid, r => r.rest];
  const [y, m] = hrMonth.split('-').map(Number);
  printHtml(`<div class="hr-doc hr-sheet"><div class="hr-doc-firm">${escHtml(firm.name)}</div>
    <h2>Ish haqi vedomosti</h2><div class="hr-doc-line"><span>${y}-yil ${UZ_MONTHS[m - 1]}</span><span>${run && run.status === 'posted' ? '' : 'LOYIHA (tasdiqlanmagan)'}</span></div>
    <table><thead><tr><th>№</th><th>F.I.Sh.</th><th>Bo'lim, lavozim</th><th>Hisoblangan</th><th>Daromad solig'i</th><th>Ushlanma</th><th>Qo'lga</th><th>To'langan</th><th>Qoldi</th><th>Imzo</th></tr></thead>
    <tbody>${rows.map((r, i) => `<tr><td>${i + 1}</td><td>${escHtml(r.employee.full_name)}</td><td>${escHtml(departmentName(r.department_id))}, ${escHtml((r.detail && r.detail.position) || '')}</td>${cols.map(c => `<td class="n">${plMoney(c(r))}</td>`).join('')}<td></td></tr>`).join('')}
    <tr class="t"><td></td><td>Jami</td><td></td>${cols.map(c => `<td class="n">${plMoney(rows.reduce((n, r) => n + c(r), 0))}</td>`).join('')}<td></td></tr></tbody></table>
    <div class="hr-doc-sign"><span>${escHtml(s.director_title)}</span><i></i><span>${escHtml(s.director_name)}</span></div>
    <div class="hr-doc-sign"><span>Bosh buxgalter</span><i></i><span></span></div></div>`);
}

// ── Xodimlar ──
function hrEmployeesTab() {
  const list = mineHr('employees').sort((a, b) => (a.fired_on ? 1 : 0) - (b.fired_on ? 1 : 0) || a.full_name.localeCompare(b.full_name));
  return `<div class="section-toolbar"><div class="toolbar-left"></div><div class="toolbar-right">
      <button class="btn btn-primary buxgalter-only" onclick="openHireModal()">+ Xodim qo'shish</button></div></div>
    ${hrTable(['Xodim', "Bo'lim va lavozim", 'Kelishuv', "Ta'til qoldig'i", 'Holati', ''], list.map(e => {
      const t = lastTerm(e.id, '9999-12-31'), active = e.hired_on && !e.fired_on;
      const status = e.fired_on ? ['Bo\'shagan ' + formatDate(e.fired_on), 'muted'] : e.hired_on ? ['Ishlayapti, ' + formatDate(e.hired_on) + ' dan', 'success'] : ['Buyruq imzolanmagan', 'warning'];
      return `<tr><td><b>${escHtml(e.full_name)}</b><small class="hr-sub">${escHtml(e.phone || '')}</small></td>
        <td>${t ? `${escHtml(departmentName(t.department_id))}<small class="hr-sub">${escHtml(t.position)}</small>` : '—'}</td>
        <td>${t ? `${PAY_TYPES[t.pay_type]}<small class="hr-sub">${t.rate > 0 ? sumText(t.rate) : ''}${num(t.percent) ? ` ${num(t.percent)}%` : ''}${t.is_net ? " · qo'lga" : ''}</small>` : '—'}</td>
        <td>${active && leaveBalance(e.id) !== null ? leaveBalance(e.id) + ' kun' : '—'}</td>
        <td><span class="badge ${status[1]}">${status[0]}</span></td>
        <td><div class="row-actions"><button class="btn btn-sm btn-secondary" onclick="openEmployee('${e.id}')">Hujjatlar</button>
          ${active ? hrBtn('+ Buyruq', `openOrderMenu('${e.id}')`, 'btn-primary') : ''}
          ${e.fired_on ? hrBtn('Qayta olish', `openHireModal('${e.id}')`) : ''}
          ${!e.hired_on ? hrBtn("O'chirish", `deleteEmployee('${e.id}')`, 'btn-danger') : ''}</div></td></tr>`;
    }), 'Hali xodim yo\'q. "+ Xodim qo\'shish" tugmasini bosing, ishga qabul qilish buyrug\'i o\'zi tuziladi.')}`;
}

function openOrderMenu(employeeId) {
  openModal('Qanday buyruq tuzamiz?', `<div class="hr-menu">${Object.entries(ORDER_TYPES).filter(([k]) => k !== 'hire')
    .map(([k, l]) => `<button class="btn btn-secondary" onclick="openOrderForm('${employeeId}','${k}')">${l}</button>`).join('')}</div>`,
    '<button class="btn btn-secondary" onclick="closeModal()">Bekor</button>');
}

function openEmployee(id) {
  const e = hrEmployee(id);
  const orders = state.hr.orders.filter(o => o.employee_id === id).sort((a, b) => b.order_date.localeCompare(a.order_date) || b.seq - a.seq);
  const docs = state.hr.docs.filter(d => d.employee_id === id);
  openModal(escHtml(e.full_name), `
    <div class="field-hint">Mehnat shartnomasi № ${escHtml(e.contract_number || '—')}, ${formatDate(e.contract_date)}${e.phone ? ' · ' + escHtml(e.phone) : ''}</div>
    <h4 class="hr-h">Buyruqlar</h4>
    ${orders.map(o => `<button class="hr-item" onclick="openOrder('${o.id}')"><span>№ ${escHtml(o.number)} · ${ORDER_TYPES[o.type]}<small>${formatDate(o.effective_date)}${o.date_to ? ' — ' + formatDate(o.date_to) : ''}</small></span>
      <span class="badge ${ORDER_STATUS[o.status][1]}">${ORDER_STATUS[o.status][0]}</span></button>`).join('') || '<div class="hr-muted">Buyruq yo\'q</div>'}
    <h4 class="hr-h">Hujjatlar</h4>
    ${docs.map(d => `<div class="hr-item"><span>${escHtml(d.name)}<small>${formatDate(d.created_at)}</small></span><span class="row-actions">
      <button class="btn btn-sm btn-secondary" onclick="openHrFile('${escHtml(d.path)}')">Ochish</button>${hrBtn("O'chirish", `deleteEmployeeDoc('${d.id}')`, 'btn-danger')}</span></div>`).join('') || '<div class="hr-muted">Hujjat yuklanmagan</div>'}
    <div class="hr-sign buxgalter-only"><b>Hujjat qo'shish</b><small>Mehnat shartnomasi, ariza, qo'shimcha kelishuv, diplom va boshqalar (PDF, JPG, PNG)</small>
      ${fRow(fInput('doc_name', 'Nomi *', 'placeholder="Mehnat shartnomasi"'), fInput('doc_file', 'Fayl *', 'type="file" accept="application/pdf,image/jpeg,image/png"'))}
      <button class="btn btn-primary" onclick="addEmployeeDoc('${id}', this)">Yuklash</button></div>`,
    '<button class="btn btn-secondary" onclick="closeModal()">Yopish</button>', true);
}
async function addEmployeeDoc(employeeId, btn) {
  const name = fVal('doc_name'), file = document.getElementById('doc_file').files[0];
  if (!name || !file) { toast('Nomini yozing va faylni tanlang', 'warning'); return; }
  setBtnLoading(btn, true);
  try {
    const path = await uploadHrFile(file, employeeId);
    const { error } = await sb.from('employee_docs').insert({ firm_id: activeFirmId, employee_id: employeeId, name, path });
    if (error) { await sb.storage.from('hr-docs').remove([path]); throw new Error(error.message); }
    await refreshAndRender();
    openEmployee(employeeId);
  } catch (e) { toast('Xatolik: ' + e.message, 'error'); } finally { setBtnLoading(btn, false); }
}
async function deleteEmployeeDoc(id) {
  const d = state.hr.docs.find(x => x.id === id);
  if (!(await confirmDialog(`"${d.name}" hujjati butunlay o'chiriladi. Davom etasizmi?`))) return;
  const { error } = await sb.from('employee_docs').delete().eq('id', id);
  if (error) { toast('Xatolik: ' + error.message, 'error'); return; }
  await sb.storage.from('hr-docs').remove([d.path]);
  await refreshAndRender();
  openEmployee(d.employee_id);
}
async function deleteEmployee(id) {
  if (!(await confirmDialog("Xodim va uning imzolanmagan buyrug'i o'chiriladi. Davom etasizmi?"))) return;
  await moneyWrite(sb.from('employees').delete().eq('id', id), null, "O'chirildi");
}

// ── Buyruqlar ro'yxati ──
function hrOrdersTab() {
  const rank = { draft: 0, signed: 1, cancelled: 1 };
  const list = mineHr('orders').sort((a, b) => rank[a.status] - rank[b.status] || b.order_date.localeCompare(a.order_date) || b.seq - a.seq);
  return hrTable(['№', 'Sana', 'Buyruq', 'Xodim', 'Kuchga kiradi', 'Holati', ''], list.map(o => `<tr><td>${escHtml(o.number)}</td><td>${formatDate(o.order_date)}</td>
    <td>${ORDER_TYPES[o.type]}</td><td>${escHtml((hrEmployee(o.employee_id) || {}).full_name || '')}</td><td>${formatDate(o.effective_date)}</td>
    <td><span class="badge ${ORDER_STATUS[o.status][1]}">${ORDER_STATUS[o.status][0]}</span></td>
    <td><div class="row-actions"><button class="btn btn-sm btn-secondary" onclick="openOrder('${o.id}')">Ochish</button></div></td></tr>`),
    'Buyruq yo\'q. Buyruqlar "Xodimlar" bo\'limida tuziladi.');
}

// ── Sozlama ──
function hrSettingsTab() {
  const s = hrSettings();
  return `<div class="hr-two"><div class="chart-card">
      <h3 class="hr-h">Buyruq va oylik sozlamasi</h3>
      ${fRow(fInput('s_name', 'Direktor F.I.Sh.', `value="${escHtml(s.director_name)}"`), fInput('s_title', 'Lavozimi', `value="${escHtml(s.director_title)}"`))}
      ${fRow(fInput('s_city', 'Shahar (buyruqda yoziladi)', `value="${escHtml(s.city)}"`), fInput('s_start', 'Buyruq raqami nechadan boshlansin', `type="number" min="1" value="${s.order_start}"`))}
      ${fRow(fSelect('s_week', 'Ish haftasi', [['5', '5 kun'], ['6', '6 kun']], s.week_days), fSelect('s_freq', 'Oylik oyiga', [['2', 'Ikki marta (avans va oylik)'], ['1', 'Bir marta']], s.advance_day ? '2' : '1'))}
      ${fRow(fInput('s_adv', 'Avans kuni', `type="number" min="1" max="31" value="${s.advance_day || ''}"`), fInput('s_day', 'Oylik kuni (keyingi oyda)', `type="number" min="1" max="31" value="${s.salary_day}"`))}
      ${fRow(fInput('s_tax', "Daromad solig'i, %", `type="number" min="0" max="99" step="0.1" value="${num(s.income_tax)}"`), fInput('s_pen', 'Shundan INPS, %', `type="number" min="0" step="0.1" value="${num(s.pension_rate)}"`))}
      ${fInput('s_soc', 'Ijtimoiy soliq, %', `type="number" min="0" max="99" step="0.1" value="${num(s.social_tax)}"`)}
      <div class="field-hint">Mehnat kodeksining 253-moddasi bo'yicha ish haqi har yarim oyda bir martadan kam to'lanmaydi. Soliq stavkasi o'zgarsa, faqat tasdiqlanmagan oylarga ta'sir qiladi.</div>
      <button class="btn btn-primary buxgalter-only" onclick="saveHrSettings(this)">Saqlash</button></div>
    <div class="hr-col"><div class="chart-card"><h3 class="hr-h">Bo'limlar</h3>
      <div class="field-hint">Har bo'lim P&L'da "Ish haqi — bo'lim nomi" bo'lib alohida chiqadi.</div>
      ${hrDepartments().map(d => `<div class="hr-item"><span>${escHtml(d.name)}</span><span class="row-actions">${hrBtn('Nomini o\'zgartirish', `renameDepartment('${d.id}')`)}</span></div>`).join('') || '<div class="hr-muted">Bo\'lim yo\'q</div>'}
      <button class="btn btn-secondary buxgalter-only" onclick="renameDepartment('')">+ Bo'lim qo'shish</button></div>${blankCard()}</div></div>`;
}
async function saveHrSettings(btn) {
  const twice = fVal('s_freq') === '2', adv = parseInt(fVal('s_adv'), 10);
  if (twice && !(adv >= 1 && adv <= 31)) { toast('Avans kunini kiriting', 'warning'); return; }
  const row = { firm_id: activeFirmId, director_name: fVal('s_name'), director_title: fVal('s_title') || 'Direktor', city: fVal('s_city'),
    order_start: parseInt(fVal('s_start'), 10) || 1, week_days: num(fVal('s_week')), advance_day: twice ? adv : null, salary_day: parseInt(fVal('s_day'), 10) || 5,
    income_tax: num(fVal('s_tax')), pension_rate: num(fVal('s_pen')), social_tax: num(fVal('s_soc')) };
  await moneyWrite(sb.from('hr_settings').upsert(row), btn, 'Saqlandi');
}
function renameDepartment(id) {
  const d = state.hr.departments.find(x => x.id === id);
  moneyForm(d ? "Bo'lim nomi" : "Yangi bo'lim", [{ id: 'name', label: 'Nomi' }], (v, btn) => moneyWrite(d
    ? sb.from('departments').update({ name: v.name }).eq('id', id)
    : sb.from('departments').insert({ firm_id: activeFirmId, name: v.name }), btn, 'Saqlandi'));
  if (d) document.getElementById('m_name').value = d.name;
}
