/* ============================================================
   QARZ, KREDIT, KAPITAL, DIVIDEND, INVESTITSIYA, ASOSIY VOSITA
   Bu yozuvlar daromad yoki xarajat emas: pul va balansga ta'sir qiladi.
   ============================================================ */

const MONEY_TABLES = ['loans', 'loan_repayments', 'credits', 'credit_payments',
  'capital_entries', 'dividends', 'investments_received'];

const num = v => Number(v) || 0;

// Operatsiya to'lovlaridan tashqari pul harakati. Faoliyat turi IAS 7 bo'yicha:
// berilgan qarz — investitsion, investordan kelgan pul — moliyaviy.
function otherMovements() {
  const m = state.money;
  const mine = list => list.filter(x => x.firm_id === activeFirmId);
  const out = [];
  const add = (accountId, date, amount, cfActivity, category, detail) => {
    if (accountId && date) out.push({ accountId, date, amount: num(amount), cfActivity, category, detail: detail || '' });
  };
  mine(m.loans).forEach(l => {
    const got = l.direction === 'olingan', act = got ? 'financing' : 'investing';
    add(l.account_id, l.issue_date, got ? l.principal_amount : -l.principal_amount, act, got ? 'Qarz olindi' : 'Qarz berildi', l.counterparty);
    m.loan_repayments.filter(r => r.loan_id === l.id).forEach(r =>
      add(r.account_id, r.repayment_date, got ? -r.amount : r.amount, act, got ? 'Qarz qaytarildi' : 'Qarz qaytib keldi', l.counterparty));
  });
  mine(m.credits).forEach(c => {
    add(c.account_id, c.issue_date, c.principal_amount, 'financing', 'Kredit olindi', c.lender_name);
    m.credit_payments.filter(p => p.credit_id === c.id).forEach(p =>
      add(p.account_id, p.payment_date, -p.amount, 'financing', p.payment_type === 'interest' ? 'Kredit foizi' : "Kredit asosiy qarzi to'lovi", c.lender_name));
  });
  mine(m.capital_entries).forEach(k => {
    const inn = k.type === 'contribution';
    add(k.account_id, k.entry_date, inn ? k.amount : -k.amount, 'financing', inn ? 'Kapital kiritildi' : 'Kapital qaytarildi');
  });
  mine(m.dividends).forEach(d => add(d.account_id, d.payment_date, -d.amount, 'financing', 'Dividend', d.recipient));
  mine(m.investments_received).forEach(i => add(i.account_id, i.received_date, i.amount, 'financing', 'Jalb qilingan investitsiya', i.investor_name));
  state.assets.filter(a => a.firmId === activeFirmId).forEach(a => {
    add(a.accountId, a.purchaseDate, -a.purchaseValue, 'investing', 'Asosiy vosita xaridi', a.name);
    if (a.disposalDate && a.disposalAmount) add(a.accountId, a.disposalDate, a.disposalAmount, 'investing', 'Asosiy vosita sotuvi', a.name);
  });
  return out;
}

// Barcha pul harakati: to'lovlar + yuqoridagilar
function cashItems() {
  return memoList('cashItems', () => {
    const pays = firmPayments().map(p => {
      const cat = paymentCategory(p);
      return cat ? { accountId: p.accountId, date: p.paymentDate, amount: paymentSigned(p), cfActivity: cat.cfActivity, category: cat.name,
        section: cat.pnlSection, operationId: p.operationId, detail: p.note || '' } : null;
    }).filter(Boolean);
    return pays.concat(otherMovements());
  });
}

