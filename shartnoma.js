/* ============================================================
   MEHNAT SHARTNOMASI, QO'SHIMCHA KELISHUV, HISOB VARAQASI,
   ommaviy to'lov, ta'til qoldig'i va eslatmalar.
   Shartnoma mazmuni: Mehnat kodeksi 104, 106, 107-moddalar.
   Pasport, JSHSHIR va manzil bazada saqlanmaydi: qog'ozda qo'lda to'ldiriladi.
   ============================================================ */

const BLANK = '______________________________';

// Buyruq tuzilgan paytdagi direktor: keyin direktor almashsa, eski hujjat o'zgarib qolmaydi
function directorSnapshot() {
  const s = hrSettings();
  return s.director_name ? { name: s.director_name, title: s.director_title, city: s.city } : null;
}
function orderDirector(o) {
  const s = hrSettings();
  return (o.data && o.data.director) || { name: s.director_name, title: s.director_title, city: s.city };
}

function contractHead(o, title) {
  const d = orderDirector(o), firm = state.firms.find(f => f.id === o.firm_id) || {}, e = hrEmployee(o.employee_id) || {};
  return { d, firm, e, html: `<h2>${title}</h2>`,
    sides: `<p>${escHtml(firm.name || '')} (keyingi o'rinlarda "Ish beruvchi") nomidan ${escHtml(d.title.toLowerCase())} ${escHtml(d.name || BLANK)} (vakolat asosi: ${BLANK}) bir tomondan va ${escHtml(e.full_name || '')} (keyingi o'rinlarda "Xodim") ikkinchi tomondan` };
}

function contractFoot(firm, d, e) {
  const line = (l, v) => `<div>${l}: ${v ? escHtml(v) : '____________________'}</div>`;
  return `<div class="hr-doc-two"><div><b>ISH BERUVCHI</b><div>${escHtml(firm.name || '')}</div>
      ${line('Manzil', firm.address)}${line('STIR', firm.stir)}${line('Bank rekvizitlari', '')}${line('Telefon', firm.phone)}
      <div class="hr-doc-put">${escHtml(d.title)} ____________ ${escHtml(d.name || '')}</div><small>imzo, muhr (mavjud bo'lsa)</small></div>
    <div><b>XODIM</b><div>${escHtml(e.full_name || '')}</div>
      ${line('Pasport yoki ID-karta', '')}${line('JSHSHIR', '')}${line('Pensiya hisobvarag\'i (INPS)', '')}${line('Yashash manzili', '')}${line('Telefon', e.phone)}
      <div class="hr-doc-put">Imzo ____________</div></div></div>
    <p class="hr-doc-got">Hujjatning bir nusxasini oldim: ____________ (xodim imzosi) &nbsp; "____" ____________ 20___-yil</p>`;
}

function contractPayDays() {
  const s = hrSettings();
  return `har oyning ${s.advance_day || '____'}-kuni (bo'nak) va keyingi oyning ${s.salary_day}-kuni (qolgan qismi)`;
}

