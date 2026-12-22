/* ============================================================
   KASSA — hisoblar qoldig'i va kassa daftari: davr boshidagi
   qoldiq, barcha pul harakati (to'lov, qarz, kredit, kapital,
   ko'chirma) va har qatordan keyingi qoldiq.
   ============================================================ */

// Hisobga bog'langan barcha pul harakati. accountBalance bilan bir xil manbalar.
function cashMovements() {
  const out = [];
  firmPayments().forEach(p => {
    const cat = paymentCategory(p);
    if (!p.accountId || !cat) return;
    const op = opById(p.operationId);
    out.push({ accountId: p.accountId, date: p.paymentDate, amount: paymentSigned(p), title: cat.name,
      detail: [op && contragentName(op.contragentId), p.note].filter(Boolean).join(' · '), paymentId: p.id });
  });
  otherMovements().forEach(x => out.push({ accountId: x.accountId, date: x.date, amount: x.amount, title: x.category, detail: '' }));
  firmTransfers().forEach(t => {
    const name = id => (accById(id) || {}).name || '—';
    if (t.fromAccountId) out.push({ accountId: t.fromAccountId, date: t.sentDate, amount: -t.amount, transfer: true,
      title: 'Ko\'chirma', detail: `→ ${name(t.toAccountId)}${t.receivedDate ? '' : ' (yo\'lda)'}` });
    if (t.toAccountId && t.receivedDate) out.push({ accountId: t.toAccountId, date: t.receivedDate, amount: t.amount, transfer: true,
      title: 'Ko\'chirma', detail: `← ${name(t.fromAccountId)}` });
  });
  return out;
}

// Tanlangan hisob va oy bo'yicha daftar. oy bo'sh bo'lsa — barcha davr.
function cashBook(accountId, month) {
  const accounts = firmAccounts(true).filter(a => !accountId || a.id === accountId);
  const ids = new Set(accounts.map(a => a.id));
  const from = month ? month + '-01' : '', to = month ? monthEnd(month) : '';
  const inPeriod = d => (!from || d >= from) && (!to || d <= to);
  const start = from ? accounts.reduce((s, a) => s + accountBalance(a.id, dayBefore(from)), 0) : 0;

  const rows = cashMovements().filter(x => ids.has(x.accountId) && inPeriod(x.date));
  accounts.forEach(a => {
    if (a.openingBalance && inPeriod(a.openingBalanceDate)) rows.push({ accountId: a.id, date: a.openingBalanceDate,
      amount: a.openingBalance, title: 'Boshlang\'ich qoldiq', detail: '', opening: true });
  });
  rows.sort((a, b) => a.date.localeCompare(b.date) || (b.opening ? 1 : 0) - (a.opening ? 1 : 0) || b.amount - a.amount);

  let balance = start, income = 0, expense = 0, transfers = 0, openings = 0;
  rows.forEach(r => {
    balance += r.amount;
    r.balance = balance;
    if (r.opening) openings += r.amount;
    else if (r.transfer && !accountId) transfers += r.amount;   // o'z hisoblarimiz orasida: kirim ham, chiqim ham emas
    else if (r.amount > 0) income += r.amount;
    else expense -= r.amount;
  });
  return { rows, start, openings, income, expense, transfers, end: balance };
}

function kassaFilters() {
  const monthEl = document.getElementById('kassaMonthFilter');
  if (!monthEl.dataset.ready) { monthEl.dataset.ready = '1'; if (!monthEl.value) monthEl.value = currentMonth(); }
  return {
    account: document.getElementById('kassaAccountFilter').value,
    month: monthEl.value,
    q: document.getElementById('kassaSearch').value.trim().toLowerCase()
  };
}

function kassaShown(book, q) {
  const list = q ? book.rows.filter(r => `${r.title} ${r.detail}`.toLowerCase().includes(q)) : book.rows;
  return [...list].reverse();
}

function selectKassaAccount(id) { document.getElementById('kassaAccountFilter').value = id; renderKassa(); }
function kassaAllPeriods() { document.getElementById('kassaMonthFilter').value = ''; renderKassa(); }

