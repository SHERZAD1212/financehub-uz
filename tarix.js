/* ============================================================
   O'ZGARISHLAR TARIXI — yozuvlarni baza o'zi qo'shadi, bu yerda faqat ko'rish
   ============================================================ */

const AUDIT_TABLES = {
  financial_operations: 'Operatsiya', payments: "To'lov", account_transfers: "O'tkazma", cash_accounts: 'Hisob',
  categories: 'Kategoriya', contragents: 'Kontragent', budgets: 'Byudjet', reports: 'Hisobot muddati',
  loans: 'Qarz', loan_repayments: 'Qarz qaytarish', credits: 'Kredit', credit_payments: "Kredit to'lovi",
  capital_entries: 'Kapital', dividends: 'Dividend', investments_received: 'Investitsiya', fixed_assets: 'Asosiy vosita',
  invoices: 'Faktura', kassa: 'Kassa', period_locks: 'Davrni yopish', firms: 'Firma', departments: "Bo'lim", employees: 'Xodim', hr_orders: 'Buyruq', employee_terms: 'Kelishuv sharti',
  employee_docs: 'Xodim hujjati', payroll_runs: 'Oylik hisobi', payroll_items: 'Xodim oyligi', firm_members: "Firma a'zosi"
};

const AUDIT_FIELDS = {
  name: 'Nomi', amount: 'Summa', accrual_date: 'Hisoblangan sana', due_date: 'Muddat', payment_date: "To'lov sanasi",
  payment_method: "To'lov usuli", account_id: 'Hisob', category_id: 'Kategoriya', contragent_id: 'Kontragent',
  description: 'Izoh', note: 'Izoh', number: 'Raqami', status: 'Holati', type: 'Turi', month: 'Oy',
  opening_balance: "Boshlang'ich qoldiq", opening_balance_date: 'Qoldiq sanasi', principal_amount: 'Asosiy summa',
  interest_rate: 'Foiz', issue_date: 'Berilgan sana', repayment_date: 'Qaytarilgan sana', entry_date: 'Sana',
  received_date: 'Qabul sanasi', sent_date: "Jo'natilgan sana", purchase_value: 'Qiymati', purchase_date: 'Olingan sana',
  disposal_date: 'Sotilgan sana', disposal_amount: 'Sotilgan summa', from_account_id: 'Qayerdan', to_account_id: 'Qayerga',
  counterparty: 'Qarzdor yoki qarz beruvchi', full_name: 'F.I.Sh.', phone: 'Telefon', contract_number: 'Shartnoma raqami',
  contract_date: 'Shartnoma sanasi', hired_on: 'Ishga kirgan', fired_on: "Ishdan bo'shagan", order_date: 'Buyruq sanasi',
  effective_date: 'Kuchga kirish sanasi', date_to: 'Oxirgi kuni', signed_on: 'Imzolangan sana', from_date: 'Qaysi sanadan',
  position: 'Lavozimi', rate: 'Haq summasi', percent: 'Foiz', gross: 'Hisoblangan', net: "Qo'lga", deduction: 'Ushlanma',
  income_tax: "Daromad solig'i", pension: 'INPS', social_tax: 'Ijtimoiy soliq', norm_days: 'Ish kuni', closed_at: 'Yopilgan', reopened_at: 'Qayta ochilgan'
};

// Texnik ustunlar ko'rsatilmaydi
const AUDIT_HIDDEN = ['id', 'firm_id', 'created_at', 'created_by', 'closed_by', 'reopened_by', 'operation_id', 'loan_id', 'credit_id', 'user_id', 'sort_order', 'paid_amount',
  'employee_id', 'department_id', 'order_id', 'run_id', 'data', 'body', 'detail', 'input', 'scan_path', 'path', 'seq', 'pay_type', 'by_days', 'is_net', 'posted_at'];
const AUDIT_ACTIONS = { INSERT: ["Qo'shildi", 'success'], UPDATE: ["O'zgartirildi", 'warning'], DELETE: ["O'chirildi", 'danger'] };
const AUDIT_PAGE = 100;
let auditRows = [], auditFirm = null, auditMore = false, auditRequest = 0;

