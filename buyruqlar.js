/* ============================================================
   KADRLAR BUYRUQLARI — matnlar O'zbekiston Respublikasi Mehnat kodeksi
   (O'RQ-798, lex.uz/docs/-6257288) moddalariga havola bilan tuziladi.
   Buyruq chop etiladi, direktor imzolaydi, nusxasi yuklangach oylikka ta'sir qiladi.
   ============================================================ */

const ORDER_TYPES = {
  hire: 'Ishga qabul qilish', change: "Oylik yoki lavozim o'zgarishi", dismiss: "Ishdan bo'shatish",
  bonus: 'Mukofot yoki moddiy yordam', fine: 'Jarima', deduction: 'Ish haqidan ushlab qolish',
  leave: "Mehnat ta'tili", unpaid_leave: "Ish haqi saqlanmaydigan ta'til", trip: 'Xizmat safari'
};
const ORDER_TITLES = {
  hire: 'Ishga qabul qilish to\'g\'risida', dismiss: 'Mehnat shartnomasini bekor qilish to\'g\'risida',
  bonus: 'Mukofotlash to\'g\'risida', fine: 'Intizomiy jazo chorasini qo\'llash to\'g\'risida',
  deduction: 'Ish haqidan ushlab qolish to\'g\'risida', leave: 'Har yilgi mehnat ta\'tili berish to\'g\'risida',
  unpaid_leave: 'Ish haqi saqlanmaydigan ta\'til berish to\'g\'risida', trip: 'Xizmat safariga yuborish to\'g\'risida'
};
const PAY_TYPES = {
  fixed: 'Belgilangan oylik', daily: 'Kunbay', hourly: 'Soatbay', piece: 'Ishbay',
  percent: 'Foiz (KPI)', manual: "Har oy qo'lda yoziladi"
};

// Mehnat kodeksi 170-modda: asos kodeks moddasi (bandi) ta'rifiga aniq mos yoziladi
const DISMISS_GROUNDS = {
  '160': ["Xodimning tashabbusi (o'z arizasi)", "xodimning tashabbusiga ko'ra", '160-moddasi', 'xodimning arizasi'],
  '157': ['Taraflarning kelishuvi', "taraflarning kelishuviga ko'ra", '157-moddasi', "mehnat shartnomasiga qo'shimcha kelishuv"],
  '158': ['Shartnoma muddati tugashi', 'uning muddati tugashi munosabati bilan', '158-moddasi', 'muddatli mehnat shartnomasi, ogohlantirish xati'],
  '161-1': ['Ish beruvchi: tashkilot tugatilishi', "ish beruvchining tashabbusiga ko'ra, tashkilot tugatilganligi munosabati bilan", '161-moddasi ikkinchi qismining 1-bandi', 'tugatish to\'g\'risidagi qaror, ogohlantirish xati'],
  '161-2': ['Ish beruvchi: shtat qisqarishi', "ish beruvchining tashabbusiga ko'ra, xodimlar soni yoki shtati o'zgarganligi munosabati bilan", '161-moddasi ikkinchi qismining 2-bandi', 'yangi shtat jadvali, ogohlantirish xati'],
  '161-3': ['Ish beruvchi: malakasi yetarli emas', "ish beruvchining tashabbusiga ko'ra, xodimning malakasi yetarli bo'lmaganligi sababli egallab turgan lavozimiga muvofiq emasligi munosabati bilan", '161-moddasi ikkinchi qismining 3-bandi', 'attestatsiya xulosasi, ogohlantirish xati'],
  '161-4': ['Ish beruvchi: majburiyatlarni muntazam buzish', "ish beruvchining tashabbusiga ko'ra, xodim o'z mehnat majburiyatlarini muntazam ravishda buzganligi uchun", '161-moddasi ikkinchi qismining 4-bandi', 'avvalgi intizomiy jazo buyrug\'i, xodimning tushuntirish xati'],
  '161-5': ['Ish beruvchi: bir marta qo\'pol buzish', "ish beruvchining tashabbusiga ko'ra, xodim o'z mehnat majburiyatlarini bir marta qo'pol ravishda buzganligi uchun", '161-moddasi ikkinchi qismining 5-bandi', 'dalolatnoma, xodimning tushuntirish xati'],
  '168-1': ['Harbiy xizmatga chaqirilgan', 'xodim harbiy yoki muqobil xizmatga chaqirilganligi munosabati bilan', '168-moddasi birinchi qismining 1-bandi', 'chaqiruv qog\'ozi'],
  '168-8': ['Xodim vafot etgan', 'xodim vafot etganligi munosabati bilan', '168-moddasi birinchi qismining 8-bandi', "o'lim haqidagi guvohnoma"]
};
// Mehnat kodeksi 269-modda
const DEDUCTION_GROUNDS = {
  consent: ['Xodimning yozma roziligi bilan', '269-moddasi birinchi qismi', 'xodimning yozma roziligi'],
  advance: ["Qaytarilmagan bo'nak yoki hisobdagi xato", '269-moddasi ikkinchi qismining 3-bandi', 'hisob-kitob ma\'lumotnomasi'],
  damage: ['Yetkazilgan zarar (o\'rtacha oylikdan oshmaydi)', '269-moddasi ikkinchi qismining 4-bandi', 'zarar miqdorini aniqlash dalolatnomasi'],
  court: ['Sud qarori yoki ijro hujjati', '269-moddasi ikkinchi qismining 2-bandi', 'ijro hujjati']
};