function renderKassa() {
  const accs = firmAccounts(true);
  const select = document.getElementById('kassaAccountFilter');
  const current = select.value;
  select.innerHTML = '<option value="">Barcha hisoblar</option>' + accs.map(a => `<option value="${a.id}">${escHtml(a.name)}</option>`).join('');
  select.value = accs.some(a => a.id === current) ? current : '';

  const { account, month, q } = kassaFilters();
  const now = today();
  const money = v => (v < 0 ? `<span class="fs-neg">${fmt(v)}</span>` : fmt(v));
  const card = (id, name, value, hint) => `<div class="fs-ratio db-click ${account === id ? 'ks-active' : ''}" role="button" tabindex="0"
    onclick="selectKassaAccount('${id}')" onkeydown="if(event.key==='Enter')this.click()">
    <div class="fs-ratio-label">${escHtml(name)}</div><div class="fs-ratio-value">${money(value)}</div><div class="fs-ratio-hint">${hint}</div></div>`;
  const transit = inTransitTotal(now);
  document.getElementById('accountBalancesWrap').innerHTML = accs.length ? `<div class="ks-accounts">
    ${card('', 'Jami pul mablag\'lari', totalCash(now), transit ? `shundan yo'lda: ${fmt(transit)}` : 'Bugungi holat')}
    ${accs.map(a => { const v = accountBalance(a.id, now);
      return card(a.id, a.name, v, v < 0 ? '⚠️ Manfiy: tekshiring' : escHtml(accountTypeLabel(a.accountType))); }).join('')}
  </div>` : '';

  const book = cashBook(account, month);
  const item = (label, value, cls) => `<div class="ks-sum ${cls || ''}"><span>${label}</span><strong>${value}</strong></div>`;
  document.getElementById('kassaCards').innerHTML =
    item(month ? 'Oy boshida' : 'Boshida', money(book.start)) +
    (book.openings ? item('Boshlang\'ich qoldiq', money(book.openings)) : '') +
    item('Kirim', '+' + fmt(book.income), 'in') + item('Chiqim', '−' + fmt(book.expense), 'out') +
    (book.transfers ? item('Yo\'lga chiqqan / kelgan', money(book.transfers)) : '') +
    item((month ? 'Oy oxirida' : 'Oxirida') + (book.transfers ? " (yo'ldagi pulsiz)" : ''), money(book.end), 'end');

  const unlinked = firmPayments().filter(p => !p.accountId).length;
  const note = unlinked ? `<div class="fs-note warn">⚠️ ${unlinked} ta to'lov hisobga bog'lanmagan, qoldiqqa kirmagan.</div>` : '';
  const list = kassaShown(book, q);
  document.getElementById('kassaWrap').innerHTML = note + (list.length ? `
    <div class="table-wrap"><table>
      <thead><tr><th>Sana</th><th>Yozuv</th><th>Hisob</th><th style="text-align:right">Kirim</th><th style="text-align:right">Chiqim</th>
        <th style="text-align:right">Qoldiq</th><th></th></tr></thead>
      <tbody>${list.map(r => `<tr>
        <td style="white-space:nowrap">${formatDate(r.date)}</td>
        <td><div class="tx-nm">${escHtml(r.title)}</div>${r.detail ? `<div class="tx-mt">${escHtml(r.detail)}</div>` : ''}</td>
        <td>${escHtml((accById(r.accountId) || {}).name || '—')}</td>
        <td style="text-align:right" class="amount-positive">${r.amount > 0 ? fmt(r.amount) : ''}</td>
        <td style="text-align:right" class="amount-negative">${r.amount < 0 ? fmt(-r.amount) : ''}</td>
        <td style="text-align:right;font-weight:600;white-space:nowrap">${money(r.balance)}</td>
        <td>${r.paymentId ? `<button class="btn btn-sm btn-danger buxgalter-only" onclick="deletePayment('${r.paymentId}')">🗑</button>` : ''}</td>
      </tr>`).join('')}</tbody>
    </table></div>`
    : emptyState('💵', 'Harakat topilmadi', month ? 'Bu oyda pul harakati yo\'q. "Barcha davr"ni bosib ko\'ring' : '"Kirim / Chiqim" tugmasi orqali yozuv qo\'shing'));
}

// Bankdagi yoki qo'ldagi haqiqiy pulni dastur bilan solishtirish. Hech narsa saqlanmaydi.
function openReconcileModal() {
  const accs = firmAccounts(true);
  if (!accs.length) { toast('Avval hisob qo\'shing', 'warning'); return; }
  const chosen = document.getElementById('kassaAccountFilter').value;
  openModal('Qoldiqni solishtirish', `
    <div class="field"><label>Hisob</label><select id="rc_account" onchange="showReconcile()">
      ${accs.map(a => `<option value="${a.id}" ${a.id === chosen ? 'selected' : ''}>${escHtml(a.name)}</option>`).join('')}</select></div>
    <div class="field"><label>Haqiqiy qoldiq (bank ko'chirmasi yoki qo'ldagi pul)</label>
      <input id="rc_amount" type="text" inputmode="numeric" oninput="formatAmountInput(this); showReconcile()" placeholder="0"></div>
    <div id="rc_result"></div>`,
    '<button class="btn btn-secondary" onclick="closeModal()">Yopish</button>');
  showReconcile();
}

function showReconcile() {
  const id = document.getElementById('rc_account').value;
  const program = accountBalance(id, today());
  const typed = document.getElementById('rc_amount').value.trim();
  const diff = parseAmountInput('rc_amount') - program;
  document.getElementById('rc_result').innerHTML = `<div>Dasturda: <strong>${fmt(program)}</strong></div>` + (!typed ? '' :
    Math.abs(diff) < 1 ? '<div class="fs-check ok">✓ Qoldiq mos keldi</div>'
      : `<div class="fs-check bad">Farq: <strong>${fmt(diff)}</strong>. ${diff > 0
          ? 'Dasturda kirim yoki boshlang\'ich qoldiq yozilmagan bo\'lishi mumkin.'
          : 'Dasturda chiqim yozilmagan yoki kirim ikki marta yozilgan bo\'lishi mumkin.'}</div>`);
}

function exportKassaCSV() {
  const { account, month, q } = kassaFilters();
  const list = kassaShown(cashBook(account, month), q).reverse();
  if (!list.length) { toast('Eksport uchun ma\'lumot yo\'q', 'warning'); return; }
  downloadCSV([['Sana', 'Yozuv', 'Izoh', 'Hisob', 'Kirim', 'Chiqim', 'Qoldiq']].concat(list.map(r => [
    r.date, r.title, r.detail, (accById(r.accountId) || {}).name || '',
    r.amount > 0 ? Math.round(r.amount) : '', r.amount < 0 ? Math.round(-r.amount) : '', Math.round(r.balance)
  ])), `kassa_${today()}.csv`);
  toast('CSV yuklab olindi', 'success');
}