// id -> nom (hisob, kategoriya, kontragent...)
function auditNames() {
  const names = {};
  Object.values(state).forEach(list => Array.isArray(list) && list.forEach(x => { if (x && x.id && x.name) names[x.id] = x.name; }));
  return names;
}

function auditValue(key, value, names) {
  if (value === null || value === undefined || value === '') return '—';
  if (key.endsWith('_id')) return names[value] || "(o'chirilgan)";
  if (/amount|balance|value/.test(key) && !isNaN(value)) return fmt(Number(value));
  if (/^\d{4}-\d{2}-\d{2}/.test(value)) return formatDate(String(value).length > 10 ? localDate(new Date(value)) : value);
  return typeof value === 'object' ? JSON.stringify(value) : String(value);
}

function auditDetails(row, names) {
  const before = row.old_data || {}, after = row.new_data || {};
  const keys = Object.keys({ ...before, ...after }).filter(k => !AUDIT_HIDDEN.includes(k));
  const line = (k, text) => `<div><span style="color:var(--text-muted)">${escHtml(AUDIT_FIELDS[k] || k)}:</span> ${text}</div>`;
  if (row.action === 'UPDATE') {
    return keys.filter(k => JSON.stringify(before[k]) !== JSON.stringify(after[k]))
      .map(k => line(k, `${escHtml(auditValue(k, before[k], names))} → <strong>${escHtml(auditValue(k, after[k], names))}</strong>`)).join('');
  }
  const data = row.action === 'INSERT' ? after : before;
  return keys.filter(k => data[k] !== null && data[k] !== '').map(k => line(k, escHtml(auditValue(k, data[k], names)))).join('');
}

async function renderTarix(more) {
  const wrap = document.getElementById('tarixWrap');
  const firm = activeFirmId;
  if (!more || auditFirm !== firm) { auditRows = []; auditFirm = firm; more = false; }
  if (!more) wrap.innerHTML = '<div class="source-hint">Yuklanmoqda…</div>';
  const request = ++auditRequest;
  let q = sb.from('audit_log').select('*').eq('firm_id', firm).order('id', { ascending: false }).limit(AUDIT_PAGE);
  if (more) q = q.lt('id', auditRows[auditRows.length - 1].id);
  const { data, error } = await q;
  if (request !== auditRequest) return;   // eskirgan javob
  if (error) { wrap.innerHTML = `<div class="source-hint">Tarixni yuklab bo'lmadi: ${escHtml(error.message)}</div>`; return; }
  auditRows = auditRows.concat(data || []);
  auditMore = (data || []).length === AUDIT_PAGE;

  const names = auditNames();
  const rows = auditRows.map(r => {
    const [label, color] = AUDIT_ACTIONS[r.action];
    const at = new Date(r.at);
    return `<tr>
      <td style="white-space:nowrap">${formatDate(localDate(at))} ${String(at.getHours()).padStart(2, '0')}:${String(at.getMinutes()).padStart(2, '0')}</td>
      <td>${escHtml(r.actor_email || (r.actor ? 'Foydalanuvchi' : 'Bazada bevosita'))}</td>
      <td><span class="badge ${color}">${label}</span></td>
      <td><strong>${escHtml(AUDIT_TABLES[r.table_name] || r.table_name)}</strong></td>
      <td style="white-space:normal;overflow-wrap:anywhere;min-width:220px">${auditDetails(r, names)}</td>
    </tr>`;
  }).join('');
  wrap.innerHTML = auditRows.length ? `
    <div class="table-wrap"><table>
      <thead><tr><th>Vaqt</th><th>Kim</th><th>Amal</th><th>Nima</th><th>Qiymatlar</th></tr></thead>
      <tbody>${rows}</tbody>
    </table></div>
    ${auditMore ? '<div style="margin-top:12px;text-align:center"><button class="btn btn-secondary" onclick="renderTarix(true)">Yana ko\'rsatish</button></div>' : ''}`
    : '<div class="source-hint">Hozircha o\'zgarish yo\'q.</div>';
}