function contractSections(o) {
  const t = o.data, dept = departmentName(t.department_id), s = hrSettings();
  const term = t.until
    ? `Shartnoma ${longDate(t.until)}gacha bo'lgan muayyan muddatga tuzildi. Asos: ${t.until_reason} (Mehnat kodeksining 112 va 113-moddalari).`
    : 'Shartnoma nomuayyan muddatga tuzildi.';
  return [
    ['Shartnoma predmeti', [
      `Xodim "${dept}" bo'limiga ${t.position} lavozimiga ${t.secondary ? "o'rindoshlik asosida" : 'asosiy ish joyi sifatida'} qabul qilinadi.`,
      `Ish joyi: ${(state.firms.find(f => f.id === o.firm_id) || {}).address || BLANK}.`,
      `Ish boshlanadigan sana: ${longDate(o.effective_date)}.`, term,
      num(t.probation) ? `Dastlabki sinov muddati ${num(t.probation)} oy (Mehnat kodeksining 129 va 130-moddalari).` : 'Dastlabki sinov belgilanmaydi.']],
    ['Tomonlarning majburiyatlari', [
      "Xodim mehnat vazifasini shaxsan va vijdonan bajaradi, ichki mehnat qoidalariga, mehnatni muhofaza qilish talablariga rioya etadi va ish beruvchining mol-mulkini asraydi.",
      "Ish beruvchi shartlashilgan ishni beradi, ish haqini o'z vaqtida va to'liq to'laydi, qonunchilikda nazarda tutilgan mehnat sharoitlarini ta'minlaydi."]],
    ['Ish vaqti va dam olish', [
      `Ish haftasi ${s.week_days} kunlik, haftasiga ${num(t.hours) || 40} soat.`,
      `Har yilgi mehnat ta'tili ${num(t.leave_days) || 21} kalendar kun. Ta'til vaqti uchun o'rtacha ish haqi to'lanadi.`]],
    ["Mehnatga haq to'lash", [
      `Xodimga ${payText(t)} belgilanadi.`,
      `Ish haqi ${contractPayDays()} to'lanadi. To'lov kuni dam olish yoki bayram kuniga to'g'ri kelsa, ish haqi arafasida to'lanadi.`,
      "Ish haqidan ushlab qolishlar faqat qonunchilikda nazarda tutilgan hollarda va miqdorda amalga oshiriladi."]],
    ["Shartnomani o'zgartirish va bekor qilish", [
      "Shartnoma shartlari taraflarning kelishuvi bilan, yozma qo'shimcha kelishuv tuzish orqali o'zgartiriladi.",
      "Shartnoma Mehnat kodeksida nazarda tutilgan asoslar va tartibda bekor qilinadi. Xodim o'z tashabbusi bilan bekor qilish haqida ish beruvchini qonunchilikda belgilangan muddatda yozma ogohlantiradi."]],
    ['Yakuniy qoidalar', [
      "Shartnomada nazarda tutilmagan masalalar O'zbekiston Respublikasining mehnat to'g'risidagi qonunchiligi bilan tartibga solinadi.",
      "Shartnoma bir xil kuchga ega ikki nusxada tuzildi va \"Yagona milliy mehnat tizimi\"da ro'yxatdan o'tkaziladi."]]
  ];
}

function contractHtml(o) {
  const h = contractHead(o, `MEHNAT SHARTNOMASI № ${escHtml(o.data.contract_number || (hrEmployee(o.employee_id) || {}).contract_number || '____')}`);
  return `<div class="hr-doc hr-contract">${h.html}
    <div class="hr-doc-line"><span>${longDate(o.data.contract_date || (hrEmployee(o.employee_id) || {}).contract_date)}</span><span>${escHtml(h.d.city)}</span></div>
    ${h.sides} quyidagilar to'g'risida ushbu shartnomani tuzdilar.</p>
    ${contractSections(o).map(([title, items], i) => `<h3>${i + 1}. ${title}</h3>${items.map((x, j) => `<p class="hr-doc-item">${i + 1}.${j + 1}. ${escHtml(x)}</p>`).join('')}`).join('')}
    <h3>7. Tomonlarning rekvizitlari va imzolari</h3>${contractFoot(h.firm, h.d, h.e)}</div>`;
}

function agreementHtml(o) {
  const h = contractHead(o, "QO'SHIMCHA KELISHUV"), t = o.data, old = t.old || {};
  const moved = old.position !== t.position || old.department_id !== t.department_id;
  const items = [
    moved ? `Xodim ${longDate(o.effective_date)}dan boshlab o'zining roziligi bilan "${departmentName(t.department_id)}" bo'limiga ${t.position} lavozimiga doimiy ishga o'tkaziladi.` : '',
    `${longDate(o.effective_date)}dan boshlab Xodimga ${payText(t)} belgilanadi.`,
    "Mehnat shartnomasining boshqa shartlari o'zgarishsiz qoladi.",
    `Ushbu kelishuv ${contractText(h.e)}ning ajralmas qismi hisoblanadi, bir xil kuchga ega ikki nusxada tuzildi va "Yagona milliy mehnat tizimi"da ro'yxatdan o'tkaziladi.`].filter(Boolean);
  return `<div class="hr-doc hr-contract">${h.html}<p class="hr-doc-order">${escHtml(contractText(h.e))}ga</p>
    <div class="hr-doc-line"><span>${longDate(t.agreement_date)}</span><span>${escHtml(h.d.city)}</span></div>
    ${h.sides} Mehnat kodeksining 135-moddasiga muvofiq quyidagilarga kelishdilar.</p>
    ${items.map((x, i) => `<p class="hr-doc-item">${i + 1}. ${escHtml(x)}</p>`).join('')}${contractFoot(h.firm, h.d, h.e)}</div>`;
}

const orderContractLabel = o => ({ hire: 'Mehnat shartnomasi', change: "Qo'shimcha kelishuv" })[o.type];
function printContract(id) {
  const o = state.hr.orders.find(x => x.id === id);
  printHtml(o.type === 'hire' ? contractHtml(o) : agreementHtml(o));
}

