/* ============================================================
   BALANSDAGI QARZ KIMDAN / KIMGA — kontragentlar bo'yicha ro'yxat
   Qoida bazadagi firm_balance_sheet bilan bir xil.
   ============================================================ */

function debtBreakdown(kind, asOf) {
  const type = kind === 'receivables' ? 'revenue' : 'expense';
  const paid = {};
  state.payments.forEach(p => {
    if (p.accountId && p.paymentDate <= asOf) paid[p.operationId] = (paid[p.operationId] || 0) + p.amount;
  });
  const groups = {};
  state.operations.forEach(o => {
    if (o.firmId !== activeFirmId) return;
    const c = catById(o.categoryId);
    if (!c || c.type !== type || (kind === 'payables' && c.pnlSection === 'tax')) return;
    const rest = (o.accrualDate <= asOf ? o.amount : 0) - (paid[o.id] || 0);
    if (rest <= 0) return;
    const key = o.contragentId || '';
    const g = groups[key] || (groups[key] = { name: contragentName(key) || 'Kontragent ko\'rsatilmagan', total: 0, items: [] });
    g.total += rest;
    g.items.push({ date: o.accrualDate, due: o.dueDate, rest, text: o.description || o.number || c.name });
  });
  return Object.values(groups).sort((a, b) => b.total - a.total);
}

function openDebtModal(kind, asOf) {
  const groups = debtBreakdown(kind, asOf);
  const total = groups.reduce((s, g) => s + g.total, 0);
  const title = kind === 'receivables' ? 'Debitorlik: kimdan olishimiz kerak' : 'Kreditorlik: kimga qarzimiz bor';
  const body = groups.length ? groups.map(g => `
    <details style="border-bottom:1px solid var(--border);padding:10px 0">
      <summary style="cursor:pointer;display:flex;justify-content:space-between;gap:12px">
        <strong>▸ ${escHtml(g.name)}</strong><strong style="white-space:nowrap">${fmt(g.total)}</strong>
      </summary>
      ${g.items.sort((a, b) => a.date.localeCompare(b.date)).map(i => `
        <div style="display:flex;justify-content:space-between;gap:12px;padding:8px 0 0 16px;font-size:13px">
          <div>${escHtml(i.text)}
            <div style="color:var(--text-muted);font-size:12px">${formatDate(i.date)}${i.due ? ' · muddat: ' + formatDate(i.due) : ''}${i.due && i.due < asOf ? ' <span class="badge danger">muddati o\'tgan</span>' : ''}</div>
          </div>
          <div style="white-space:nowrap">${fmt(i.rest)}</div>
        </div>`).join('')}
    </details>`).join('') + `
    <div style="display:flex;justify-content:space-between;padding-top:14px"><strong>Jami</strong><strong>${fmt(total)}</strong></div>`
    : '<div style="color:var(--text-muted)">Bu sanada qarz yo\'q.</div>';
  openModal(`${title} (${formatDate(asOf)})`, body, '<button class="btn btn-secondary" onclick="closeModal()">Yopish</button>', true);
}