const UZ_MONTHS = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'];
function longDate(d) {
  if (!d) return '____-yil "___" __________';
  const [y, m, day] = d.split('-').map(Number);
  return `${y}-yil ${day}-${UZ_MONTHS[m - 1]}`;
}
const sumText = v => Math.round(num(v)).toLocaleString('ru-RU') + " so'm";
const contractText = e => `${longDate(e.contract_date)}dagi ${e.contract_number || '____'}-sonli mehnat shartnomasi`;

// Kelishuv shartining o'qiladigan matni
function payText(t) {
  const basis = t.is_net ? "daromad solig'i ushlangandan keyin qo'lga tegadigan summa" : "daromad solig'i ushlangunga qadar";
  const extra = t.pay_type !== 'percent' && num(t.percent) ? `, bundan tashqari natijadan ${num(t.percent)} foiz` : '';
  const main = {
    fixed: `oyiga ${sumText(t.rate)} miqdorida maosh`, daily: `ishlangan har bir kun uchun ${sumText(t.rate)}`,
    hourly: `ishlangan har bir soat uchun ${sumText(t.rate)}`, piece: `bajarilgan har bir ish birligi uchun ${sumText(t.rate)}`,
    percent: `natijadan ${num(t.percent)} foiz miqdorida haq`, manual: 'mehnat shartnomasida kelishilgan tartibda har oy belgilanadigan haq'
  }[t.pay_type];
  return `${main}${extra} (${basis})`;
}

