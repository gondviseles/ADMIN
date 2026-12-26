/* Admin bővítés (admin.js tölti be): 
   1) Hírlevél: időzített küldés, automata (pl. feliratkozási üdvözlő) üzenetek szerkeszthető sablonnal, mentett sablonok.
   2) QR-játékok: játékok létrehozása/szerkesztése/inaktiválása/törlése, nyomtatható QR-kódok, közzététel, eredmény-kód érvényesítő (kamerás olvasó).
   Minden QR-kód helyben (qr-gen.min.js / qr-scan.min.js) készül és olvasódik – külső szolgáltatás nincs.
   Az ütemezett küldést és az automata üzeneteket a Google Apps Script (3-DOKUMENTACIO/hirlevel-idozito.gs) hajtja végre. */
import { doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, collection, query, orderBy, limit, Timestamp, runTransaction } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';

let X = null;
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const rid = (n = 8) => { const a = new Uint8Array(n); crypto.getRandomValues(a); const c = 'abcdefghijklmnopqrstuvwxyz0123456789'; return [...a].map((x, i) => i === 0 ? c[x % 26] : c[x % 36]).join(''); };
const fmt = d => d ? new Date(d).toLocaleString('hu-HU') : '–';
const sha = async t => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)))].map(x => x.toString(16).padStart(2, '0')).join('');
const norm = s => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
const absBase = () => new URL(X.siteBase(), location.href).href;
const db = () => X.db();

export function init(ctx) {
  X = ctx;
  X.TABS.splice(X.TABS.findIndex(t => t[0] === 'dokumentumtar'), 0, ['qrjatekok', 'QR-játékok']);
  const origH = X.V.hirlevel;
  X.V.hirlevel = async () => { await origH(); try { await renderNlExtras(); } catch (e) { console.error(e); } };
  X.V.qrjatekok = renderQr;
  document.addEventListener('click', onClick);
  document.addEventListener('input', onInput);
  document.addEventListener('change', onChange);
}

/* =====================================================================
   1) HÍRLEVÉL: időzítés, automata üzenetek, sablontár
   ===================================================================== */
let AUTO = null, TPLS = [], SCHED = [], NLMETA = null;
const pad2 = n => String(n).padStart(2, '0');
const localInput = d => d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + 'T' + pad2(d.getHours()) + ':' + pad2(d.getMinutes());
const defAuto = () => ({ enabled: false, delayMin: 0, camp: X.normHirlevel({}).camp });

async function loadNlData() {
  try { const s = await getDoc(doc(db(), 'nl_auto', 'welcome')); AUTO = s.exists() ? s.data() : null; } catch (e) { AUTO = null; }
  if (!AUTO) AUTO = defAuto();
  AUTO.camp = X.normHirlevel({ camp: AUTO.camp }).camp;
  if (!AUTO.camp.subject && !AUTO.camp.head) { Object.assign(AUTO.camp, { subject: 'Köszönjük a feliratkozást!', pre: 'Sikeresen feliratkozott a Gondviselés Gyógyszertár hírlevelére.', head: 'Köszönjük, hogy feliratkozott!', intro: 'Sikeresen feliratkozott a Gondviselés Gyógyszertár hírlevelére a(z) {{email}} címmel. Ezentúl elsőként értesül akcióinkról, egészségügyi tippjeinkről és híreinkről.\n\nA feliratkozás időpontja: {{datum}}. A hozzájárulását bármikor, indoklás nélkül visszavonhatja a levél alján található leiratkozási hivatkozással.', sign: 'Üdvözlettel:\nA Gondviselés Gyógyszertár csapata' }); }
  try { const q = await getDocs(query(collection(db(), 'nl_tpl'), orderBy('updatedAt', 'desc'), limit(50))); TPLS = q.docs.map(d => ({ id: d.id, ...d.data() })); } catch (e) { TPLS = []; }
  try { const q = await getDocs(query(collection(db(), 'nl_schedule'), orderBy('sendAt', 'desc'), limit(30))); SCHED = q.docs.map(d => ({ id: d.id, ...d.data() })); } catch (e) { SCHED = []; }
  try { const s = await getDoc(doc(db(), 'nl_meta', 'status')); NLMETA = s.exists() ? s.data() : null; } catch (e) { NLMETA = null; }
}
const tsDate = t => t && t.toDate ? t.toDate() : (t ? new Date(t) : null);
const STAT = { pending: 'Várakozik', sending: 'Küldés folyamatban', sent: 'Elküldve', error: 'Hiba', canceled: 'Lemondva' };

