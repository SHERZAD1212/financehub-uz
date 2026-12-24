/* ============================================================
   FIRMA BLANKI va BUYRUQ OYNASIDA DIREKTOR.
   Blank yopiq "hr-docs" papkasida turadi: <firma>/blank/<tur>-<tepa mm>-<id>.<png|jpg>
   tur: "tepa" — faqat tepa qism rasmi, "varaq" — butun A4 varaq (ramkasi bilan).
   ============================================================ */

const BLANK_FILE = /^(tepa|varaq)-(\d{1,3})-[0-9a-f-]+\.(png|jpg)$/;
const blankCache = {};      // firma id -> Promise({ kind, top, url } yoki null)
let newBlank = null;        // sozlamada tanlangan, hali saqlanmagan rasm

function loadBlank(firmId) {
  if (!blankCache[firmId]) {
    blankCache[firmId] = readBlank(firmId);
    blankCache[firmId].catch(() => { delete blankCache[firmId]; });   // xato eslab qolinmaydi, keyingi safar qayta uriniladi
  }
  return blankCache[firmId];
}
async function blankFiles(firmId) {
  const { data, error } = await sb.storage.from('hr-docs').list(`${firmId}/blank`, { limit: 100, sortBy: { column: 'created_at', order: 'desc' } });
  if (error) throw new Error(error.message);
  return (data || []).map(f => f.name).filter(n => BLANK_FILE.test(n));
}
async function readBlank(firmId) {
  const [name] = await blankFiles(firmId);
  if (!name) return null;
  const { data, error } = await sb.storage.from('hr-docs').download(`${firmId}/blank/${name}`);
  if (error) throw new Error(error.message);
  const [, kind, top] = name.match(BLANK_FILE);
  return { kind, top: Number(top), url: URL.createObjectURL(data) };
}

// Hujjat matnini blankka joylaydi. Blank bo'lmasa, firma nomi va STIR oddiy matn bilan yoziladi
function onBlank(blank, firm, inner) {
  if (blank && blank.kind === 'varaq') {
    return `<div class="hr-doc hr-varaq" style="padding-top:${blank.top}mm"><img class="hr-varaq-img" src="${blank.url}" alt="">${inner}</div>`;
  }
  const head = blank ? `<img class="hr-blank-top" src="${blank.url}" alt="">`
    : `<div class="hr-doc-firm">${escHtml(firm.name || '')}</div>
    <div class="hr-doc-req">${[firm.stir && 'STIR ' + firm.stir, firm.address].filter(Boolean).map(escHtml).join(' · ')}</div>`;
  return `<div class="hr-doc">${head}${inner}</div>`;
}

// ── Sozlama: blankni yuklash ──
function blankCard() {
  return `<div class="chart-card"><h3 class="hr-h">Firma blanki</h3>
    <div class="field-hint">Buyruqlar shu blankda chiqadi. PNG yoki JPG rasm, 10 MB gacha. Blank Word yoki PDF'da bo'lsa, uni rasm qilib saqlang.</div>
    <div id="blankBox"><div class="hr-muted">Yuklanmoqda...</div></div></div>`;
}
const blankSample = b => `<div class="hr-paper hr-blank-view">${onBlank(b, {}, `<h2>BUYRUQ № 1-K</h2><p>Buyruq matni shu yerdan boshlanadi. Blankdagi yozuv yoki ramka ustiga tushmasin.</p>`)}</div>`;

async function renderBlankBox() {
  const firmId = activeFirmId;
  let html;
  try {
    const b = await loadBlank(firmId);
    html = `${b ? blankSample(b) : '<div class="hr-muted">Blank yuklanmagan. Hozir buyruqda firma nomi va STIR oddiy matn bilan yoziladi.</div>'}
      <div class="buxgalter-only hr-blank-form">${fInput('bl_file', b ? 'Boshqa blank yuklash' : 'Blank rasmi', 'type="file" accept="image/png,image/jpeg" onchange="pickBlank()"')}
        ${b ? '<button class="btn btn-danger" onclick="removeBlank(this)">Blankni olib tashlash</button>' : ''}</div>`;
  } catch (e) {
    html = `<div class="field-hint hr-warn">Blankni ochib bo'lmadi: ${escHtml(e.message)}</div><button class="btn btn-secondary" onclick="renderBlankBox()">Qayta urinish</button>`;
  }
  const box = document.getElementById('blankBox');
  if (box && firmId === activeFirmId) box.innerHTML = html;
}

