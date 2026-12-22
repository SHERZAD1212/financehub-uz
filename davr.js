/* ============================================================
   DAVRNI YOPISH — taqiqni bazaning o'zi qo'yadi, bu yerda faqat oyna
   ============================================================ */

function activeLock(month) {
  return state.locks.find(l => l.firm_id === activeFirmId && !l.reopened_at && l.month.slice(0, 7) === month);
}

// Oxirgi 24 ta tugagan oy
function finishedMonths() {
  const out = [];
  const now = new Date();
  for (let i = 1; i <= 24; i++) out.push(localDate(new Date(now.getFullYear(), now.getMonth() - i, 1)).slice(0, 7));
  return out;
}

async function changePeriod(month, close) {
  const text = close
    ? `${monthLabel(month)} yopiladi: shu oyning yozuvlarini qo'shib, o'zgartirib yoki o'chirib bo'lmaydi.`
    : `${monthLabel(month)} qayta ochiladi: yozuvlarni yana o'zgartirish mumkin bo'ladi.`;
  if (!(await confirmDialog(text, { okText: close ? 'Yopish' : 'Qayta ochish', danger: !close }))) return;
  const { error } = await sb.rpc(close ? 'close_period' : 'reopen_period', { f: activeFirmId, m: month + '-01' });
  if (error) { toast('Xatolik: ' + error.message, 'error', 6000); return; }
  toast(close ? 'Davr yopildi' : 'Davr ochildi', 'success');
  await refreshAndRender();
}

function renderDavr() {
  const when = ts => (ts ? formatDate(localDate(new Date(ts))) : '');
  const rows = finishedMonths().map(month => {
    const lock = activeLock(month);
    const past = state.locks.filter(l => l.firm_id === activeFirmId && l.reopened_at && l.month.slice(0, 7) === month)
      .sort((a, b) => b.reopened_at.localeCompare(a.reopened_at));
    const info = lock ? 'Yopilgan: ' + when(lock.closed_at)
      : past.length ? `Qayta ochilgan: ${when(past[0].reopened_at)}${past.length > 1 ? ` (${past.length} marta)` : ''}` : '';
    return `<tr>
      <td><strong>${monthLabel(month)}</strong></td>
      <td><span class="badge ${lock ? 'success' : 'muted'}">${lock ? '🔒 Yopiq' : 'Ochiq'}</span></td>
      <td style="color:var(--text-muted)">${info}</td>
      <td><div class="row-actions">
        <button class="btn btn-sm ${lock ? 'btn-secondary' : 'btn-primary'} buxgalter-only" onclick="changePeriod('${month}', ${!lock})">${lock ? 'Qayta ochish' : 'Yopish'}</button>
      </div></td>
    </tr>`;
  }).join('');
  document.getElementById('davrWrap').innerHTML = `
    <div class="table-wrap"><table>
      <thead><tr><th>Oy</th><th>Holati</th><th>Tarix</th><th></th></tr></thead>
      <tbody>${rows}</tbody>
    </table></div>`;
}