function autoEditorHtml(c) {
  const T = X.NL_TPL;
  return `<label>Sablon (kinézet)</label><select id="xa-tpl">${Object.entries(T).map(([k, v]) => `<option value="${k}" ${k === c.tpl ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select>
  <label>Tárgy</label><input id="xa-subject" value="${esc(c.subject)}"><label>Előnézeti szöveg</label><input id="xa-pre" value="${esc(c.pre)}">
  <label>Főcím</label><input id="xa-head" value="${esc(c.head)}"><label>Szöveg (a <code>{{email}}</code> és a <code>{{datum}}</code> helyére a címzett e-mail-címe és a feliratkozás ideje kerül)</label><textarea id="xa-intro" style="min-height:120px">${esc(c.intro)}</textarea>
  <label>Gomb felirata és címe (nem kötelező)</label><div class="row"><input id="xa-ctal" value="${esc(c.cta.l)}" placeholder="Megnézem az akciókat"><input id="xa-ctau" value="${esc(c.cta.u)}" placeholder="https://"></div>
  <label>Aláírás</label><textarea id="xa-sign" style="min-height:60px">${esc(c.sign)}</textarea>`;
}
function readAuto() {
  if (!$('#xa-subject') || !AUTO) return;
  const c = AUTO.camp; c.tpl = $('#xa-tpl').value; c.subject = $('#xa-subject').value.trim(); c.pre = $('#xa-pre').value.trim(); c.head = $('#xa-head').value.trim(); c.intro = $('#xa-intro').value.trim(); c.sign = $('#xa-sign').value.trim(); c.cta = { l: $('#xa-ctal').value.trim(), u: $('#xa-ctau').value.trim() };
  AUTO.enabled = $('#xa-en').checked; AUTO.delayMin = Math.max(0, Math.min(1440, parseInt($('#xa-delay').value, 10) || 0));
}
function autoPreview() { readAuto(); const f = $('#xa-prev'); if (f && AUTO) f.srcdoc = X.nlHtml(AUTO.camp, X.nlCtx()).replace(/\{\{email\}\}/g, 'pelda@email.hu').replace(/\{\{datum\}\}/g, new Date().toLocaleString('hu-HU')); }

async function renderNlExtras() {
  await loadNlData();
  const h = X.S.hirlevel, now = new Date(Date.now() + 3600e3); now.setMinutes(0, 0, 0);
  const lastRun = NLMETA && NLMETA.lastRun ? tsDate(NLMETA.lastRun) : null;
  const pop = h.popup || {}, d = pop.delay || 30;
  const html = `
  <div class="card" id="x-sched"><h3 style="margin-top:0">Időzített küldés</h3>
    <p class="muted">A fent szerkesztett hírlevelet (a <b>jelenlegi tartalommal és sablonnal</b>) a megadott időpontban az ütemező (Google Apps Script) küldi ki az <b>akkor érvényes feliratkozói listára</b> – a közben leiratkozók nem kapják meg. Az ütemező 5 percenként fut, ezért a küldés az időponthoz képest néhány percet késhet. <b>Először egyszer be kell állítani</b> (útmutató: <code>HIRLEVEL_IDOZITO_BEALLITAS.md</code>).</p>
    <p class="muted">Az ütemező utolsó futása: <b>${lastRun ? esc(fmt(lastRun)) : 'még nem futott / nincs beállítva'}</b>${NLMETA && NLMETA.msg ? ' – ' + esc(NLMETA.msg) : ''}</p>
    <div class="row"><label style="margin:0">Küldés ideje</label><input type="datetime-local" id="xs-when" value="${localInput(now)}" style="width:auto"><button class="primary" data-xact="sched-add">Ütemezés</button><button data-xact="sched-test">Próbalevél küldése a saját címemre</button></div>
    <div id="xs-list">${schedHtml()}</div></div>
  <div class="card" id="x-auto"><h3 style="margin-top:0">Automata üzenetek</h3>
    <p class="muted">Feliratkozáskor automatikusan elküldött üdvözlő (visszaigazoló) levél. A sablon szabadon szerkeszthető, elmenthető. Bekapcsolt állapotban az adatkezelési tájékoztatóba automatikusan bekerül az erre vonatkozó tájékoztatás (a <b>Közzététel</b> után). A levél az ütemező futásakor (legfeljebb néhány perc késéssel) megy ki.</p>
    <label class="inl"><input type="checkbox" id="xa-en" ${AUTO.enabled ? 'checked' : ''}> <b>Üdvözlő levél feliratkozáskor – bekapcsolva</b></label>
    <label>Késleltetés a feliratkozás után (percben, 0–1440; 0 = az ütemező következő futásakor)</label><input type="number" id="xa-delay" min="0" max="1440" value="${AUTO.delayMin || 0}" style="max-width:140px">
    <div id="xa-ed">${autoEditorHtml(AUTO.camp)}</div>
    <div class="row"><button class="primary" data-xact="auto-save">Automata üzenet mentése</button><button data-xact="auto-test">Próbalevél a saját címemre</button></div>
    <h4>Előnézet</h4><iframe id="xa-prev" title="Automata üzenet előnézete" style="width:100%;height:520px;border:1px solid #d6e2d9;border-radius:12px;background:#fff" sandbox></iframe></div>
  <div class="card" id="x-tpl"><h3 style="margin-top:0">Mentett sablonok</h3>
    <p class="muted">A hírlevél-szerkesztő vagy az automata üzenet tartalmát névvel elmentheted, később betöltheted és módosíthatod.</p>
    <div class="row"><input id="xt-name" placeholder="Sablon neve (pl. Karácsonyi akció)" style="flex:1;min-width:200px"><button data-xact="tpl-save-camp">Hírlevél mentése sablonként</button><button data-xact="tpl-save-auto">Automata üzenet mentése sablonként</button></div>
    <div id="xt-list">${tplHtml()}</div></div>`;
  $('#main').insertAdjacentHTML('beforeend', html);
  autoPreview();
}
function schedHtml() {
  if (!SCHED.length) return '<p class="muted">Nincs ütemezett vagy korábbi küldés.</p>';
  return SCHED.map(s => `<div class="item"><div class="t"><b>${esc(s.subject || '(tárgy nélkül)')}</b><small>${esc(fmt(tsDate(s.sendAt)))} · <b>${esc(STAT[s.status] || s.status)}</b>${s.sent != null ? ' · ' + s.sent + ' címzett' : ''}${s.err ? ' · ' + esc(String(s.err).slice(0, 160)) : ''}</small></div>${s.status === 'pending' ? `<button data-xact="sched-cancel" data-id="${esc(s.id)}">Lemondás</button>` : ''}<button class="danger" data-xact="sched-del" data-id="${esc(s.id)}">Törlés</button></div>`).join('');
}
function tplHtml() {
  if (!TPLS.length) return '<p class="muted">Még nincs mentett sablon.</p>';
  return TPLS.map(t => `<div class="item"><div class="t"><b>${esc(t.name)}</b><small>${esc(fmt(tsDate(t.updatedAt)))} · ${esc(t.kind === 'auto' ? 'automata üzenet' : 'hírlevél')} · ${esc((t.camp && t.camp.subject) || '')}</small></div><button data-xact="tpl-load-camp" data-id="${esc(t.id)}">Betöltés a hírlevélbe</button><button data-xact="tpl-load-auto" data-id="${esc(t.id)}">Betöltés az automata üzenetbe</button><button class="danger" data-xact="tpl-del" data-id="${esc(t.id)}">Törlés</button></div>`).join('');
}
async function saveAuto() {
  readAuto(); const c = AUTO.camp, ctx = X.nlCtx();
  if (!c.subject || !(c.head || c.intro)) throw new Error('Az automata üzenethez adj meg tárgyat és szöveget.');
  const out = { enabled: AUTO.enabled, delayMin: AUTO.delayMin, camp: c, subject: c.subject, html: X.nlHtml(c, ctx), text: X.nlText(c, ctx), from: ctx.from, updatedAt: Timestamp.now() };
  await setDoc(doc(db(), 'nl_auto', 'welcome'), out);
  X.S.hirlevel.welcome = !!AUTO.enabled; await X.saveDoc('hirlevel', X.S.hirlevel);
}
async function testSend(kind) {
  const u = X.user(); if (!u || !u.email) throw new Error('A saját e-mail-cím nem ismert.');
  let subject, html, text; const ctx = X.nlCtx();
  if (kind === 'auto') { readAuto(); const c = AUTO.camp; subject = '[PRÓBA] ' + c.subject; html = X.nlHtml(c, ctx); text = X.nlText(c, ctx); }
  else { X.readNl(); const c = X.S.hirlevel.camp; subject = '[PRÓBA] ' + (c.subject || c.head || 'Hírlevél'); html = X.nlHtml(c, ctx); text = X.nlText(c, ctx); }
  const rep = s => s.replace(/\{\{email\}\}/g, u.email).replace(/\{\{datum\}\}/g, new Date().toLocaleString('hu-HU'));
  await setDoc(doc(db(), 'nl_outbox', rid(12)), { to: u.email, subject: rep(subject), html: rep(html), text: rep(text), status: 'pending', createdAt: Timestamp.now() });
  fetch(X.S.hirlevel.scriptUrl || 'https://script.google.com/macros/s/AKfycbxkVsoIdtrNLWPknJVz60Gh2zi5VW3mdsw6yQlKIbHemRMlMBd_IU02QawR3Sy-ehdjig/exec', { method: 'POST', mode: 'no-cors' }).catch(() => {});   // azonnali küldés, nem várunk az időzítőre
  X.toast('A próbalevél elküldése elindult a(z) ' + u.email + ' címre.');
}

/* =====================================================================
   2) QR-JÁTÉKOK
   ===================================================================== */
const DEFAULT_RULES = 'A játék lényege: a gyógyszertárban és a weboldalon elrejtett QR-kódok mögött kérdések, feladatok várnak.\n\nHogyan játssz?\n• Olvasd be a játék indító QR-kódját, vagy add meg a 6 jegyű kódját – így lépsz be a játékba.\n• Olvass be egy feladat-QR-kódot a beépített olvasóval vagy a telefon kamerájával: megjelenik a kérdés.\n• Válaszolj a kérdésre: begépelheted a választ, vagy kiválaszthatod a helyes gombot.\n• Helytelen válasz esetén újra próbálkozhatsz (szöveges válasznál legfeljebb 5-ször, a választógombos feladatnál legfeljebb annyiszor, ahány válaszlehetőség van). A feladatot ki is hagyhatod.\n\nPontozás:\n• Minden helyesen megoldott feladat pontot ér.\n• Minél többször próbálkoztál egy feladatnál, annál több hibapontot kapsz – a hibapontból minél kevesebb, annál jobb.\n• A végén a pontokból levonjuk a hibapontokat: ez az összesített pontszámod.\n\nA játék végén kapott QR-kódot mutasd meg a gyógyszertárban: a munkatárs beolvassa, és egyszer érvényesíti. Ugyanazon a készüléken a játékot csak a munkatárs jóváhagyásával lehet újra játszani.';
let QR = null, EG = null, QRVIEW = 'list', imgURLs = {};

const newTask = () => ({ id: rid(6), title: '', text: '', type: 'text', points: 10, zoom: false, imgs: [], kw: '', ch: [{ t: '', ok: true }, { t: '', ok: false }] });
const newGame = list => { let code; do { code = String(Math.floor(Math.random() * 900000) + 100000); } while (list.some(g => g.code === code)); return { id: rid(8), salt: rid(10), code, title: '', desc: '', active: true, card: true, allowDirect: false, seq: false, minScore: 0, rules: DEFAULT_RULES, tasks: [newTask()], end: { okTitle: 'Gratulálunk!', okText: 'Elérted a szükséges pontszámot – szép munka! Mutasd meg az alábbi QR-kódot a gyógyszertárban.', noTitle: 'Köszönjük, hogy játszottál!', noText: 'Most nem érted el a szükséges pontszámot, de egy következő alkalommal biztosan sikerül!', img: null, imgSize: 60 } }; };
function normGame(g) {
  const D = newGame([]), o = g && typeof g === 'object' ? g : {};
  const tasks = (Array.isArray(o.tasks) ? o.tasks : []).map(t => ({ ...newTask(), ...t, imgs: Array.isArray(t.imgs) ? t.imgs.filter(i => i && i.id) : [], ch: Array.isArray(t.ch) && t.ch.length ? t.ch.map(c => ({ t: String(c.t || ''), ok: !!c.ok })) : newTask().ch }));
  return { ...D, ...o, id: /^[a-z][a-z0-9]{5,19}$/.test(o.id || '') ? o.id : D.id, salt: o.salt || D.salt, code: /^\d{6}$/.test(o.code || '') ? o.code : D.code, tasks: tasks.length ? tasks : [newTask()], end: { ...D.end, ...(o.end || {}) } };
}
async function loadQr() {
  if (QR) return QR;
  let d = null; try { const s = await getDoc(doc(db(), 'site', 'qrjatekok')); if (s.exists()) d = JSON.parse(s.data().json); } catch (e) { console.error(e); }
  QR = { list: ((d && d.list) || []).map(normGame), pub: (d && d.pub) || null };
  return QR;
}
async function saveQr() { await setDoc(doc(db(), 'site', 'qrjatekok'), { json: JSON.stringify(QR), updatedAt: Timestamp.now() }); }
const qrHash = () => sha(JSON.stringify(QR.list));

async function imgSrc(im) {
  if (!im) return '';
  if (im.pend) { if (imgURLs[im.id]) return imgURLs[im.id]; const d = await X.idb.get('qr:' + im.id); if (d) { imgURLs[im.id] = d; return d; } return ''; }
  return im.path ? absBase() + im.path : '';
}
function fileToJpeg(file, max = 1400) {
  return new Promise((ok, no) => { const im = new Image(), u = URL.createObjectURL(file); im.onload = () => { const r = Math.min(1, max / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(im.naturalWidth * r)); c.height = Math.max(1, Math.round(im.naturalHeight * r)); const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(im, 0, 0, c.width, c.height); URL.revokeObjectURL(u); ok(c.toDataURL('image/jpeg', 0.84)); }; im.onerror = () => { URL.revokeObjectURL(u); no(new Error('A kép nem olvasható.')); }; im.src = u; });
}

async function renderQr() {
  await loadQr();
  if (QRVIEW === 'edit' && EG) return renderEdit();
  QRVIEW = 'list';
  const h = await qrHash(), dirty = !QR.pub || QR.pub.hash !== h;
  const rows = QR.list.map((g, i) => `<div class="item"><div class="t"><b>${esc(g.title || '(névtelen játék)')}</b><small>Játékkód: <b>${esc(g.code)}</b> · ${g.tasks.length} feladat · ${g.active ? '<span style="color:#2e7d32;font-weight:700">Aktív</span>' : '<span style="color:#b26a00;font-weight:700">Inaktív (nem elérhető)</span>'} · kártya a játékok között: ${g.card ? 'látszik' : 'rejtett'}</small></div>
    <button data-xact="qr-edit" data-i="${i}">Szerkesztés</button><button data-xact="qr-print" data-i="${i}">QR-kódok nyomtatása</button><button data-xact="qr-toggle" data-i="${i}">${g.active ? 'Inaktiválás' : 'Aktiválás'}</button><button class="danger" data-xact="qr-del" data-i="${i}">Törlés</button></div>`).join('') || '<p class="muted">Még nincs játék. Hozz létre egyet!</p>';
  $('#main').innerHTML = `<h2>QR-játékok</h2>
  <div class="card"><p class="muted">Időszakos, QR-kódos kincskereső-/kvízjátékok. Minden játéknak saját indító QR-kódja és 6 jegyű kódja van; minden feladathoz külön nyomtatható QR-kód készül. A játékosok a <code>/qrjatek</code> oldalon játszanak. A változások a <b>Közzététel</b> gombbal (ezen a fülön) kerülnek az oldalra – ez független a többi tartalom közzétételétől.</p>
  <div class="row"><button class="primary" data-xact="qr-new">+ Új játék</button><button data-xact="qr-pub" class="${dirty ? 'primary' : ''}">QR-játékok közzététele${dirty ? ' (nem közzétett változás)' : ' (minden közzétéve)'}</button></div><p id="xq-msg" class="muted"></p>${rows}</div>
  <div class="card" id="xq-scan"><h3 style="margin-top:0">Eredmény-kód érvényesítése (beolvasás)</h3>
    <p class="muted">A játékos gratuláló képernyőjén lévő QR-kódot olvasd be. A beolvasás <b>azonnal érvényteleníti</b> a kódot; a képernyőn látod, hogy a kód érvényes volt-e vagy már korábban érvényesítették, és az elért pontokat. Kamera csak a beolvasás idejére kapcsol be, a kép nem kerül ki a készülékről.</p>
    <div class="row"><button class="primary" data-xact="scan-start">📷 Beolvasás kamerával</button><input id="xq-token" placeholder="vagy illeszd be a kód azonosítóját / hivatkozását" style="flex:1;min-width:220px"><button data-xact="scan-manual">Ellenőrzés</button></div>
    <div id="xq-res"></div></div>
  <div class="card"><h3 style="margin-top:0">Legutóbbi eredmény-kódok</h3><div class="row"><button data-xact="claims-load">Lista betöltése</button></div><div id="xq-claims"></div></div>`;
}

/* ---------- szerkesztő ---------- */
async function renderEdit() {
  const g = EG;
  const taskHtml = async (t, ti) => {
    const thumbs = (await Promise.all(t.imgs.map(async (im, ii) => `<div class="xq-th"><img src="${esc(await imgSrc(im))}" alt=""><div class="row" style="margin:4px 0 0"><button data-xact="img-left" data-t="${ti}" data-i="${ii}" title="Balra">◀</button><button data-xact="img-right" data-t="${ti}" data-i="${ii}" title="Jobbra">▶</button><button class="danger" data-xact="img-del" data-t="${ti}" data-i="${ii}">×</button></div></div>`))).join('');
    const chs = t.ch.map((c, ci) => `<div class="row" style="margin:4px 0"><input id="t${ti}-c${ci}" value="${esc(c.t)}" placeholder="Gomb felirata" style="flex:1;min-width:160px"><label class="inl" style="margin:0"><input type="checkbox" id="t${ti}-ok${ci}" ${c.ok ? 'checked' : ''}> helyes</label><button class="danger" data-xact="ch-del" data-t="${ti}" data-i="${ci}">×</button></div>`).join('');
    return `<div class="card" style="background:#f7f9fb"><div class="row" style="margin:0 0 6px"><b style="flex:1">${ti + 1}. feladat</b><button data-xact="task-up" data-t="${ti}">▲</button><button data-xact="task-down" data-t="${ti}">▼</button><button class="danger" data-xact="task-del" data-t="${ti}">Törlés</button></div>
    <label>Cím (a játékosnak is látszik)</label><input id="t${ti}-title" value="${esc(t.title)}"><label>Kérdés / feladat szövege</label><textarea id="t${ti}-text" style="min-height:90px">${esc(t.text)}</textarea>
    <label>Képek (nem kötelező; lapozhatók)</label><div class="xq-ths">${thumbs}</div><div class="row"><input type="file" accept="image/*" multiple id="t${ti}-file" style="max-width:320px"><label class="inl" style="margin:0"><input type="checkbox" id="t${ti}-zoom" ${t.zoom ? 'checked' : ''}> a képek nagyíthatók</label></div>
    <div class="g2"><div><label>Pontérték</label><input type="number" id="t${ti}-pts" min="1" max="1000" value="${t.points}"></div><div><label>Válasz módja</label><select id="t${ti}-type"><option value="text" ${t.type === 'text' ? 'selected' : ''}>Egyéni válasz (kulcsszavak, legfeljebb 5 próbálkozás)</option><option value="choice" ${t.type === 'choice' ? 'selected' : ''}>Feleletválasztós (gombok)</option></select></div></div>
    ${t.type === 'text' ? `<label>Elfogadott helyes válaszok (kulcsszavak, vesszővel elválasztva; kis-nagybetű és ékezet nem számít)</label><textarea id="t${ti}-kw" style="min-height:60px">${esc(t.kw)}</textarea><p class="muted">A válasz akkor helyes, ha a játékos szövege tartalmazza (önálló szóként/kifejezésként) valamelyik kulcsszót.</p>`
      : `<label>Válaszgombok (tetszőleges számú; legalább egy legyen „helyes”) – a próbálkozások száma a gombok számával egyezik meg</label>${chs}<div class="row"><button data-xact="ch-add" data-t="${ti}">+ Válaszgomb</button></div>`}
    <div class="row"><button data-xact="task-qr" data-t="${ti}">Ennek a feladatnak a QR-kódja</button></div></div>`;
  };
  const tasks = (await Promise.all(g.tasks.map(taskHtml))).join('');
  const endImg = g.end.img ? `<div class="xq-th"><img src="${esc(await imgSrc(g.end.img))}" alt=""><div class="row" style="margin:4px 0 0"><button class="danger" data-xact="endimg-del">Kép törlése</button></div></div>` : '';
  $('#main').innerHTML = `<h2>${esc(g.title || 'Új QR-játék')}</h2>
  <div class="row" style="margin:0 0 10px"><button data-xact="qr-back">← Vissza a listához (mentés nélkül)</button><button class="primary" data-xact="qr-save">Mentés (vázlat)</button></div>
  <div class="card"><h3 style="margin-top:0">Alapadatok</h3>
    <label>A játék neve</label><input id="g-title" value="${esc(g.title)}" maxlength="80"><label>Rövid leírás (a kártyán és a belépő képernyőn látszik)</label><textarea id="g-desc" style="min-height:60px" maxlength="300">${esc(g.desc)}</textarea>
    <div class="g2"><div><label>6 jegyű játékkód (a játékba belépéshez)</label><div class="row" style="margin:0"><input id="g-code" value="${esc(g.code)}" maxlength="6" inputmode="numeric" style="max-width:140px"><button data-xact="code-new">Új kód</button></div></div><div><label>Minimális összesített pontszám a gratulációhoz</label><input type="number" id="g-min" min="0" value="${g.minScore}"></div></div>
    <label class="inl"><input type="checkbox" id="g-active" ${g.active ? 'checked' : ''}> A játék aktív (inaktiválva a játékosoknak nem elérhető, de bármikor újra bekapcsolható)</label>
    <label class="inl"><input type="checkbox" id="g-card" ${g.card ? 'checked' : ''}> Kártya az „Ismeretterjesztő játékok” között (ha ki van kapcsolva, a játék csak a saját QR-kódjával érhető el; ha be van, a 6 jegyű kód beírásával vagy QR-olvasással is megnyitható)</label>
    <label class="inl"><input type="checkbox" id="g-direct" ${g.allowDirect ? 'checked' : ''}> Feladat-QR beolvasásakor a játék indító kód nélkül is megnyíljon, és egyből a feladat jelenjen meg</label>
    <label class="inl"><input type="checkbox" id="g-seq" ${g.seq ? 'checked' : ''}> Elég az indító QR-kód vagy bármelyik feladat QR-kódja: utána a többi feladaton egyesével végig lehet menni, nem kell mindegyikhez külön QR-kódot beolvasni</label></div>
  <div class="card"><h3 style="margin-top:0">Játékszabályok (a játék közben lebegő „Szabály” gombra megnyíló ablak)</h3><textarea id="g-rules" style="min-height:240px">${esc(g.rules)}</textarea><div class="row"><button data-xact="rules-reset">Alapértelmezett sablon visszaállítása</button></div></div>
  <h3>Feladatok</h3>${tasks}<div class="row"><button class="primary" data-xact="task-add">+ Új feladat</button></div>
  <div class="card"><h3 style="margin-top:0">Gratuláló panel (a játék végén)</h3><p class="muted">Két változat: ha a játékos eléri a minimális pontszámot, illetve ha nem. Alattuk az oldal kiírja a pontokat, a hibapontokat és az összesített pontszámot, majd az érvényesíthető QR-kódot.</p>
    <label>Kép a szöveg fölött (nem kötelező)</label>${endImg}<div class="row"><input type="file" accept="image/*" id="e-file" style="max-width:320px"></div><label>Kép mérete a panel szélességének százalékában (10–100)</label><input type="number" id="e-size" min="10" max="100" value="${g.end.imgSize}" style="max-width:120px">
    <div class="g2"><div><b>Ha elérte a határt</b><label>Cím</label><input id="e-okt" value="${esc(g.end.okTitle)}"><label>Szöveg</label><textarea id="e-okx" style="min-height:100px">${esc(g.end.okText)}</textarea></div>
    <div><b>Ha nem érte el</b><label>Cím</label><input id="e-not" value="${esc(g.end.noTitle)}"><label>Szöveg</label><textarea id="e-nox" style="min-height:100px">${esc(g.end.noText)}</textarea></div></div></div>
  <div class="row"><button data-xact="qr-back">← Vissza a listához (mentés nélkül)</button><button class="primary" data-xact="qr-save">Mentés (vázlat)</button></div>`;
}
function readEdit() {
  if (!EG || !$('#g-title')) return;
  const g = EG; g.title = $('#g-title').value.trim(); g.desc = $('#g-desc').value.trim(); g.code = $('#g-code').value.replace(/\D/g, '').slice(0, 6); g.minScore = parseInt($('#g-min').value, 10) || 0;
  g.active = $('#g-active').checked; g.card = $('#g-card').checked; g.allowDirect = $('#g-direct').checked; g.seq = $('#g-seq').checked; g.rules = $('#g-rules').value;
  g.tasks.forEach((t, ti) => {
    t.title = $(`#t${ti}-title`).value.trim(); t.text = $(`#t${ti}-text`).value; t.zoom = $(`#t${ti}-zoom`).checked; t.points = Math.max(1, parseInt($(`#t${ti}-pts`).value, 10) || 1); t.type = $(`#t${ti}-type`).value;
    if (t.type === 'text') { const k = $(`#t${ti}-kw`); if (k) t.kw = k.value; } else t.ch.forEach((c, ci) => { const a = $(`#t${ti}-c${ci}`), b = $(`#t${ti}-ok${ci}`); if (a) { c.t = a.value; c.ok = b.checked; } });
  });
  g.end.okTitle = $('#e-okt').value; g.end.okText = $('#e-okx').value; g.end.noTitle = $('#e-not').value; g.end.noText = $('#e-nox').value; g.end.imgSize = Math.max(10, Math.min(100, parseInt($('#e-size').value, 10) || 60));
}
function validateGame(g) {
  const er = [];
  if (!g.title) er.push('Add meg a játék nevét.');
  if (!/^\d{6}$/.test(g.code)) er.push('A játékkód pontosan 6 számjegy legyen.');
  if (QR.list.some(x => x.id !== g.id && x.code === g.code)) er.push('Ezt a játékkódot már egy másik játék használja.');
  g.tasks.forEach((t, i) => {
    if (!t.text.trim() && !t.title.trim()) er.push((i + 1) + '. feladat: add meg a kérdést.');
    if (t.type === 'text' && !norm(t.kw)) er.push((i + 1) + '. feladat: adj meg legalább egy elfogadott kulcsszót.');
    if (t.type === 'choice') { if (t.ch.filter(c => c.t.trim()).length < 2) er.push((i + 1) + '. feladat: legalább két válaszgomb kell.'); if (!t.ch.some(c => c.ok && c.t.trim())) er.push((i + 1) + '. feladat: legalább egy gomb legyen „helyes”.'); }
  });
  return er;
}