// Har tur uchun: huquqiy asos, buyruq bandlari, ilova qilinadigan hujjat
function orderText(type, e, eff, to, d) {
  const code = "O'zbekiston Respublikasi Mehnat kodeksining";
  const dept = (state.hr.departments.find(x => x.id === d.department_id) || {}).name || '';
  const who = d.now_position ? `${d.now_position} ${e.full_name}` : e.full_name;
  const range = `${longDate(eff)}dan ${longDate(to)}gacha`;
  const hrNote = "Kadrlar hisobi uchun mas'ul xodim ma'lumotlarni xodimning mehnat daftarchasiga va \"Yagona milliy mehnat tizimi\"ga kiritsin.";
  const build = {
    hire: () => [`${code} 127-moddasiga muvofiq hamda ${contractText(e)} asosida`, [
      `${e.full_name} ${longDate(eff)}dan boshlab "${dept}" bo'limiga ${d.position} lavozimiga ${d.secondary ? "o'rindoshlik asosida" : 'asosiy ish joyi sifatida'} ishga qabul qilinsin.`,
      `Unga ${payText(d)} belgilansin.`,
      num(d.probation) ? `Mehnat kodeksining 129 va 130-moddalariga muvofiq ${num(d.probation)} oylik dastlabki sinov muddati belgilansin.` : '',
      hrNote], `${contractText(e)}, xodimning arizasi`],
    change: () => {
      const moved = d.old && (d.old.position !== d.position || d.old.department_id !== d.department_id);
      return [`${code} ${moved ? '133, 138, 139 va 140-moddalariga' : '133 va 135-moddalariga'} muvofiq hamda mehnat shartnomasi taraflarining kelishuviga asosan`, [
        moved ? `${who} o'zining roziligi bilan ${longDate(eff)}dan boshlab "${dept}" bo'limiga ${d.position} lavozimiga doimiy ishga o'tkazilsin.` : '',
        `${moved ? 'Unga' : who + 'ga'} ${longDate(eff)}dan boshlab ${payText(d)} belgilansin.`,
        `Buxgalteriya oylikni shu sanadan yangi shartlar bo'yicha hisoblasin.`,
        moved ? hrNote : ''], `${contractText(e)}ga ${longDate(d.agreement_date)}dagi qo'shimcha kelishuv`];
    },
    dismiss: () => {
      const g = DISMISS_GROUNDS[d.ground];
      return [`${code} ${g[2]} va 170-moddasiga muvofiq`, [
        `${who} bilan tuzilgan ${contractText(e)} ${g[1]} ${longDate(eff)}da bekor qilinsin. Shu kun oxirgi ish kuni hisoblansin.`,
        d.reason ? `Holat: ${d.reason}` : '',
        num(d.comp_days) ? `Mehnat kodeksining 234-moddasiga muvofiq foydalanilmagan mehnat ta'tilining haq to'lanadigan ${num(d.comp_days)} kuni uchun pulli kompensatsiya to'lansin.` : '',
        "Buxgalteriya xodim bilan to'liq hisob-kitob qilsin.",
        "Mehnat shartnomasi bekor qilingan kuni xodimga mehnat daftarchasi (yoki elektron mehnat daftarchasidan ko'chirma) va ushbu buyruqning ko'chirma nusxasi berilsin (Mehnat kodeksining 171-moddasi)."], d.basis || g[3]];
    },
    bonus: () => [`${code} 248-moddasiga muvofiq`, [
      `${who}ga ${d.reason} uchun ${sumText(d.amount)} miqdorida ${d.kind === 'aid' ? 'moddiy yordam' : 'mukofot'} ${d.is_net ? "(qo'lga tegadigan summa) " : ''}to'lansin.`,
      `Buxgalteriya ushbu summani ${UZ_MONTHS[Number(eff.slice(5, 7)) - 1]} oyi ish haqi bilan birga hisoblasin.`], d.basis || 'bildirgi'],
    fine: () => [`${code} 312-moddasi birinchi qismining 2-bandi va 313-moddasiga muvofiq`, [
      `${who}ga ${longDate(d.fault_date)}da sodir etilgan quyidagi mehnat intizomi buzilishi uchun ${sumText(d.amount)} miqdorida jarima solinsin: ${d.reason}.`,
      "Buxgalteriya jarimani Mehnat kodeksining 269 va 270-moddalari talablariga rioya qilgan holda ish haqidan ushlab qolsin.",
      "Buyruq xodimga uch ish kuni ichida imzo qo'ydirib e'lon qilinsin."], d.basis || 'xodimning yozma tushuntirish xati'],
    deduction: () => {
      const g = DEDUCTION_GROUNDS[d.ground];
      return [`${code} ${g[1]} va 270-moddasiga muvofiq`, [
        `${who}ning ish haqidan ${sumText(d.amount)} ushlab qolinsin. Sababi: ${d.reason}.`,
        "Har bir to'lovda ushlab qolinadigan umumiy summa hisoblangan ish haqining ellik foizidan oshmasin."], d.basis || g[2]];
    },
    leave: () => [`${code} 216, 217, 221 va 233-moddalariga muvofiq`, [
      `${who}ga ${d.work_year ? d.work_year + ' ish yili uchun ' : ''}${range} (ishlanmaydigan bayram kunlarisiz ${num(d.days)} kalendar kun) har yilgi mehnat ta'tili berilsin.`,
      "Buxgalteriya ta'til haqini o'rtacha ish haqidan kelib chiqib hisoblasin va ta'til boshlanguniga qadar oxirgi ish kunidan kechiktirmay to'lasin."], d.basis || "xodimning arizasi yoki ta'tillar jadvali"],
    unpaid_leave: () => [`${code} 241-moddasiga muvofiq`, [
      `${who}ga ${range} ish haqi saqlanmaydigan ta'til berilsin.`, `Sababi: ${d.reason}.`], d.basis || 'xodimning yozma arizasi'],
    trip: () => [`${code} 287-moddasiga va Vazirlar Mahkamasining 2022-yil 2-avgustdagi 424-sonli qarori bilan tasdiqlangan nizomga muvofiq`, [
      `${who} ${range} ${d.place}ga xizmat safariga yuborilsin.`, `Safar maqsadi: ${d.reason}.`,
      "Buxgalteriya yo'lkira, turar joy va sutkalik xarajatlarni belgilangan tartibda qoplasin."], d.basis || 'xizmat topshirig\'i']
  }[type]();
  return JSON.stringify({ base: build[0], items: build[1].filter(Boolean), basis: build[2] });
}

function orderTitle(o) {
  if (o.type === 'change') {
    const old = o.data.old;
    return old && (old.position !== o.data.position || old.department_id !== o.data.department_id)
      ? "Boshqa ishga o'tkazish to'g'risida" : "Mehnatga haq to'lash shartlarini o'zgartirish to'g'risida";
  }
  if (o.type === 'bonus' && o.data.kind === 'aid') return "Moddiy yordam ko'rsatish to'g'risida";
  return ORDER_TITLES[o.type];
}

function orderHtml(o, blank) {
  const firm = state.firms.find(f => f.id === o.firm_id) || {};
  const s = orderDirector(o);
  const e = hrEmployee(o.employee_id) || {};
  const t = JSON.parse(o.body);
  return onBlank(blank, firm, `
    <h2>BUYRUQ № ${escHtml(o.number)}</h2>
    <div class="hr-doc-line"><span>${longDate(o.order_date)}</span><span>${escHtml(s.city)}</span></div>
    <h3>${escHtml(orderTitle(o))}</h3>
    <p>${escHtml(t.base)}</p>
    <p class="hr-doc-order">BUYURAMAN:</p>
    <ol>${t.items.map(i => `<li>${escHtml(i)}</li>`).join('')}</ol>
    <p>Asos: ${escHtml(t.basis)}.</p>
    <div class="hr-doc-sign"><span>${escHtml(s.title)}</span><i></i><span>${escHtml(s.name || '____________________')}</span></div>
    <div class="hr-doc-sign small"><span>Buyruq bilan tanishdim</span><i></i><span>${escHtml(e.full_name || '')}</span></div>
    <div class="hr-doc-date">"____" ______________ 20___-yil</div>`);
}