async function pickBlank() {
  const file = document.getElementById('bl_file').files[0];
  if (!file) return;
  if (!['image/png', 'image/jpeg'].includes(file.type)) { toast('Faqat PNG yoki JPG rasm tanlang', 'warning'); return; }
  if (file.size > 10 * 1024 * 1024) { toast('Fayl 10 MB dan katta', 'warning'); return; }
  const url = URL.createObjectURL(file), img = new Image();
  img.src = url;
  try { await img.decode(); } catch (e) { toast("Rasmni ochib bo'lmadi", 'error'); return; }
  const box = document.getElementById('blankBox');
  if (!box) return;
  // Bo'yi enidan uzun rasm butun varaq hisoblanadi, yotiq rasm tepa qism
  newBlank = { file, url, firmId: activeFirmId, kind: img.naturalHeight > img.naturalWidth ? 'varaq' : 'tepa', top: 50 };
  box.innerHTML = `<div id="bl_view"></div>
    ${fSelect('bl_kind', 'Bu rasm nima', [['varaq', 'Butun varaq (ramkasi bilan)'], ['tepa', 'Faqat tepa qism (logotip va rekvizit)']], newBlank.kind, 'onchange="syncBlank()"')}
    <div id="bl_topbox">${fInput('bl_top', 'Matn tepadan necha mm pastda boshlansin', `type="number" min="10" max="150" value="${newBlank.top}" oninput="syncBlank()"`)}</div>
    <div class="row-actions hr-blank-form"><button class="btn btn-secondary" onclick="renderBlankBox()">Bekor</button><button class="btn btn-primary" onclick="saveBlank(this)">Blankni saqlash</button></div>`;
  syncBlank();
}
function syncBlank() {
  newBlank.kind = fVal('bl_kind');
  newBlank.top = Math.min(150, Math.max(10, Math.round(num(fVal('bl_top'))) || 50));
  document.getElementById('bl_topbox').style.display = newBlank.kind === 'varaq' ? '' : 'none';
  document.getElementById('bl_view').innerHTML = blankSample(newBlank);
}

async function saveBlank(btn) {
  const b = newBlank;
  if (!b || b.firmId !== activeFirmId) { toast('Rasmni qayta tanlang', 'warning'); return; }
  setBtnLoading(btn, true);
  try {
    const old = await blankFiles(b.firmId), files = sb.storage.from('hr-docs');
    const name = `${b.kind}-${b.top}-${crypto.randomUUID()}.${b.file.type === 'image/png' ? 'png' : 'jpg'}`;
    const { error } = await files.upload(`${b.firmId}/blank/${name}`, b.file, { contentType: b.file.type });
    if (error) throw new Error(error.message);
    if (old.length) await files.remove(old.map(n => `${b.firmId}/blank/${n}`));   // qolib ketsa ham, eng yangisi ishlatiladi
    delete blankCache[b.firmId];
    toast('Blank saqlandi', 'success');
    await renderBlankBox();
  } catch (e) { toast('Xatolik: ' + e.message, 'error', 6000); } finally { setBtnLoading(btn, false); }
}
async function removeBlank(btn) {
  const firmId = activeFirmId;
  if (!(await confirmDialog("Blank o'chiriladi, buyruqlar yana oddiy ko'rinishda chiqadi. Davom etasizmi?"))) return;
  setBtnLoading(btn, true);
  try {
    const old = await blankFiles(firmId);
    const { error } = await sb.storage.from('hr-docs').remove(old.map(n => `${firmId}/blank/${n}`));
    if (error) throw new Error(error.message);
    delete blankCache[firmId];
    await renderBlankBox();
  } catch (e) { toast('Xatolik: ' + e.message, 'error', 6000); } finally { setBtnLoading(btn, false); }
}

// ── Buyruq oynasida direktorni belgilash ──
function directorBox(o) {
  const d = orderDirector(o);
  const form = `<b>Direktorni belgilash</b><small>Bir marta yozing: shu buyruqqa va keyingi hamma buyruq, shartnoma va vedomostga o'zi tushadi.</small>
    ${fRow(fInput('d_name', 'Direktor F.I.Sh. *', `value="${escHtml(d.name || '')}" placeholder="Masalan: Karimov A. B."`), fInput('d_title', 'Lavozimi', `value="${escHtml(d.title || 'Direktor')}"`))}
    ${fInput('d_city', 'Shahar (buyruqda yoziladi)', `value="${escHtml(d.city || '')}" placeholder="Masalan: Toshkent shahri"`)}
    <button class="btn btn-primary" onclick="saveDirector('${o.id}', this)">Saqlash va buyruqqa yozish</button>`;
  return d.name
    ? `<div class="hr-item"><span>${escHtml(d.title)}: <b>${escHtml(d.name)}</b></span><button class="btn btn-sm btn-secondary" onclick="this.parentNode.nextElementSibling.style.display='';this.remove()">O'zgartirish</button></div><div class="hr-sign" style="display:none">${form}</div>`
    : `<div class="hr-sign">${form}</div>`;
}
async function saveDirector(id, btn) {
  const o = state.hr.orders.find(x => x.id === id), name = fVal('d_name');
  if (!name) { toast('Direktorning F.I.Sh. ini yozing', 'warning'); return; }
  const d = { name, title: fVal('d_title') || 'Direktor', city: fVal('d_city') };
  setBtnLoading(btn, true);
  try {
    const a = await sb.from('hr_settings').upsert({ firm_id: o.firm_id, director_name: d.name, director_title: d.title, city: d.city });
    if (a.error) throw new Error(a.error.message);
    const b = await sb.from('hr_orders').update({ data: { ...o.data, director: d } }).eq('id', id);
    if (b.error) throw new Error(b.error.message);
    await refreshAndRender();
    openOrder(id);
    toast('Direktor buyruqqa yozildi', 'success');
  } catch (e) { toast('Xatolik: ' + e.message, 'error', 6000); } finally { setBtnLoading(btn, false); }
}