/* ---------- nyomtatás ---------- */
function qrSvg(text, cell = 6) { const q = window.qrcode(0, 'M'); q.addData(text, 'Byte'); q.make(); return q.createSvgTag({ cellSize: cell, margin: 2 * cell, scalable: true }); }
function printSheet(title, items) {
  $('#x-printwrap') && $('#x-printwrap').remove();
  const w = document.createElement('div'); w.id = 'x-printwrap';
  w.innerHTML = `<div class="xp-bar no-print"><b>${esc(title)}</b><span class="muted">Tipp: nyomtatásnál „Háttérgrafika” kikapcsolva is jó.</span><button class="primary" data-xact="print-go">Nyomtatás</button><button data-xact="print-close">Bezárás</button></div><div class="xp-grid">${items.map(i => `<div class="xp-card"><div class="xp-t">${esc(i.t)}</div><div class="xp-q">${qrSvg(i.url)}</div>${i.s ? `<div class="xp-s">${esc(i.s)}</div>` : ''}</div>`).join('')}</div>`;
  document.body.appendChild(w);
}
function gameSheet(g, onlyTask) {
  const base = absBase() + 'qrjatek', items = [];   // tiszta cím (a régi, .html végű nyomtatott kódok továbbra is működnek)
  if (onlyTask == null) items.push({ t: 'INDÍTÓ KÓD – ' + (g.title || 'QR-játék'), url: base + '?s=' + g.code, s: 'Játékkód: ' + g.code + ' · olvasd be a belépéshez' });
  g.tasks.forEach((t, i) => { if (onlyTask != null && onlyTask !== i) return; items.push({ t: (i + 1) + '. feladat', url: base + '?g=' + g.id + '&t=' + t.id, s: t.title || '' }); });
  printSheet((g.title || 'QR-játék') + ' – nyomtatható QR-kódok', items);
}