// ── Amortizatsiya (balans funksiyasi bilan bir xil hisob) ──
function fullMonths(from, to) {
  const [fy, fm, fd] = from.split('-').map(Number);
  const [ty, tm, td] = to.split('-').map(Number);
  return (ty - fy) * 12 + (tm - fm) - (td < fd ? 1 : 0);
}
function assetDepreciation(a, date) {
  if (!date || a.purchaseDate > date) return 0;
  const end = a.disposalDate && a.disposalDate < date ? a.disposalDate : date;
  return a.purchaseValue / a.usefulLifeMonths * Math.min(a.usefulLifeMonths, Math.max(0, fullMonths(a.purchaseDate, end)));
}
function dayBefore(date) {
  const d = new Date(date + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}
function monthEnd(month) {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
}

// P&L uchun: amortizatsiya, sotuv natijasi va kredit foizi
function plExtras(from, to) {
  const start = from ? dayBefore(from + '-01') : '';
  const end = to ? monthEnd(to) : today();
  const inPeriod = d => d && d > start && d <= end;
  let depreciation = 0, disposal = 0;
  state.assets.filter(a => a.firmId === activeFirmId).forEach(a => {
    depreciation += assetDepreciation(a, end) - assetDepreciation(a, start);
    if (inPeriod(a.disposalDate)) {
      const proceeds = a.accountId ? a.disposalAmount : 0;
      disposal += proceeds - (a.purchaseValue - assetDepreciation(a, a.disposalDate));
    }
  });
  const ids = new Set(state.money.credits.filter(c => c.firm_id === activeFirmId).map(c => c.id));
  const interest = state.money.credit_payments
    .filter(p => ids.has(p.credit_id) && p.payment_type === 'interest' && inPeriod(p.payment_date))
    .reduce((s, p) => s + num(p.amount), 0);
  return { depreciation, disposal, interest };
}

// ── Oynalar ──
function moneyForm(title, fields, onSave) {
  const html = fields.map(f => {
    let input;
    if (f.type === 'account') input = `<select id="m_${f.id}">${f.optional ? `<option value="">${escHtml(f.optional)}</option>` : ''}${accountOptions()}</select>`;
    else if (f.type === 'select') input = `<select id="m_${f.id}">${f.options.map(o => `<option value="${o[0]}">${escHtml(o[1])}</option>`).join('')}</select>`;
    else if (f.type === 'money') input = `<input id="m_${f.id}" type="text" inputmode="numeric" oninput="formatAmountInput(this)" placeholder="0">`;
    else if (f.type === 'date') input = `<input id="m_${f.id}" type="date" value="${today()}">`;
    else input = `<input id="m_${f.id}" type="${f.type || 'text'}">`;
    return `<div class="field"><label>${escHtml(f.label)}</label>${input}${f.hint ? `<div class="field-hint">${escHtml(f.hint)}</div>` : ''}</div>`;
  }).join('');
  openModal(title, html, `<button class="btn btn-secondary" onclick="closeModal()">Bekor</button>
    <button class="btn btn-primary" id="m_save">Saqlash</button>`);
  document.getElementById('m_save').onclick = async function () {
    const v = {};
    for (const f of fields) {
      v[f.id] = f.type === 'money' ? parseAmountInput('m_' + f.id) : document.getElementById('m_' + f.id).value.trim();
      const empty = f.type === 'money' ? !(v[f.id] > 0) && !f.zeroOk : !v[f.id];
      if (empty && !f.optional && !f.notRequired) { toast(f.label + ' — to\'ldiring', 'warning'); return; }
    }
    await onSave(v, this);
  };
}

async function moneyWrite(request, btn, message) {
  if (btn) setBtnLoading(btn, true);
  try {
    const { error } = await request;
    if (error) { toast('Xatolik: ' + error.message, 'error'); return; }
    closeModal();
    toast(message, 'success');
    await refreshAndRender();
  } finally { if (btn) setBtnLoading(btn, false); }
}
const insertMoney = (table, row, btn) => moneyWrite(sb.from(table).insert(row), btn, 'Saqlandi');

async function deleteMoney(table, id) {
  if (!(await confirmDialog("Bu yozuv va unga bog'liq to'lovlar o'chiriladi. Davom etasizmi?"))) return;
  await moneyWrite(sb.from(table).delete().eq('id', id), null, "O'chirildi");
}

function needAccount() {
  if (firmAccounts().length) return false;
  toast('Avval hisob qo\'shing (Sozlamalar → Hisoblar)', 'warning', 5000);
  return true;
}

function openLoanModal() {
  if (needAccount()) return;
  moneyForm('Qarz', [
    { id: 'direction', label: 'Turi', type: 'select', options: [['olingan', 'Qarz oldik'], ['berilgan', 'Qarz berdik']] },
    { id: 'counterparty', label: 'Kim bilan' },
    { id: 'amount', label: "Summa (so'm)", type: 'money' },
    { id: 'date', label: 'Sana', type: 'date' },
    { id: 'account', label: 'Hisob', type: 'account' },
    { id: 'note', label: 'Izoh', notRequired: true }
  ], (v, btn) => insertMoney('loans', { firm_id: activeFirmId, direction: v.direction, counterparty: v.counterparty,
    principal_amount: v.amount, issue_date: v.date, account_id: v.account, note: v.note || null }, btn));
}

function openCreditModal() {
  if (needAccount()) return;
  moneyForm('Bank krediti', [
    { id: 'lender', label: 'Bank / kreditor' },
    { id: 'amount', label: "Summa (so'm)", type: 'money' },
    { id: 'rate', label: 'Yillik foiz, %', type: 'number', notRequired: true },
    { id: 'date', label: 'Sana', type: 'date' },
    { id: 'account', label: 'Qaysi hisobga tushdi', type: 'account' }
  ], (v, btn) => insertMoney('credits', { firm_id: activeFirmId, lender_name: v.lender, principal_amount: v.amount,
    interest_rate: v.rate ? Number(v.rate) : null, issue_date: v.date, account_id: v.account }, btn));
}

const sumOf = (list, filter) => list.filter(filter).reduce((s, x) => s + num(x.amount), 0);
const loanLeft = l => num(l.principal_amount) - sumOf(state.money.loan_repayments, r => r.loan_id === l.id);
const creditLeft = c => num(c.principal_amount) - sumOf(state.money.credit_payments, p => p.credit_id === c.id && p.payment_type === 'principal');

function openRepayModal(loanId) {
  const l = state.money.loans.find(x => x.id === loanId);
  if (!l || needAccount()) return;
  moneyForm('Qarzni qaytarish', [
    { id: 'amount', label: "Summa (so'm)", type: 'money', hint: 'Qoldiq: ' + fmt(loanLeft(l)) },
    { id: 'date', label: 'Sana', type: 'date' },
    { id: 'account', label: 'Hisob', type: 'account' }
  ], (v, btn) => {
    if (v.amount > loanLeft(l)) { toast('Summa qoldiqdan katta', 'warning'); return; }
    if (v.date < l.issue_date) { toast('Sana qarz sanasidan oldin', 'warning'); return; }
    return insertMoney('loan_repayments', { loan_id: l.id, amount: v.amount, repayment_date: v.date, account_id: v.account }, btn);
  });
}

function openCreditPayModal(creditId) {
  const c = state.money.credits.find(x => x.id === creditId);
  if (!c || needAccount()) return;
  moneyForm("Kredit to'lovi", [
    { id: 'type', label: 'Nima to\'lanyapti', type: 'select', options: [['principal', 'Asosiy qarz'], ['interest', 'Foiz']],
      hint: "Foiz shu yerga yozilsa, P&L'ga o'zi tushadi. Kassaga alohida yozmang." },
    { id: 'amount', label: "Summa (so'm)", type: 'money', hint: 'Asosiy qarz qoldig\'i: ' + fmt(creditLeft(c)) },
    { id: 'date', label: 'Sana', type: 'date' },
    { id: 'account', label: 'Hisob', type: 'account' }
  ], (v, btn) => {
    if (v.type === 'principal' && v.amount > creditLeft(c)) { toast('Summa qoldiqdan katta', 'warning'); return; }
    if (v.date < c.issue_date) { toast('Sana kredit sanasidan oldin', 'warning'); return; }
    return insertMoney('credit_payments', { credit_id: c.id, payment_type: v.type, amount: v.amount, payment_date: v.date, account_id: v.account }, btn);
  });
}

function openCapitalModal() {
  if (needAccount()) return;
  moneyForm('Ustav kapitali', [
    { id: 'type', label: 'Turi', type: 'select', options: [['contribution', 'Kiritildi'], ['withdrawal', 'Qaytarib olindi']] },
    { id: 'amount', label: "Summa (so'm)", type: 'money' },
    { id: 'date', label: 'Sana', type: 'date' },
    { id: 'account', label: 'Hisob', type: 'account' },
    { id: 'note', label: 'Izoh', notRequired: true }
  ], (v, btn) => insertMoney('capital_entries', { firm_id: activeFirmId, type: v.type, amount: v.amount,
    entry_date: v.date, account_id: v.account, note: v.note || null }, btn));
}

function openSimpleModal(table, title, nameLabel, nameCol, dateCol) {
  if (needAccount()) return;
  moneyForm(title, [
    { id: 'name', label: nameLabel },
    { id: 'amount', label: "Summa (so'm)", type: 'money' },
    { id: 'date', label: 'Sana', type: 'date' },
    { id: 'account', label: 'Hisob', type: 'account' }
  ], (v, btn) => insertMoney(table, { firm_id: activeFirmId, [nameCol]: v.name, amount: v.amount, [dateCol]: v.date, account_id: v.account }, btn));
}
const openDividendModal = () => openSimpleModal('dividends', 'Dividend', 'Kimga', 'recipient', 'payment_date');
const openInvestmentModal = () => openSimpleModal('investments_received', 'Jalb qilingan investitsiya', 'Investor', 'investor_name', 'received_date');

function openAssetModal() {
  moneyForm('Asosiy vosita', [
    { id: 'name', label: 'Nomi' },
    { id: 'amount', label: "Qiymati (so'm)", type: 'money' },
    { id: 'date', label: 'Olingan sana', type: 'date' },
    { id: 'life', label: 'Xizmat muddati, oy', type: 'number' },
    { id: 'account', label: "Qaysi hisobdan to'landi", type: 'account', optional: "Oldin olingan (kassadan pul chiqmaydi)" }
  ], (v, btn) => {
    const life = parseInt(v.life, 10);
    if (!(life > 0)) { toast('Xizmat muddatini oyda kiriting', 'warning'); return; }
    return insertMoney('fixed_assets', { firm_id: activeFirmId, name: v.name, purchase_value: v.amount, purchase_date: v.date,
      useful_life_months: life, account_id: v.account || null }, btn);
  });
}

function openDisposeModal(id) {
  const a = state.assets.find(x => x.id === id);
  if (!a) return;
  moneyForm('Sotish / hisobdan chiqarish', [
    { id: 'amount', label: "Sotilgan summa (so'm)", type: 'money', zeroOk: true,
      hint: a.accountId ? "Sotilmagan bo'lsa 0. Pul xarid qilingan hisobga tushadi." : "Bu vosita kassadan olinmagan, shuning uchun faqat hisobdan chiqariladi (summa 0)." },
    { id: 'date', label: 'Sana', type: 'date' }
  ], (v, btn) => {
    if (v.date < a.purchaseDate) { toast('Sana xarid sanasidan oldin', 'warning'); return; }
    if (!a.accountId && v.amount > 0) { toast('Summani 0 qoldiring', 'warning'); return; }
    return moneyWrite(sb.from('fixed_assets').update({ disposal_date: v.date, disposal_amount: v.amount || 0 }).eq('id', id), btn, 'Saqlandi');
  });
}

function renderMoliyalash() {
  const m = state.money;
  const mine = list => list.filter(x => x.firm_id === activeFirmId);
  const del = (table, id) => `<button class="btn btn-sm btn-danger buxgalter-only" onclick="deleteMoney('${table}','${id}')">🗑</button>`;
  const act = (label, call) => `<button class="btn btn-sm btn-secondary buxgalter-only" onclick="${call}">${label}</button>`;
  const block = (title, addCall, head, rows) => `
    <div class="chart-card" style="margin-bottom:16px;padding:0;overflow:hidden">
      <div style="padding:14px 20px;background:var(--bg-3);display:flex;justify-content:space-between;align-items:center;gap:12px">
        <strong style="font-size:14px">${title}</strong>
        <button class="btn btn-sm btn-primary buxgalter-only" onclick="${addCall}">+ Qo'shish</button>
      </div>
      <div class="table-wrap"><table>
        <thead><tr>${head.map(h => `<th>${h}</th>`).join('')}<th></th></tr></thead>
        <tbody>${rows.length ? rows.map(r => `<tr>${r.cells.map(c => `<td>${c}</td>`).join('')}<td><div class="row-actions">${r.actions}</div></td></tr>`).join('')
          : `<tr><td colspan="${head.length + 1}" style="color:var(--text-muted)">Yozuv yo'q</td></tr>`}</tbody>
      </table></div></div>`;

  document.getElementById('moliyalashWrap').innerHTML =
    block('QARZLAR', 'openLoanModal()', ['Kim', 'Turi', 'Sana', 'Summa', 'Qoldiq'], mine(m.loans).map(l => ({
      cells: [escHtml(l.counterparty), l.direction === 'olingan' ? 'Olingan' : 'Berilgan', formatDate(l.issue_date), fmt(num(l.principal_amount)), fmt(loanLeft(l))],
      actions: (loanLeft(l) > 0 ? act('Qaytarish', `openRepayModal('${l.id}')`) : '') + del('loans', l.id) }))) +
    block('BANK KREDITLARI', 'openCreditModal()', ['Kreditor', 'Foiz', 'Sana', 'Summa', 'Qoldiq'], mine(m.credits).map(c => ({
      cells: [escHtml(c.lender_name), c.interest_rate ? c.interest_rate + '%' : '—', formatDate(c.issue_date), fmt(num(c.principal_amount)), fmt(creditLeft(c))],
      actions: act("To'lov", `openCreditPayModal('${c.id}')`) + del('credits', c.id) }))) +
    block('USTAV KAPITALI', 'openCapitalModal()', ['Turi', 'Sana', 'Summa', 'Izoh'], mine(m.capital_entries).map(k => ({
      cells: [k.type === 'contribution' ? 'Kiritildi' : 'Qaytarib olindi', formatDate(k.entry_date), fmt(num(k.amount)), escHtml(k.note || '')],
      actions: del('capital_entries', k.id) }))) +
    block('INVESTITSIYALAR', 'openInvestmentModal()', ['Investor', 'Sana', 'Summa'], mine(m.investments_received).map(i => ({
      cells: [escHtml(i.investor_name), formatDate(i.received_date), fmt(num(i.amount))], actions: del('investments_received', i.id) }))) +
    block('DIVIDENDLAR', 'openDividendModal()', ['Kimga', 'Sana', 'Summa'], mine(m.dividends).map(d => ({
      cells: [escHtml(d.recipient), formatDate(d.payment_date), fmt(num(d.amount))], actions: del('dividends', d.id) }))) +
    block('ASOSIY VOSITALAR', 'openAssetModal()', ['Nomi', 'Olingan', 'Qiymati', 'Qoldiq qiymat', 'Holati'], state.assets.filter(a => a.firmId === activeFirmId).map(a => ({
      cells: [escHtml(a.name), formatDate(a.purchaseDate), fmt(a.purchaseValue),
        fmt(a.disposalDate && a.disposalDate <= today() ? 0 : a.purchaseValue - assetDepreciation(a, today())),
        a.disposalDate ? 'Chiqarilgan ' + formatDate(a.disposalDate) : 'Ishlatilmoqda'],
      actions: (a.disposalDate ? '' : act('Sotish / chiqarish', `openDisposeModal('${a.id}')`)) + del('fixed_assets', a.id) })));
}