async function printHtml(html) {
  const area = document.getElementById('printArea');
  area.innerHTML = html;
  await Promise.all([...area.querySelectorAll('img')].map(i => i.decode()));   // rasm ochilmasdan chop etilmasin
  window.print();
}

// ── Buyruq oynasi: ko'rish, chop etish, imzolangan nusxani yuklash ──
const ORDER_STATUS = { draft: ['Imzo kutilmoqda', 'warning'], signed: ['Imzolangan', 'success'], cancelled: ['Bekor qilingan', 'muted'] };

function openOrder(id) {
  const o = state.hr.orders.find(x => x.id === id);
  if (!o) return;
  const draft = o.status === 'draft', edit = canEdit();
  const noName = !orderDirector(o).name;
  openModal(`Buyruq № ${escHtml(o.number)} <span class="badge ${ORDER_STATUS[o.status][1]}">${ORDER_STATUS[o.status][0]}</span>`, `
    <div class="hr-paper" id="ordPaper">${orderHtml(o)}</div>
    ${draft && edit ? directorBox(o) : ''}
    ${draft && noName && !edit ? '<div class="field-hint hr-warn">Direktorning ismi yozilmagan. Uni buxgalter shu oynada yozadi.</div>' : ''}
    ${draft && edit ? `<div class="hr-sign">
      <b>Imzolangan nusxani yuklash</b>
      <small>Chop eting, direktor va xodim imzolasin, keyin skan yoki rasmini yuklang (PDF, JPG, PNG, 10 MB gacha). Shundan keyin buyruq oylikka ta'sir qiladi.</small>
      <div class="field-row"><div class="field"><label>Fayl</label><input type="file" id="ord_file" accept="application/pdf,image/jpeg,image/png"></div>
      <div class="field"><label>Imzolangan sana</label><input type="date" id="ord_signed" value="${today()}"></div></div>
      <button class="btn btn-primary" onclick="signOrder('${o.id}', this)">Yuklash va kuchga kiritish</button></div>` : ''}`,
    `${edit && draft ? `<button class="btn btn-danger" onclick="removeOrder('${o.id}')">O'chirish</button>` : ''}
     ${edit && o.status === 'signed' ? `<button class="btn btn-danger" onclick="cancelOrder('${o.id}')">Bekor qilish</button>` : ''}
     ${o.scan_path ? `<button class="btn btn-secondary" onclick="openHrFile('${escHtml(o.scan_path)}')">Imzolangan nusxa</button>` : ''}
     ${orderContractLabel(o) ? `<button class="btn btn-secondary" onclick="printContract('${o.id}')">${orderContractLabel(o)}</button>` : ''}
     <button class="btn btn-primary" onclick="printOrder('${o.id}')">Buyruqni chop etish</button>`, true);
  const paper = document.getElementById('ordPaper');
  loadBlank(o.firm_id).then(b => { if (b) paper.innerHTML = orderHtml(o, b); }, () => toast("Firma blankini ochib bo'lmadi", 'warning'));
}
async function printOrder(id) {
  const o = state.hr.orders.find(x => x.id === id);
  try { await printHtml(orderHtml(o, await loadBlank(o.firm_id))); } catch (e) { toast("Firma blankini ochib bo'lmadi, qayta urinib ko'ring", 'error', 6000); }
}

async function uploadHrFile(file, employeeId) {
  const ext = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png' }[file.type];
  if (!ext) throw new Error('Faqat PDF, JPG yoki PNG yuklang');
  if (file.size > 10 * 1024 * 1024) throw new Error('Fayl 10 MB dan katta');
  const path = `${activeFirmId}/${employeeId}/${crypto.randomUUID()}.${ext}`;
  const { error } = await sb.storage.from('hr-docs').upload(path, file, { contentType: file.type });
  if (error) throw new Error(error.message);
  return path;
}

async function openHrFile(path) {
  const { data, error } = await sb.storage.from('hr-docs').createSignedUrl(path, 300);
  if (error) { toast('Xatolik: ' + error.message, 'error'); return; }
  const a = document.createElement('a');
  a.href = data.signedUrl; a.target = '_blank'; a.rel = 'noopener';
  a.click();
}

async function signOrder(id, btn) {
  const o = state.hr.orders.find(x => x.id === id);
  const file = document.getElementById('ord_file').files[0];
  const date = document.getElementById('ord_signed').value;
  if (!file) { toast('Imzolangan nusxani tanlang', 'warning'); return; }
  if (!date) { toast('Imzolangan sanani kiriting', 'warning'); return; }
  setBtnLoading(btn, true);
  try {
    if (!(o.data && o.data.director) && directorSnapshot()) {      // imzolangan hujjatda o'sha paytdagi direktor qoladi
      const r = await sb.from('hr_orders').update({ data: { ...o.data, director: directorSnapshot() } }).eq('id', id);
      if (r.error) throw new Error(r.error.message);
    }
    const path = await uploadHrFile(file, o.employee_id);
    const { error } = await sb.rpc('hr_sign_order', { p_order: id, p_path: path, p_signed_on: date });
    if (error) { await sb.storage.from('hr-docs').remove([path]); throw new Error(error.message); }
    closeModal();
    toast('Buyruq kuchga kirdi', 'success');
    await refreshAndRender();
  } catch (e) { toast('Xatolik: ' + e.message, 'error', 6000); } finally { setBtnLoading(btn, false); }
}

async function removeOrder(id) {
  if (!(await confirmDialog("Imzolanmagan buyruq o'chiriladi. Davom etasizmi?"))) return;
  await moneyWrite(sb.from('hr_orders').delete().eq('id', id), null, "O'chirildi");
}
async function cancelOrder(id) {
  if (!(await confirmDialog("Buyruq bekor qilinadi va oylikka ta'siri olib tashlanadi. Buyruq ro'yxatda \"bekor qilingan\" deb qoladi. Davom etasizmi?", { okText: 'Ha, bekor qilish' }))) return;
  await moneyWrite(sb.rpc('hr_cancel_order', { p_order: id }), null, 'Buyruq bekor qilindi');
}

// ── Yangi buyruq ──
const fInput = (id, label, attrs = '') => `<div class="field"><label>${label}</label><input id="${id}" ${attrs}></div>`;
const fMoney = (id, label, value) => fInput(id, label, `type="text" inputmode="numeric" placeholder="0" oninput="formatAmountInput(this)" value="${value ? Math.round(value).toLocaleString('ru-RU') : ''}"`);
const fDate = (id, label, value = today()) => fInput(id, label, `type="date" value="${value || ''}"`);
const fSelect = (id, label, options, value, attrs = '') => `<div class="field"><label>${label}</label><select id="${id}" ${attrs}>${options
  .map(([v, l]) => `<option value="${escHtml(v)}" ${String(v) === String(value) ? 'selected' : ''}>${escHtml(l)}</option>`).join('')}</select></div>`;
const fRow = (...f) => `<div class="field-row">${f.join('')}</div>`;
const fVal = id => (document.getElementById(id)?.value || '').trim();

// Kelishuv shartlari (ishga olish va o'zgartirishda bir xil)
function termsFields(t = {}) {
  const depts = hrDepartments().map(d => [d.id, d.name]);
  return fRow(fSelect('t_dept', "Bo'lim (P&L'da shu nom bilan chiqadi) *", depts.concat([['new', "+ Yangi bo'lim"]]), t.department_id || (depts[0] || ['new'])[0], 'onchange="syncTerms()"'),
      fInput('t_position', 'Lavozimi *', `value="${escHtml(t.position || '')}" placeholder="Masalan: buxgalter"`)) +
    `<div id="t_newdept">${fInput('t_deptname', "Yangi bo'lim nomi *", 'placeholder="Masalan: Marketing"')}</div>` +
    fRow(fSelect('t_type', 'Haq qanday beriladi *', Object.entries(PAY_TYPES), t.pay_type || 'fixed', 'onchange="syncTerms()"'),
      `<div id="t_ratebox">${fMoney('t_rate', '<span id="t_ratelabel">Summa</span> *', t.rate)}</div>`) +
    fRow(fSelect('t_net', 'Kelishilgan summa', [['0', "Soliq ushlanmagan (hisoblangan)"], ['1', "Qo'lga tegadigan"]], t.is_net ? '1' : '0'),
      `<div id="t_daysbox">${fSelect('t_days', 'Kelmagan kun uchun', [['1', 'Oylikdan kamayadi'], ['0', "Kamaymaydi, har oy bir xil"]], t.by_days === false ? '0' : '1')}</div>`) +
    `<div id="t_percentbox">${fInput('t_percent', '<span id="t_percentlabel">Foiz</span>', `type="number" min="0" max="100" step="0.1" value="${num(t.percent) || ''}"`)}</div>`;
}
function syncTerms() {
  const type = fVal('t_type'), show = (id, on) => { document.getElementById(id).style.display = on ? '' : 'none'; };
  show('t_newdept', fVal('t_dept') === 'new');
  show('t_ratebox', !['percent', 'manual'].includes(type));
  show('t_daysbox', type === 'fixed');
  show('t_percentbox', type !== 'manual');
  document.getElementById('t_ratelabel').textContent = { fixed: "Oylik summa (so'm)", daily: "Bir kun uchun (so'm)", hourly: "Bir soat uchun (so'm)", piece: "Bir birlik uchun (so'm)" }[type] || 'Summa';
  document.getElementById('t_percentlabel').textContent = type === 'percent' ? 'Foiz *' : "Qo'shimcha foiz (sotuv yoki KPI, bo'lmasa bo'sh qoldiring)";
}
async function readTerms() {
  const t = { department_id: fVal('t_dept'), position: fVal('t_position'), pay_type: fVal('t_type'), rate: parseAmountInput('t_rate'),
    percent: num(fVal('t_percent')), is_net: fVal('t_net') === '1', by_days: fVal('t_days') === '1' };
  if (['percent', 'manual'].includes(t.pay_type)) t.rate = 0;
  if (t.pay_type === 'manual') t.percent = 0;
  if (!t.position) throw new Error('Lavozimni yozing');
  if (!['percent', 'manual'].includes(t.pay_type) && !t.rate) throw new Error('Haq summasini yozing');
  if (t.percent < 0 || t.percent > 100 || (t.pay_type === 'percent' && !t.percent)) throw new Error("Foiz 0 dan katta va 100 dan oshmasin");
  if (t.department_id === 'new') {
    const name = fVal('t_deptname');
    if (!name) throw new Error("Bo'lim nomini yozing");
    const { data, error } = await sb.from('departments').insert({ firm_id: activeFirmId, name }).select().single();
    if (error) throw new Error(error.message.includes('duplicate') ? "Bunday bo'lim bor" : error.message);
    state.hr.departments.push(data);
    t.department_id = data.id;
    const select = document.getElementById('t_dept');      // xato bo'lib qayta bosilsa, ikkinchi marta ochilmaydi
    select.add(new Option(name, data.id), 0); select.value = data.id; syncTerms();
  }
  return t;
}

// Buyruqni saqlab, darhol ko'rsatadi
async function saveOrder(type, employee, date, eff, to, data) {
  data.director = directorSnapshot();
  const { data: row, error } = await sb.from('hr_orders').insert({ firm_id: activeFirmId, employee_id: employee.id, type,
    order_date: date, effective_date: eff, date_to: to || null, data, body: orderText(type, employee, eff, to, data) }).select().single();
  if (error) throw new Error(error.message);
  closeModal();
  await refreshAndRender();
  openOrder(row.id);
}

function openHireModal(employeeId) {
  const e = employeeId ? hrEmployee(employeeId) : null;
  openModal(e ? `Ishga qabul qilish: ${escHtml(e.full_name)}` : 'Yangi xodim', `
    ${e ? '' : fRow(fInput('h_name', 'F.I.Sh. (to\'liq) *'), fInput('h_phone', 'Telefon'))}
    ${fRow(fInput('h_contract', 'Mehnat shartnomasi raqami *', `value="${escHtml(e && !e.fired_on ? e.contract_number || '' : '')}"`), fDate('h_cdate', 'Shartnoma sanasi *'))}
    ${fRow(fDate('h_start', 'Ish boshlaydigan sana *'), fDate('h_order', 'Buyruq sanasi *'))}
    ${termsFields()}
    ${fRow(fSelect('h_sec', 'Ish joyi', [['0', 'Asosiy'], ['1', "O'rindoshlik"]], '0'),
      fSelect('h_prob', 'Sinov muddati', [['0', "Yo'q"], ['1', '1 oy'], ['2', '2 oy'], ['3', '3 oy'], ['6', '6 oy (faqat rahbar va bosh buxgalter)']], '0'))}
    ${fRow(fInput('h_hours', 'Haftasiga ish soati', 'type="number" min="1" max="40" value="40"'), fInput('h_leave', "Yillik ta'til (kalendar kun)", 'type="number" min="21" value="21"'))}
    ${fRow(fSelect('h_term', 'Shartnoma muddati', [['0', 'Muddatsiz'], ['1', 'Muddatli']], '0', 'onchange="syncHire()"'), fInput('h_used', "Shu ishda avval olgan ta'til kuni", 'type="number" min="0" value="0"'))}
    <div id="h_termbox">${fRow(fDate('h_until', 'Qachongacha *', ''), fInput('h_ureason', 'Muddatli bo\'lish sababi *', 'placeholder="Masalan: mavsumiy ish"'))}
      <div class="field-hint">Muddatli shartnoma faqat qonundagi asos bo'lsa tuziladi va 3 yildan oshmaydi (110, 112 va 113-moddalar).</div></div>
    <div class="field-hint">Mehnat shartnomasi va ishga qabul qilish buyrug'i avtomat tuziladi. Avval shartnoma imzolanadi, buyruq unga asoslanadi (127-modda).</div>`,
    `<button class="btn btn-secondary" onclick="closeModal()">Bekor</button>
     <button class="btn btn-primary" onclick="saveHire('${employeeId || ''}', this)">Hujjatlarni tuzish</button>`, true);
  syncTerms();
  syncHire();
}
function syncHire() { document.getElementById('h_termbox').style.display = fVal('h_term') === '1' ? '' : 'none'; }
let hirePending = null;   // xodim yozilib, buyruqda xato chiqsa, qayta bosilganda ikkinchi xodim ochilmaydi
async function saveHire(employeeId, btn) {
  setBtnLoading(btn, true);
  try {
    const name = employeeId ? '' : fVal('h_name');
    if (!employeeId && !name) throw new Error('F.I.Sh. ni yozing');
    if (!fVal('h_contract') || !fVal('h_cdate')) throw new Error('Mehnat shartnomasi raqami va sanasini yozing');
    if (!fVal('h_start') || !fVal('h_order')) throw new Error('Sanalarni kiriting');
    if (fVal('h_cdate') > fVal('h_start')) throw new Error('Shartnoma sanasi ish boshlanishidan keyin bo\'lmasin');
    const until = fVal('h_term') === '1' ? fVal('h_until') : '', leave = num(fVal('h_leave')), hours = num(fVal('h_hours'));
    if (fVal('h_term') === '1') {
      if (!until || !fVal('h_ureason')) throw new Error('Shartnoma tugash sanasi va sababini yozing');
      if (until <= fVal('h_start')) throw new Error("Tugash sanasi ish boshlanishidan keyin bo'lsin");
      if (until > addDays(addMonths(fVal('h_start').slice(0, 7), 36) + '-01', Number(fVal('h_start').slice(8)) - 1)) throw new Error('Muddatli shartnoma 3 yildan oshmaydi');
    }
    if (leave < 21) throw new Error("Yillik ta'til 21 kundan kam bo'lmaydi");
    if (!(hours > 0 && hours <= 40)) throw new Error('Haftasiga ish vaqti 40 soatdan oshmaydi');
    const terms = await readTerms();
    const row = { contract_number: fVal('h_contract'), contract_date: fVal('h_cdate') };
    if (!employeeId) { row.full_name = name; row.phone = fVal('h_phone') || null; }
    const id = employeeId || (hirePending && hirePending.name === name ? hirePending.id : '');
    const { data: employee, error } = id
      ? await sb.from('employees').update(row).eq('id', id).select().single()
      : await sb.from('employees').insert({ firm_id: activeFirmId, ...row }).select().single();
    if (error) throw new Error(error.message);
    if (!employeeId) hirePending = { id: employee.id, name };
    await saveOrder('hire', employee, fVal('h_order'), fVal('h_start'), null, { ...terms, secondary: fVal('h_sec') === '1', probation: num(fVal('h_prob')),
      contract_number: row.contract_number, contract_date: row.contract_date, until, until_reason: until ? fVal('h_ureason') : '', leave_days: leave, leave_used: num(fVal('h_used')), hours });
    hirePending = null;
  } catch (e) { toast(e.message, 'warning', 5000); } finally { setBtnLoading(btn, false); }
}