/* ---------- közzététel ---------- */
async function blobFromDataUrl(d) { return d.split(',')[1]; }
async function publishQr() {
  const say = t => { const m = $('#xq-msg'); if (m) m.textContent = t; };
  const bad = QR.list.flatMap(g => validateGame(g).map(e => (g.title || 'Játék') + ': ' + e));
  if (bad.length) return X.toast(bad[0], true);
  if (!await X.confirmBox('Közzéteszed a QR-játékokat? A játékosok kb. 1–2 perc múlva látják az új állapotot.', 'Igen, közzététel')) return;
  try {
    say('Kapcsolódás a GitHubhoz…');
    const br = X.settings().branch || 'main', gh = X.gh;
    const ref = await gh('/git/ref/heads/' + encodeURIComponent(br)), head = ref.object.sha, commit = await gh('/git/commits/' + head), tree = await gh('/git/trees/' + commit.tree.sha + '?recursive=1');
    if (tree.truncated) throw new Error('A tárház fája túl nagy a közzétételhez.');
    const have = {}; tree.tree.forEach(t => { if (t.type === 'blob') have[t.path] = t.sha; });
    const entries = [], keep = new Set(['qr/index.js']);
    const imgPath = id => 'qr/img/' + id + '.jpg';
    const upImg = async im => { if (!im) return ''; const p = imgPath(im.id); keep.add(p); if (im.pend) { say('Kép feltöltése…'); const d = await X.idb.get('qr:' + im.id); if (!d) throw new Error('Egy kép elveszett – töltsd fel újra.'); const b = await gh('/git/blobs', { method: 'POST', body: { content: await blobFromDataUrl(d), encoding: 'base64' } }); entries.push({ path: p, mode: '100644', type: 'blob', sha: b.sha }); } else if (!have[p]) throw new Error('A(z) ' + p + ' kép nem található a tárházban.'); return p; };
    const idx = [], pending = [];
    for (const g of QR.list) {
      const tasks = [];
      for (const t of g.tasks) {
        const o = { id: t.id, title: t.title, text: t.text, type: t.type, points: t.points, zoom: !!t.zoom, imgs: [] };
        for (const im of t.imgs) { o.imgs.push(await upImg(im)); if (im.pend) pending.push(im); }
        if (t.type === 'choice') { const cs = t.ch.filter(c => c.t.trim()); o.ch = []; for (let i = 0; i < cs.length; i++) o.ch.push({ t: cs[i].t.trim(), h: await sha(g.salt + '|' + t.id + '|' + i + '|' + (cs[i].ok ? 1 : 0)) }); }
        else { const kws = String(t.kw).split(/[,;\n]+/).map(norm).filter(Boolean); o.kw = await Promise.all(kws.map(k => sha(g.salt + '|' + k))); o.kwm = Math.max(1, ...kws.map(k => k.split(' ').length)); }
        tasks.push(o);
      }
      const end = { okTitle: g.end.okTitle, okText: g.end.okText, noTitle: g.end.noTitle, noText: g.end.noText, imgSize: g.end.imgSize, img: g.end.img ? await upImg(g.end.img) : '' };
      if (g.end.img && g.end.img.pend) pending.push(g.end.img);
      const pubG = { v: 1, title: g.title, desc: g.desc, rules: g.rules, minScore: g.minScore, allowDirect: !!g.allowDirect, seq: !!g.seq, salt: g.salt, tasks, end };
      keep.add('qr/' + g.id + '.json'); entries.push({ path: 'qr/' + g.id + '.json', mode: '100644', type: 'blob', content: JSON.stringify(pubG) + '\n' });
      idx.push({ id: g.id, ch: await sha('gyqr|' + g.code), title: g.title, desc: g.desc, card: !!g.card, active: !!g.active });
    }
    const f = { projectId: X.cfg.projectId, apiKey: X.cfg.apiKey };
    const index = 'window.GY_QR = ' + JSON.stringify({ rev: String(Date.now()), fb: f, games: idx }).replace(/</g, '\\u003c') + ';\n';
    entries.push({ path: 'qr/index.js', mode: '100644', type: 'blob', content: index });
    Object.keys(have).forEach(p => { if (p.startsWith('qr/') && !keep.has(p)) entries.push({ path: p, mode: '100644', type: 'blob', sha: null }); });
    say('Mentés a tárhelyre…');
    const nt = await gh('/git/trees', { method: 'POST', body: { base_tree: commit.tree.sha, tree: entries } });
    const nc = await gh('/git/commits', { method: 'POST', body: { message: 'QR-játékok közzététele (admin felület)', tree: nt.sha, parents: [head] } });
    await gh('/git/refs/heads/' + encodeURIComponent(br), { method: 'PATCH', body: { sha: nc.sha } });
    for (const im of pending) { await X.idb.del('qr:' + im.id); im.pend = false; im.path = imgPath(im.id); delete imgURLs[im.id]; }
    QR.list.forEach(g => { g.tasks.forEach(t => t.imgs.forEach(im => { im.path = imgPath(im.id); })); if (g.end.img) g.end.img.path = imgPath(g.end.img.id); });
    QR.pub = { hash: await qrHash(), at: Date.now() }; await saveQr();
    X.toast('Közzétéve. Az élő oldalon kb. 1–2 perc múlva jelenik meg.'); renderQr();
  } catch (e) { say(''); X.fail(e); }
}