// ── Hisob varaqasi (Mehnat kodeksi 253-modda: xodim hisoblash va ushlab qolishlardan xabardor qilinadi) ──
function payslipHtml(r) {
  const firm = state.firms.find(f => f.id === activeFirmId) || {}, [y, m] = hrMonth.split('-').map(Number);
  const row = (l, v, cls = '') => `<tr class="${cls}"><td>${escHtml(l)}</td><td class="n">${plMoney(v)}</td></tr>`;
  return `<div class="hr-slip"><div class="hr-doc-line"><b>${escHtml(firm.name || '')}</b><span>${y}-yil ${UZ_MONTHS[m - 1]}</span></div>
    <h3>Hisob varaqasi: ${escHtml(r.employee.full_name)}</h3>
    <div>${escHtml(departmentName(r.department_id))}, ${escHtml((r.detail && r.detail.position) || '')}</div>
    <table><tbody>${r.parts.map(p => row(p.label, p.value)).join('')}${row('Jami hisoblangan', r.gross, 't')}
      ${row("Daromad solig'i", -(r.income_tax + r.pension))}${r.deduction ? row('Boshqa ushlanmalar', -r.deduction) : ''}
      ${row("Qo'lga tegadi", r.net, 't')}${row("To'langan", -r.paid)}${row('Qoldi', r.rest, 't')}</tbody></table>
    <small>Daromad solig'ining ${plMoney(r.pension)} so'mi shaxsiy pensiya hisobiga (INPS) o'tkaziladi.</small></div>`;
}
function printPayslips(employeeId) {
  const run = payrollRun(hrMonth);
  if (!run || run.status !== 'posted') { toast('Avval oylikni tasdiqlang', 'warning'); return; }
  const rows = payrollRows(hrMonth).filter(r => !employeeId || r.employee.id === employeeId);
  printHtml(`<div class="hr-doc hr-slips">${rows.map(payslipHtml).join('')}</div>`);
}

// ── Hammaga to'lash ──
let bulkPay = null;
function openBulkPay() {
  if (needAccount()) return;
  const run = payrollRun(hrMonth), posted = !!run && run.status === 'posted';
  const rows = payrollRows(hrMonth).filter(r => r.rest > 0);
  if (!rows.length) { toast("To'lanadigan summa yo'q", 'info'); return; }
  bulkPay = { posted, rows, month: hrMonth };
  openModal(posted ? "Hammaga oylik to'lash" : 'Hammaga avans berish', `
    ${fRow(fDate('b_date', 'Sana *'), `<div class="field"><label>Qaysi hisobdan *</label><select id="b_account" onchange="syncBulk()">${accountOptions()}</select></div>`)}
    ${posted ? '' : fInput('b_pct', "Qo'lga tegadigan summaning necha foizi", 'type="number" min="1" max="100" value="40" oninput="syncBulk()"')}
    <div id="b_list"></div>`,
    `<button class="btn btn-secondary" onclick="closeModal()">Bekor</button>
     <button class="btn btn-primary" onclick="saveBulkPay(this)">To'lovlarni yozish</button>`, true);
  syncBulk();
}
// Avans: foizdan allaqachon berilgani ayriladi, 1000 so'mgacha yaxlitlanadi
function bulkAmount(r, posted, pct) {
  if (posted) return r.rest;
  return Math.max(0, Math.min(r.rest, Math.floor((r.net * pct / 100 - r.paid) / 1000) * 1000));
}
function bulkList() {
  const pct = Math.min(100, Math.max(0, num(fVal('b_pct'))));
  return bulkPay.rows.map(r => ({ r, amount: bulkAmount(r, bulkPay.posted, pct) })).filter(x => x.amount > 0);
}
function syncBulk() {
  const list = bulkList(), total = list.reduce((n, x) => n + x.amount, 0), balance = accountBalance(fVal('b_account'));
  document.getElementById('b_list').innerHTML = list.map(x => `<div class="hr-line"><span>${escHtml(x.r.employee.full_name)}</span><b>${plMoney(x.amount)}</b></div>`).join('') +
    `<div class="hr-line total"><span>Jami, ${list.length} xodim</span><b>${plMoney(total)}</b></div>
     <div class="field-hint ${balance < total ? 'hr-warn' : ''}">Hisobdagi pul: ${fmt(balance)}${balance < total ? '. Yetmaydi' : ''}</div>`;
}
async function saveBulkPay(btn) {
  const { posted, month } = bulkPay, list = bulkList(), date = fVal('b_date'), account = fVal('b_account');
  if (!date || !account || !list.length) { toast('Sana, hisob va summani tekshiring', 'warning'); return; }
  const total = list.reduce((n, x) => n + x.amount, 0);
  if (accountBalance(account) < total && !(await confirmDialog(`Hisobda pul yetmaydi, qoldiq manfiy bo'ladi. Baribir yozilsinmi?`, { okText: 'Ha, yozish', danger: false }))) return;
  const method = methodForAccount(account);
  if (posted) {
    // bitta so'rov: yo hammasi yoziladi, yo hech biri
    await moneyWrite(sb.from('payments').insert(list.map(x => ({ operation_id: x.r.operation_id, account_id: account, amount: x.amount,
      payment_date: date, payment_method: method, note: 'Oylik' }))), btn, `${list.length} ta to'lov yozildi`);
    return;
  }
  setBtnLoading(btn, true);
  let done = 0, failed = '';
  try {
    for (const x of list) {
      const { error } = await sb.rpc('payroll_pay', { p_firm: activeFirmId, p_month: month + '-01', p_employee: x.r.employee.id, p_department: x.r.department_id,
        p_amount: x.amount, p_account: account, p_date: date, p_method: method });
      if (error) { failed = `${x.r.employee.full_name}: ${error.message}`; break; }
      done++;
    }
  } finally { setBtnLoading(btn, false); }
  closeModal();
  await refreshAndRender();
  if (failed) toast(`${done} ta avans yozildi, keyin to'xtadi. ${failed}`, 'error', 9000);
  else toast(`${done} ta avans yozildi`, 'success');
}