function openOrderForm(employeeId, type) {
  const e = hrEmployee(employeeId), t = lastTerm(employeeId, '9999-12-31');
  const avg = averageDaily(employeeId, currentMonth(), t);
  const amount = fMoney('o_amount', "Summa (so'm) *");
  const reason = (label, hint = '') => fInput('o_reason', label + ' *', `placeholder="${hint}"`);
  const basis = placeholder => fInput('o_basis', 'Asos hujjat (raqami, sanasi)', `placeholder="${escHtml(placeholder)}"`);
  const grounds = g => Object.entries(g).map(([k, v]) => [k, v[0]]);
  const eff = label => fRow(fDate('o_eff', label + ' *'), fDate('o_date', 'Buyruq sanasi *'));
  const range = fRow(fDate('o_eff', 'Boshlanishi *'), fDate('o_to', 'Oxirgi kuni *', '')) + fDate('o_date', 'Buyruq sanasi *');
  const body = {
    change: () => fRow(fDate('o_eff', 'Qaysi sanadan *'), fDate('o_date', 'Buyruq sanasi *')) + termsFields(t) + fDate('o_agree', "Qo'shimcha kelishuv sanasi *") +
      '<div class="field-hint">Xodimning roziligi kerak: mehnat shartnomasiga qo\'shimcha kelishuv tuziladi (Mehnat kodeksi, 135 va 140-moddalar).</div>',
    dismiss: () => eff('Oxirgi ish kuni') + fSelect('o_ground', 'Asosi *', grounds(DISMISS_GROUNDS), '160') +
      fInput('o_reason', 'Holat tafsiloti', 'placeholder="Ish beruvchi tashabbusi bo\'lsa, aniq yozing"') +
      fRow(fInput('o_comp', "Foydalanilmagan ta'til (yakshanbasiz kun)", 'type="number" min="0" step="0.5"'), basis('Masalan: xodimning 10.12.2026 dagi arizasi')) +
      '<div class="field-hint" id="o_leavehint"></div><div class="field-hint">Ish beruvchi tashabbusi bilan bo\'shatishda ogohlantirish muddati va kafolatlar bor (163 va 165-moddalar). Yuristga ko\'rsatib oling.</div>',
    bonus: () => eff('Qaysi oy oyligiga (sana)') + fRow(fSelect('o_kind', 'Turi', [['bonus', 'Mukofot'], ['aid', 'Moddiy yordam']], 'bonus'), amount) +
      fSelect('o_net', 'Summa', [['0', 'Soliq ushlanmagan'], ['1', "Qo'lga tegadigan"]], t && t.is_net ? '1' : '0') + reason('Nima uchun', 'oylik rejani bajargani') + basis('bildirgi'),
    fine: () => eff('Qaysi oydan ushlanadi (sana)') + fRow(amount, fDate('o_fault', 'Buzilish sanasi *')) + reason('Nima buzilgan') + basis('xodimning yozma tushuntirish xati') +
      `<div class="field-hint">Jarima o'rtacha oylikning 30 foizidan oshmaydi${avg ? ` (hozir ${sumText(avg * 25.3 * 0.3)})` : ''}. Ichki tartib qoidalarida yozilgan hollarda 50 foizgacha. Avval xodimdan yozma tushuntirish olinadi (312 va 313-moddalar).</div>`,
    deduction: () => eff('Qaysi oydan ushlanadi (sana)') + fRow(fSelect('o_ground', 'Asosi *', grounds(DEDUCTION_GROUNDS), 'consent'), amount) + reason('Sababi') + basis('xodimning yozma roziligi'),
    leave: () => (leaveBalance(employeeId) === null ? '' : `<div class="field-hint">Bugungi ta'til qoldig'i: <b>${leaveBalance(employeeId)} kalendar kun</b></div>`) + range + fRow(fInput('o_year', 'Qaysi ish yili uchun', 'placeholder="2025-2026"'), basis('xodimning arizasi')) +
      '<div class="field-hint">Eng kam muddat yiliga 21 kalendar kun, bayram kunlari kirmaydi (217 va 221-moddalar). Ta\'til haqi avtomat hisoblanadi, yakshanbaga haq to\'lanmaydi.</div>',
    unpaid_leave: () => range + reason('Sababi', 'oilaviy sharoit') + basis('xodimning yozma arizasi') + '<div class="field-hint">12 oy ichida jami 3 oydan oshmaydi (241-modda).</div>',
    trip: () => range + fRow(fInput('o_place', 'Qayerga *', 'placeholder="Samarqand shahri"'), reason('Maqsadi')) + basis('xizmat topshirig\'i') +
      '<div class="field-hint">Safar kunlari ishlangan kun bo\'lib hisoblanadi. Yo\'l, mehmonxona va sutkalik xarajatlar Operatsiyalarga alohida yoziladi.</div>'
  }[type]();
  openModal(`${ORDER_TYPES[type]}: ${escHtml(e.full_name)}`, body,
    `<button class="btn btn-secondary" onclick="closeModal()">Bekor</button>
     <button class="btn btn-primary" onclick="submitOrder('${employeeId}', '${type}', this)">Buyruq tuzish</button>`, true);
  if (type === 'change') syncTerms();
  if (type === 'dismiss') { document.getElementById('o_eff').onchange = () => syncDismiss(employeeId); syncDismiss(employeeId); }
}