/* ---------- érvényesítő ---------- */
let scanStream = null, scanRaf = 0;
function stopScan() { cancelAnimationFrame(scanRaf); if (scanStream) { scanStream.getTracks().forEach(t => t.stop()); scanStream = null; } }
function loadScanLib() { return new Promise((ok, no) => { if (window.jsQR) return ok(); const s = document.createElement('script'); s.src = 'qr-scan.min.js?v=1'; s.onload = ok; s.onerror = no; document.head.appendChild(s); }); }
async function startScan() {
  stopScan(); const box = $('#xq-res'); box.innerHTML = '<div class="xq-video"><video playsinline muted></video><div class="xq-frame"></div></div><p class="muted" id="xq-smsg">Tartsd a QR-kódot a keretbe…</p><button data-xact="scan-stop">Leállítás</button>';
  const v = $('video', box), msg = $('#xq-smsg');
  try {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw new Error('A kamera ezen az eszközön / böngészőben nem érhető el – illeszd be a kód azonosítóját kézzel.');
    scanStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false }); v.srcObject = scanStream; await v.play();
    let bd = null; try { if (window.BarcodeDetector) bd = new window.BarcodeDetector({ formats: ['qr_code'] }); } catch (e) {}
    if (!bd) await loadScanLib();
    const c = document.createElement('canvas'), cx = c.getContext('2d', { willReadFrequently: true });
    const tick = async () => {
      if (!scanStream) return;
      if (v.readyState >= 2 && v.videoWidth) {
        let txt = '';
        try { if (bd) { const r = await bd.detect(v); txt = r && r[0] ? r[0].rawValue : ''; } else { const sc = Math.min(1, 640 / v.videoWidth); c.width = Math.round(v.videoWidth * sc); c.height = Math.round(v.videoHeight * sc); cx.drawImage(v, 0, 0, c.width, c.height); const d = cx.getImageData(0, 0, c.width, c.height), r = window.jsQR(d.data, d.width, d.height); txt = r ? r.data : ''; } } catch (e) {}
        if (txt) { stopScan(); return validate(txt); }
      }
      scanRaf = requestAnimationFrame(tick);
    };
    tick();
  } catch (e) { msg.textContent = e.message || 'A kamera nem indítható.'; }
}
function tokenOf(txt) { txt = String(txt || '').trim(); const m = /[?&]v=([a-f0-9]{32})/i.exec(txt) || /^([a-f0-9]{32})$/i.exec(txt); return m ? m[1].toLowerCase() : ''; }
async function validate(txt) {
  const box = $('#xq-res'), tok = tokenOf(txt);
  if (!tok) { box.innerHTML = '<div class="xq-r bad"><b>Nem eredmény-kód.</b><br>Ez a QR-kód nem egy játék-eredmény kódja.</div>'; return; }
  box.innerHTML = '<p class="muted">Ellenőrzés…</p>';
  try {
    const ref = doc(db(), 'qr_claims', tok);
    const r = await runTransaction(db(), async tx => { const s = await tx.get(ref); if (!s.exists()) return { st: 'none' }; const d = s.data(); if (d.used) return { st: 'used', d }; tx.update(ref, { used: true, usedAt: Timestamp.now() }); return { st: 'valid', d }; });
    if (r.st === 'none') { box.innerHTML = '<div class="xq-r bad"><b>ISMERETLEN KÓD</b><br>Ilyen eredmény-kód nem található (hamis vagy hibás kód).</div>'; return; }
    const d = r.d, sc = `<div class="xq-sc"><div><b>${d.p}</b><small>Pont</small></div><div><b>−${d.f}</b><small>Hibapont</small></div><div class="tot"><b>${d.n}</b><small>Összesített</small></div></div><p>Játék: <b>${esc(d.gt || d.g)}</b> · megoldott feladat: <b>${d.tc != null ? d.tc : '–'}</b> · a határt <b>${d.ok ? 'elérte ✓' : 'nem érte el ✗'}</b> · játék vége: ${esc(fmt(tsDate(d.ts)))}</p>`;
    box.innerHTML = r.st === 'valid' ? `<div class="xq-r ok"><b>ÉRVÉNYES KÓD ✓</b> – most érvényesítve, a kód innentől érvénytelen.</div>${sc}` : `<div class="xq-r bad"><b>MÁR ÉRVÉNYESÍTETT KÓD ✗</b> – ezt a kódot korábban (${esc(fmt(tsDate(d.usedAt)))}) már beolvasták.</div>${sc}`;
    box.insertAdjacentHTML('beforeend', `<div class="row"><button data-xact="replay-ok" data-id="${tok}">Újrajátszás engedélyezése erről a készülékről</button><button class="primary" data-xact="scan-start">Következő beolvasása</button></div><p class="muted">Alapértelmezetten az a készülék, amelyről a játékos részt vett, ebben a játékban nem játszhat újra. Az engedély egyszeri, és csak ehhez a kódhoz tartozó készülékre érvényes.</p>`);
  } catch (e) { box.innerHTML = '<div class="xq-r bad"><b>Hiba</b><br>' + esc(e.code === 'permission-denied' ? 'Nincs jogosultság – frissítsd a Firestore-szabályokat (Beállítások → Szabályok).' : (e.message || e)) + '</div>'; }
}
async function loadClaims() {
  const q = await getDocs(query(collection(db(), 'qr_claims'), orderBy('ts', 'desc'), limit(25)));
  $('#xq-claims').innerHTML = q.docs.length ? q.docs.map(s => { const d = s.data(); return `<div class="item"><div class="t"><b>${esc(d.gt || d.g)}</b> – ${d.n} pont (${d.p} − ${d.f}) ${d.ok ? '✓' : '✗'}<small>${esc(fmt(tsDate(d.ts)))} · ${d.used ? 'érvényesítve: ' + esc(fmt(tsDate(d.usedAt))) : 'még nem érvényesítették'}</small></div></div>`; }).join('') : '<p class="muted">Még nincs eredmény-kód.</p>';
}