// ── Oylikdan kelgan soliqlar ──
const TAX_LABELS = { income_tax: "Daromad solig'i", pension: 'INPS', social_tax: 'Ijtimoiy soliq' };
function payrollTaxes(month) {
  const run = payrollRun(month);
  if (!run || run.status !== 'posted') return [];
  return Object.keys(TAX_LABELS).map(kind => {
    const ops = state.hr.taxOps.filter(t => t.run_id === run.id && t.kind === kind).map(t => {
      const o = opById(t.operation_id), paid = state.payments.filter(p => p.operationId === t.operation_id).reduce((n, p) => n + p.amount, 0);
      return { id: t.operation_id, amount: o ? o.amount : 0, rest: o ? o.amount - paid : 0 };
    });
    return { kind, ops, amount: ops.reduce((n, o) => n + o.amount, 0), rest: ops.reduce((n, o) => n + o.rest, 0) };
  }).filter(t => t.amount);
}
function payrollTaxTable() {
  const taxes = payrollTaxes(hrMonth);
  if (!taxes.length) return '';
  return `<h3 class="hr-h">Soliqlarni to'lash</h3>${hrTable(['Soliq', 'Hisoblangan', 'Qoldi', ''], taxes.map(t => `<tr><td>${TAX_LABELS[t.kind]}</td><td>${plMoney(t.amount)}</td><td>${plMoney(t.rest)}</td>
    <td><div class="row-actions">${t.rest > 0 ? hrBtn("To'lash", `payPayrollTax('${t.kind}')`, 'btn-primary') : '<span class="badge success">To\'langan</span>'}</div></td></tr>`), '')}`;
}
function payPayrollTax(kind) {
  if (needAccount()) return;
  const tax = payrollTaxes(hrMonth).find(t => t.kind === kind), open = tax.ops.filter(o => o.rest > 0);
  moneyForm(`${TAX_LABELS[kind]}: ${fmt(tax.rest)}`, [{ id: 'date', label: 'Sana', type: 'date' }, { id: 'account', label: 'Qaysi hisobdan', type: 'account' }],
    (v, btn) => moneyWrite(sb.from('payments').insert(open.map(o => ({ operation_id: o.id, account_id: v.account, amount: o.rest, payment_date: v.date,
      payment_method: methodForAccount(v.account), note: TAX_LABELS[kind] }))), btn, "Soliq to'lovi yozildi"));
}