async function submitOrder(employeeId, type, btn) {
  setBtnLoading(btn, true);
  try {
    const e = hrEmployee(employeeId), eff = fVal('o_eff'), date = fVal('o_date'), to = fVal('o_to');
    if (!eff || !date) throw new Error('Sanalarni kiriting');
    const now = lastTerm(employeeId, eff);
    if (!now) throw new Error('Xodim bu sanada ishlamagan');
    let d = { now_position: now.position, reason: fVal('o_reason'), basis: fVal('o_basis') };
    if (type !== 'dismiss' && document.getElementById('o_reason') && !d.reason) throw new Error('Sababini yozing');
    if (document.getElementById('o_amount')) { d.amount = parseAmountInput('o_amount'); if (!d.amount) throw new Error('Summani kiriting'); }
    if (document.getElementById('o_ground')) d.ground = fVal('o_ground');
    if (document.getElementById('o_to') && (!to || to < eff)) throw new Error("Oxirgi kuni boshlanishidan oldin bo'lmasin");
    if (type === 'change') {
      if (!fVal('o_agree')) throw new Error("Qo'shimcha kelishuv sanasini kiriting");
      d = { ...d, ...(await readTerms()), agreement_date: fVal('o_agree'), old: { position: now.position, department_id: now.department_id, rate: now.rate } };
    }
    if (type === 'dismiss') { d.comp_days = num(fVal('o_comp')); if (d.ground.startsWith('161') && !d.reason) throw new Error('Ish beruvchi tashabbusi bo\'lsa, holatni aniq yozing'); }
    if (type === 'bonus') { d.kind = fVal('o_kind'); d.is_net = fVal('o_net') === '1'; }
    if (type === 'fine') {
      d.fault_date = fVal('o_fault');
      if (!d.fault_date) throw new Error('Buzilish sanasini kiriting');
      const avg = averageDaily(employeeId, monthOf(eff), now);
      if (avg && d.amount > avg * 25.3 * 0.5) throw new Error(`Jarima qonundagi chegaradan katta (eng ko'pi ${sumText(avg * 25.3 * 0.5)})`);
    }
    if (type === 'leave') { d.work_year = fVal('o_year'); d.days = countDays(eff, to, x => !isHoliday(x)); }
    if (type === 'trip') { d.place = fVal('o_place'); if (!d.place) throw new Error('Qayerga borishini yozing'); }
    await saveOrder(type, e, date, eff, to, d);
  } catch (err) { toast(err.message, 'warning', 5000); } finally { setBtnLoading(btn, false); }
}