/* ---------- események ---------- */
function onInput(e) { if (e.target.closest && e.target.closest('#xa-ed,#xa-en,#xa-delay')) { clearTimeout(onInput.t); onInput.t = setTimeout(autoPreview, 350); } }
async function onChange(e) {
  const t = e.target;
  try {
    if (EG && t.id && /^t\d+-type$/.test(t.id)) { readEdit(); return renderEdit(); }
    if (EG && t.id && /^t\d+-file$/.test(t.id) && t.files.length) { readEdit(); const ti = parseInt(t.id.slice(1), 10); for (const f of t.files) { const id = rid(8); await X.idb.set('qr:' + id, await fileToJpeg(f)); EG.tasks[ti].imgs.push({ id, pend: true }); } return renderEdit(); }
    if (EG && t.id === 'e-file' && t.files.length) { readEdit(); const id = rid(8); await X.idb.set('qr:' + id, await fileToJpeg(t.files[0])); EG.end.img = { id, pend: true }; return renderEdit(); }
    if (t.id === 'xa-en' || t.id === 'xa-delay' || t.id === 'xa-tpl') autoPreview();
  } catch (err) { X.fail(err); }
}
async function onClick(e) {
  const b = e.target.closest('[data-xact]'); if (!b) return;
  const a = b.dataset.xact, i = +b.dataset.i, ti = +b.dataset.t, id = b.dataset.id;
  try {
    /* hírlevél */
    if (a === 'sched-add') {
      X.readNl(); const c = X.S.hirlevel.camp, when = new Date($('#xs-when').value);
      if (!(when > new Date())) return X.toast('Az időpont legyen a jövőben.', true);
      if (!c.subject && !c.head) return X.toast('A hírlevélnek legyen tárgya vagy főcíme.', true);
      const ctx = X.nlCtx(); await setDoc(doc(db(), 'nl_schedule', rid(12)), { subject: c.subject || c.head, html: X.nlHtml(c, ctx), text: X.nlText(c, ctx), from: ctx.from, tpl: c.tpl, sendAt: Timestamp.fromDate(when), status: 'pending', createdAt: Timestamp.now() });
      X.toast('Ütemezve: ' + when.toLocaleString('hu-HU')); return X.go('hirlevel');
    }
    if (a === 'sched-cancel') { await updateDoc(doc(db(), 'nl_schedule', id), { status: 'canceled' }); X.toast('Lemondva.'); return X.go('hirlevel'); }
    if (a === 'sched-del') { if (await X.confirmBox('Törlöd ezt a bejegyzést?')) { await deleteDoc(doc(db(), 'nl_schedule', id)); return X.go('hirlevel'); } return; }
    if (a === 'sched-test') return testSend('camp');
    if (a === 'auto-save') { await saveAuto(); X.toast('Az automata üzenet mentve' + (AUTO.enabled ? ' és bekapcsolva. A tájékoztatás a következő Közzétételkor kerül az oldalra.' : '.')); return X.go('hirlevel'); }
    if (a === 'auto-test') return testSend('auto');
    if (a === 'tpl-save-camp' || a === 'tpl-save-auto') {
      const name = $('#xt-name').value.trim(); if (!name) return X.toast('Adj nevet a sablonnak.', true);
      let camp, kind; if (a === 'tpl-save-camp') { X.readNl(); camp = X.S.hirlevel.camp; kind = 'camp'; } else { readAuto(); camp = AUTO.camp; kind = 'auto'; }
      const ex = TPLS.find(t => t.name === name && t.kind === kind); if (ex && !await X.confirmBox('Már van ilyen nevű sablon. Felülírod?', 'Igen, felülírás')) return;
      await setDoc(doc(db(), 'nl_tpl', ex ? ex.id : rid(10)), { name, kind, camp: JSON.parse(JSON.stringify(camp)), updatedAt: Timestamp.now() }); X.toast('Sablon mentve.'); return X.go('hirlevel');
    }
    if (a === 'tpl-load-camp') { const t = TPLS.find(x => x.id === id); if (!t) return; X.readNl(); X.S.hirlevel.camp = X.normHirlevel({ camp: t.camp }).camp; await X.saveDoc('hirlevel', X.S.hirlevel); X.toast('Betöltve a hírlevél-szerkesztőbe (vázlat).'); return X.go('hirlevel'); }
    if (a === 'tpl-load-auto') { const t = TPLS.find(x => x.id === id); if (!t) return; readAuto(); AUTO.camp = X.normHirlevel({ camp: t.camp }).camp; $('#xa-ed').innerHTML = autoEditorHtml(AUTO.camp); autoPreview(); return X.toast('Betöltve az automata üzenetbe – ne felejtsd el menteni.'); }
    if (a === 'tpl-del') { if (await X.confirmBox('Törlöd a sablont?')) { await deleteDoc(doc(db(), 'nl_tpl', id)); return X.go('hirlevel'); } return; }
    if (a === 'nlp-test') { X.readNl(); return window.open(absBase() + '?nlpopup=now', '_blank', 'noopener'); }

    /* QR-játékok: lista */
    if (a === 'qr-new') { await loadQr(); EG = newGame(QR.list); EG._new = true; QRVIEW = 'edit'; return renderEdit(); }
    if (a === 'qr-edit') { EG = JSON.parse(JSON.stringify(QR.list[i])); QRVIEW = 'edit'; return renderEdit(); }
    if (a === 'qr-back') { EG = null; QRVIEW = 'list'; return renderQr(); }
    if (a === 'qr-toggle') { QR.list[i].active = !QR.list[i].active; await saveQr(); return renderQr(); }
    if (a === 'qr-del') { const g = QR.list[i]; if (await X.confirmBox('Biztosan törlöd a(z) „' + (g.title || 'névtelen') + '” játékot? A törlés a közzétételkor lép életbe, és nem vonható vissza. (Ha csak szüneteltetni szeretnéd, használd az Inaktiválást.)')) { for (const t of g.tasks) for (const im of t.imgs) await X.idb.del('qr:' + im.id); if (g.end.img) await X.idb.del('qr:' + g.end.img.id); QR.list.splice(i, 1); await saveQr(); X.toast('Törölve (vázlat) – a Közzététellel tűnik el az oldalról.'); return renderQr(); } return; }
    if (a === 'qr-print') { gameSheet(QR.list[i]); return; }
    if (a === 'qr-pub') return publishQr();
    /* QR-játékok: szerkesztő */
    if (a === 'qr-save') {
      readEdit(); const er = validateGame(EG); if (er.length) return X.toast(er[0], true);
      const g = JSON.parse(JSON.stringify(EG)); delete g._new; const ix = QR.list.findIndex(x => x.id === g.id); if (ix >= 0) QR.list[ix] = g; else QR.list.push(g);
      await saveQr(); X.toast('Mentve (vázlat). A játékosok a Közzététel után látják.'); EG = null; QRVIEW = 'list'; return renderQr();
    }
    if (EG) {
      if (a === 'code-new') { readEdit(); let c; do { c = String(Math.floor(Math.random() * 900000) + 100000); } while (QR.list.some(x => x.id !== EG.id && x.code === c)); EG.code = c; return renderEdit(); }
      if (a === 'rules-reset') { readEdit(); EG.rules = DEFAULT_RULES; return renderEdit(); }
      if (a === 'task-add') { readEdit(); EG.tasks.push(newTask()); return renderEdit(); }
      if (a === 'task-del') { readEdit(); if (EG.tasks.length < 2) return X.toast('Legalább egy feladat kell.', true); if (await X.confirmBox('Törlöd a(z) ' + (ti + 1) + '. feladatot?')) { EG.tasks.splice(ti, 1); } return renderEdit(); }
      if (a === 'task-up' || a === 'task-down') { readEdit(); const j = ti + (a === 'task-up' ? -1 : 1); if (j >= 0 && j < EG.tasks.length) [EG.tasks[ti], EG.tasks[j]] = [EG.tasks[j], EG.tasks[ti]]; return renderEdit(); }
      if (a === 'ch-add') { readEdit(); EG.tasks[ti].ch.push({ t: '', ok: false }); return renderEdit(); }
      if (a === 'ch-del') { readEdit(); if (EG.tasks[ti].ch.length > 2) EG.tasks[ti].ch.splice(i, 1); else X.toast('Legalább két gomb kell.', true); return renderEdit(); }
      if (a === 'img-del') { readEdit(); const [im] = EG.tasks[ti].imgs.splice(i, 1); if (im && im.pend) await X.idb.del('qr:' + im.id); return renderEdit(); }
      if (a === 'img-left' || a === 'img-right') { readEdit(); const arr = EG.tasks[ti].imgs, j = i + (a === 'img-left' ? -1 : 1); if (j >= 0 && j < arr.length) [arr[i], arr[j]] = [arr[j], arr[i]]; return renderEdit(); }
      if (a === 'endimg-del') { readEdit(); if (EG.end.img && EG.end.img.pend) await X.idb.del('qr:' + EG.end.img.id); EG.end.img = null; return renderEdit(); }
      if (a === 'task-qr') { readEdit(); return gameSheet(EG, ti); }
    }
    /* nyomtatás, érvényesítő */
    if (a === 'print-go') return window.print();
    if (a === 'print-close') { const w = $('#x-printwrap'); if (w) w.remove(); return; }
    if (a === 'scan-start') return startScan();
    if (a === 'scan-stop') { stopScan(); $('#xq-res').innerHTML = ''; return; }
    if (a === 'scan-manual') return validate($('#xq-token').value);
    if (a === 'claims-load') return loadClaims();
    if (a === 'replay-ok') { await setDoc(doc(db(), 'qr_replay', id), { ok: true, ts: Timestamp.now() }); return X.toast('Az újrajátszás engedélyezve ehhez a kódhoz tartozó készülékre.'); }
  } catch (err) { X.fail(err); }
}