// ── Ta'til qoldig'i (Mehnat kodeksi 217, 224, 226-moddalar) ──
// To'liq oylar soni: ortiqcha 15 kun va undan ko'pi bir oy deb olinadi
function leaveMonths(from, to) {
  if (to < from) return 0;
  const [y1, m1, d1] = from.split('-').map(Number), end = addDays(to, 1), [y2, m2, d2] = end.split('-').map(Number);
  let months = (y2 - y1) * 12 + m2 - m1;
  let rest = d2 - d1;
  if (rest < 0) { months--; rest += new Date(y2, m2 - 1, 0).getDate(); }
  return months + (rest >= 15 ? 1 : 0);
}
function leaveBalance(employeeId, asOf = today()) {
  const hire = signedOrders(employeeId, 'hire').sort((a, b) => a.effective_date.localeCompare(b.effective_date)).pop();
  if (!hire || hire.effective_date > asOf) return null;
  const from = hire.effective_date, perYear = num(hire.data.leave_days) || 21;
  // haqsiz ta'tilning ish yilida 14 kundan oshgani stajga kirmaydi
  const yearUnpaid = {};
  signedOrders(employeeId, 'unpaid_leave').filter(o => o.effective_date >= from && o.effective_date <= asOf).forEach(o => {
    const y = Math.floor(leaveFullMonths(from, o.effective_date) / 12);
    yearUnpaid[y] = (yearUnpaid[y] || 0) + countDays(o.effective_date, minDate(o.date_to, asOf), () => true);
  });
  const excluded = Object.values(yearUnpaid).reduce((n, d) => n + Math.max(0, d - 14), 0);
  const earned = perYear / 12 * leaveMonths(from, addDays(asOf, -excluded));
  const used = num(hire.data.leave_used) + signedOrders(employeeId, 'leave').filter(o => o.effective_date >= from && o.effective_date <= asOf)
    .reduce((n, o) => n + countDays(o.effective_date, o.date_to, d => !isHoliday(d)), 0);
  return Math.round(earned - used);
}
function leaveFullMonths(from, to) {
  const [y1, m1, d1] = from.split('-').map(Number), [y2, m2, d2] = to.split('-').map(Number);
  return (y2 - y1) * 12 + m2 - m1 - (d2 < d1 ? 1 : 0);
}
// Kompensatsiyada yakshanba hisobga olinmaydi (234-modda): qolgan kunlar bo'shagan kundan keyin sanaladi
function compensationDays(employeeId, lastDay) {
  const days = leaveBalance(employeeId, lastDay);
  return days > 0 ? countDays(addDays(lastDay, 1), addDays(lastDay, days), d => weekDay(d) !== 0) : 0;
}
function syncDismiss(employeeId) {
  const eff = fVal('o_eff');
  if (!eff) return;
  const left = leaveBalance(employeeId, eff);
  document.getElementById('o_comp').value = compensationDays(employeeId, eff);
  document.getElementById('o_leavehint').textContent = left === null ? '' : left < 0
    ? `Ta'til ${-left} kun ortiqcha olingan.` : `Shu kungacha foydalanilmagan ta'til: ${left} kalendar kun. Kompensatsiya kuni avtomat qo'yildi, tekshirib oling.`;
}

// ── Eslatmalar: boshqaruv paneli va Ish haqi sahifasi ──
function payrollAlerts() {
  const now = today(), month = currentMonth(), last = addMonths(month, -1), list = [];
  const add = (level, text, tab) => list.push({ level, text, action: `openHr('${tab}')` });
  const active = mineHr('employees').filter(e => e.hired_on && !e.fired_on);
  const drafts = mineHr('orders').filter(o => o.status === 'draft').length;
  if (drafts) add('warning', `Imzolanmagan buyruq: ${drafts} ta.`, 'buyruqlar');
  const run = payrollRun(last);
  if ((!run || run.status !== 'posted') && mineHr('employees').some(e => monthSegments(e.id, last).length)) add('warning', `${monthLabel(last)} oyligi hali tasdiqlanmagan.`, 'oylik');
  const day = num(hrSettings().advance_day);
  if (day && active.length) {
    const due = month + '-' + String(Math.min(day, Number(monthEnd(month).slice(8)))).padStart(2, '0');
    const paid = payrollRows(month).some(r => r.paid > 0);
    if (!paid && now >= addDays(due, -3)) add(now > due ? 'warning' : 'info', `Avans kuni: ${formatDate(due)}.`, 'oylik');
  }
  active.forEach(e => {
    const hire = signedOrders(e.id, 'hire').sort((a, b) => a.effective_date.localeCompare(b.effective_date)).pop();
    if (hire && hire.data.until && hire.data.until <= addDays(now, 14)) add('warning', `${e.full_name}: shartnoma muddati ${formatDate(hire.data.until)} da tugaydi.`, 'xodimlar');
  });
  return list;
}
function openHr(tab) { hrTab = tab; showView('ishhaqi'); renderIshHaqi(); }
