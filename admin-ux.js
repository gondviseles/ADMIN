/* admin-ux.js – az admin felület rendszerezése: csoportos oldalsáv helyi ikonokkal, fejléc-gombok (Szinkronizálás, Közzététel),
   felhasználói jogosultságok (lapokra bontva: szerkesztés / közzététel) és élő előnézet a nem közzétett vázlatról.
   Itt NINCS jelszó, token vagy e-mail-cím a kódban: a jogosultságok a Firestore „site/hozzaferesek” dokumentumában vannak (csak admin éri el). */
import { doc, getDoc, setDoc, Timestamp } from 'https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js';
import { ico } from './ikonok.js';

const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const lc = s => String(s || '').trim().toLowerCase();
const LS = {
  get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } },
  del: k => { try { localStorage.removeItem(k); } catch (e) {} }
};

/* ---------- a lapok csoportjai, ikonjai, rövid nevei ---------- */
const GROUPS = [
  { id: 'start', l: 'Kezdőlap', i: 'dash', tabs: ['attekintes'] },
  { id: 'tartalom', l: 'Tartalom', i: 'news', tabs: ['kapcsolat', 'rendkivuli', 'hirek', 'szovegek', 'velemenyek'] },
  { id: 'cikkek', l: 'Receptek és cikkek', i: 'chef', tabs: ['receptek', 'blog'] },
  { id: 'oldalak', l: 'Oldalak és játékok', i: 'cards', tabs: ['szinezok', 'kartyak', 'qrjatekok', 'dokumentumtar', 'menu'] },
  { id: 'latogato', l: 'Látogatók elérése', i: 'mail', tabs: ['app', 'hirdetesek', 'hirlevel', 'ai'] },
  { id: 'jogi', l: 'Jogi tájékoztatók', i: 'shield', tabs: ['impresszum', 'adatkezeles'] },
  { id: 'rendszer', l: 'Rendszer', i: 'gear', tabs: ['statisztika', 'pwa', 'beallitasok', 'felhasznalok'] }
];
const TI = { attekintes: 'dash', kapcsolat: 'phone', rendkivuli: 'clock', impresszum: 'file', adatkezeles: 'shield', receptek: 'chef', blog: 'pen', hirek: 'news', szovegek: 'type', velemenyek: 'star', szinezok: 'palette', kartyak: 'cards', menu: 'menu', ai: 'chat', hirlevel: 'mail', dokumentumtar: 'folder', qrjatekok: 'qr', hirdetesek: 'image', statisztika: 'chart', pwa: 'mobile', beallitasok: 'gear', felhasznalok: 'users' };
const SHORT = { attekintes: 'Áttekintés', kapcsolat: 'Kapcsolat, nyitvatartás', rendkivuli: 'Rendkívüli nyitvatartás', impresszum: 'Impresszum', adatkezeles: 'Adatkezelés és süti', receptek: 'Receptek', blog: 'Blog', hirek: 'Hírek', szovegek: 'Főoldal szövegei', velemenyek: 'Vélemények', szinezok: 'Színezők', kartyak: 'Kártyák és játékok', menu: 'Menü, főoldal', ai: 'AI asszisztens', hirlevel: 'Hírlevél', dokumentumtar: 'Dokumentumtár', qrjatekok: 'QR-játékok', hirdetesek: 'Hirdetések', statisztika: 'Statisztika', pwa: 'Alkalmazás-ikon', beallitasok: 'Beállítások', felhasznalok: 'Felhasználók, jogosultságok' };

/* ---------- előnézet: melyik lap módosítását melyik oldalakon lehet megnézni ---------- */
const PREV = {
  attekintes: [['Főoldal', 'index.html']],
  kapcsolat: [['Főoldal – nyitvatartás', 'index.html#nyitvatartas'], ['Főoldal – kapcsolat', 'index.html#kapcsolat']],
  rendkivuli: [['Főoldal', 'index.html']], hirek: [['Főoldal – Híreink', 'index.html']], szovegek: [['Főoldal', 'index.html']],
  velemenyek: [['Főoldal', 'index.html']], menu: [['Főoldal', 'index.html'], ['Web gyógyszerész', 'web-gyogyszeresz.html']],
  receptek: [['Receptek', 'receptek.html'], ['Web gyógyszerész', 'web-gyogyszeresz.html']], blog: [['Blog – történelem', 'blog-tortenelem.html']],
  impresszum: [['Impresszum', 'impresszum.html']], adatkezeles: [['Adatkezelés és süti', 'adatkezeles.html']],
  szinezok: [['Színezők', 'szinezok.html']], kartyak: [['Web gyógyszerész', 'web-gyogyszeresz.html'], ['Főoldal', 'index.html'], ['Gyógyszer-labirintus', 'gyogyszer-labirintus.html']],
  dokumentumtar: [['Dokumentumtár', 'dokumentumtar.html']], qrjatekok: [['QR-játék', 'qrjatek.html']],
  hirdetesek: [['Főoldal', 'index.html']], hirlevel: [['Főoldal', 'index.html']], ai: [['Főoldal', 'index.html']]
};

/* ---------- melyik lap melyik Firestore-vázlatot írja (a Firestore-szabály ez alapján enged írni) ---------- */
const TD = { kapcsolat: ['contact'], rendkivuli: ['rendkivuli'], impresszum: ['impresszum'], adatkezeles: ['adatkezeles', 'meta'], receptek: ['receptek'], blog: ['blog'], hirek: ['hirek'], szovegek: ['szovegek'], velemenyek: ['velemenyek'], szinezok: ['szinezok'], kartyak: ['kartyak'], menu: ['menu'], ai: ['ai'], hirlevel: ['hirlevel'], dokumentumtar: ['dokumentumtar'], qrjatekok: ['qrjatekok'], hirdetesek: ['hirdetesek'], statisztika: ['meta', 'statisztika'], pwa: ['pwa'], beallitasok: ['settings'] };
const PUBBOOK = ['meta', 'hirdetesek', 'blog', 'hirek', 'szinezok', 'dokumentumtar', 'kartyak', 'pwa'];   // a közzététel utáni állapotmentés ezeket írja
const OWNER_ONLY = new Set(['felhasznalok']);
const PERM_DOC = 'hozzaferesek';
const RO_ALLOW = /^(back|h-view|hist|pub-hist|edit-.+|load-stats|rules-check|nl-load|k-edit)$/;

let X, P = null, DRAFT = {}, OPEN = {}, curTab = 'attekintes', lastDF = { tabs: {}, list: [] }, prevTimer = 0;
let me = { owner: true, email: '', edit: new Set(), pub: new Set(), err: false };

const nm = k => SHORT[k] || ((X.TABS.find(t => t[0] === k) || [])[1]) || k;
const canEdit = k => me.owner || k === 'attekintes' || (!OWNER_ONLY.has(k) && me.edit.has(k));
const canPub = k => me.owner || me.pub.has(k);
const anyPub = () => me.owner || me.pub.size > 0;
const groupOf = k => (GROUPS.find(g => g.tabs.includes(k)) || { l: 'Egyéb' }).l;

/* ---------- jogosultságok betöltése / mentése ---------- */
async function loadPerm() {
  const u = X.user();
  me = { owner: true, email: lc(u && u.email), edit: new Set(), pub: new Set(), err: false }; P = null;
  try { const s = await getDoc(doc(X.db(), 'site', PERM_DOC)); if (s.exists()) P = s.data(); }
  catch (e) { console.error(e); me.owner = false; me.err = true; return; }   // hiba esetén biztonságosan csak megtekintés
  if (!P) return;                                   // még nincs beállítva jogosultság: minden jelenlegi admin tulajdonos
  const owners = (P.owners || []).map(lc), mine = (P.users || {})[me.email];
  if (!owners.includes(me.email) && mine) { me.owner = false; me.edit = new Set(mine.edit || []); me.pub = new Set(mine.pub || []); }
}
function draftFromP() {
  DRAFT = {};
  Object.entries((P && P.users) || {}).forEach(([e, u]) => { DRAFT[e] = { name: u.name || '', edit: [...(u.edit || [])], pub: [...(u.pub || [])] }; });
}
async function savePerm() {
  const users = {};
  for (const [e, u] of Object.entries(DRAFT)) {
    const docs = new Set();
    (u.edit || []).forEach(k => (TD[k] || []).forEach(d => docs.add(d)));
    (u.pub || []).forEach(k => (TD[k] || []).forEach(d => docs.add(d)));
    if ((u.pub || []).length) PUBBOOK.forEach(d => docs.add(d));
    users[e] = { name: String(u.name || '').slice(0, 60), edit: [...(u.edit || [])], pub: [...(u.pub || [])], docs: [...docs] };
  }
  const owners = [...new Set([...((P && P.owners) || []).map(lc), me.email].filter(Boolean))];
  const cur = (await getDoc(doc(X.db(), 'site', PERM_DOC))).data();
  for (const e in users) users[e].appr = cur?.users?.[e]?.appr || [];   // alkalmazás-alfülek jogai (huseg-pos.js)
  await setDoc(doc(X.db(), 'site', PERM_DOC), { v: 1, owners, users, updatedAt: Timestamp.now(), by: me.email });
  P = { v: 1, owners, users };
}

/* ---------- oldalsáv: csoportok + ikonok ---------- */
function nav(tab, DF) {
  curTab = tab; lastDF = DF || lastDF;
  const have = new Set(X.TABS.map(t => t[0])), used = new Set();
  const narrow = matchMedia('(max-width:760px)').matches;
  const vis = k => have.has(k) && !(OWNER_ONLY.has(k) && !me.owner);
  const groups = GROUPS.map(g => ({ ...g, tabs: g.tabs.filter(vis) }));
  const rest = X.TABS.map(t => t[0]).filter(k => !GROUPS.some(g => g.tabs.includes(k)));
  if (rest.length) groups.push({ id: 'egyeb', l: 'Egyéb', i: 'folder', tabs: rest });
  $('#tabs').innerHTML = groups.filter(g => g.tabs.length).map(g => {
    const n = g.tabs.reduce((a, k) => a + (lastDF.tabs[k] || 0), 0), single = g.tabs.length === 1 && g.id === 'start';
    const open = single || (g.tabs.includes(tab) ? true : (OPEN[g.id] != null ? OPEN[g.id] : !narrow));
    const items = g.tabs.map(k => { used.add(k); const c = lastDF.tabs[k];
      return `<button data-tab="${k}" class="${k === tab ? 'on' : ''}" title="${esc(nm(k))}">${ico(TI[k] || 'file', 18)}<span class="nl">${esc(nm(k))}</span>${c ? `<span class="chg">${c}</span>` : ''}${canEdit(k) ? '' : `<span class="nlock" title="Csak megtekintés">${ico('lock', 13)}</span>`}</button>`; }).join('');
    if (single) return `<div class="ng open single">${items}</div>`;
    return `<div class="ng${open ? ' open' : ''}"><button class="ngh" data-ng="${g.id}" aria-expanded="${open}">${ico(g.i, 16)}<span class="nl">${esc(g.l)}</span>${n && !open ? `<span class="chg">${n}</span>` : ''}${ico('chev', 14)}</button><div class="ngb">${items}</div></div>`;
  }).join('');
  hdr();
}
function hdr() {
  const n = lastDF.list.length, pb = $('#btn-pub'), sb = $('#btn-sync'); if (!pb || !sb) return;
  const ok = anyPub();
  pb.disabled = !ok || pb.dataset.busy === '1';
  pb.title = ok ? (n ? 'Közzététel: ' + n + ' nem közzétett változás' : 'Közzététel (nincs nem közzétett változás)') : 'Nincs közzétételi jogosultságod';
  $('#ux-pubn').textContent = n ? String(n) : ''; $('#ux-pubn').hidden = !n;
  sb.title = me.owner ? 'Vázlatok felülírása a közzétett oldal tartalmával' : 'A legfrissebb vázlatok és a közzétett állapot betöltése';
  const role = $('#ux-role');
  if (role) role.textContent = me.err ? 'A jogosultságok nem tölthetők be – csak megtekintés' : me.owner ? 'Tulajdonos: minden lap szerkeszthető és közzétehető' : 'Szerkesztő · szerkeszthető lap: ' + me.edit.size + ' · közzétehető lap: ' + me.pub.size;
  const bp = $('#btn-perm'); if (bp) bp.hidden = !me.owner;
}

/* ---------- lap tetején: útvonal + előnézet + csak megtekintés jelzés ---------- */
function page(t) {
  const m = $('#main'); if (!m || t !== curTab) return;
  const pv = PREV[t], ro = !canEdit(t);
  m.insertAdjacentHTML('afterbegin', `<div class="ux-tb" id="ux-tb">${ico(TI[t] || 'file', 20)}<span class="ux-crumb">${esc(groupOf(t))} <span class="muted">›</span> <b>${esc(nm(t))}</b></span><span class="grow"></span>${ro ? `<span class="ux-rob">${ico('lock', 14)} Csak megtekintés – ehhez a laphoz nincs szerkesztési jogosultságod</span>` : ''}${pv ? `<button class="ux-btn" data-ux="prev">${ico('eye', 17)} Előnézet</button>` : ''}</div>`);
  applyRO();
}
function applyRO() {
  const m = $('#main'); if (!m) return; const ro = !canEdit(curTab);
  m.classList.toggle('ux-ro', ro); if (!ro) return;
  m.querySelectorAll('input,textarea,select').forEach(e => { if (!e.disabled) e.disabled = true; });
  m.querySelectorAll('[contenteditable]').forEach(e => e.setAttribute('contenteditable', 'false'));
  m.querySelectorAll('button').forEach(b => { if (b.dataset.tab || b.dataset.ux || b.disabled) return; if (!RO_ALLOW.test(b.dataset.act || '')) b.disabled = true; });
}

/* ---------- közzététel kapuja (az admin.js publish() hívja meg) ---------- */
function gate() {
  if (me.owner) return true;
  if (!anyPub()) { X.toast('Nincs közzétételi jogosultságod. Kérd meg a tulajdonost.', true); return false; }
  const bad = [...new Set(X.getDF().list.map(c => c.tab))].filter(t => !canPub(t));
  if (bad.length) { X.toast('A közzététel megállt: ezekhez a lapokhoz nincs közzétételi jogosultságod: ' + bad.map(nm).join(', ') + '. Kérd meg a tulajdonost, vagy vond vissza a módosítást.', true); return false; }
  return true;
}

/* ---------- előnézet ----------
   Két mód: (1) azonos eredet (az admin és a weboldal ugyanazon a címen van): a vázlat a böngésző localStorage-án át jut el az oldalhoz;
   (2) eltérő eredet (pl. az oldal saját domainen van): postMessage – az oldal („gy-pv-hello”) kéri, az admin („gy-pv-content”) küldi a vázlatot,
   célzott eredettel; a weboldal a saját sessionStorage-ába menti és újratölt. A fogadó oldalon a gy-content.js PREVIEW_ORIGINS listája dönti el,
   melyik admin-címről fogad vázlatot. */
const PVWIN = new Set(); let pvHello = false;
const siteOrigin = () => { try { return new URL(X.siteBase(), location.href).origin; } catch (e) { return null; } };
const sameOrigin = () => siteOrigin() === location.origin;
const baseUrl = () => { try { return new URL(X.siteBase(), location.href).href; } catch (e) { return null; } };
function writePrev() {
  try { if (LS.set('gy_preview_content', JSON.stringify(X.buildPublic()))) { clearTimeout(prevTimer); prevTimer = setTimeout(() => LS.del('gy_preview_content'), 20 * 60 * 1000); return true; } }
  catch (e) { console.error(e); }
  X.toast('Az előnézet adatait nem sikerült előkészíteni (a böngésző tárhelye megtelt, vagy a tartalom hibás).', true); return false;
}
function sendContent(win) {
  const o = siteOrigin(); if (!win || !o) return false;
  try { win.postMessage({ type: 'gy-pv-content', content: X.buildPublic() }, o); return true; }
  catch (e) { console.error(e); X.toast('Az előnézet adatait nem sikerült elküldeni az oldalnak.', true); return false; }
}
window.addEventListener('message', ev => {   // az oldal kéri a vázlatot
  const d = ev.data; if (!d || d.type !== 'gy-pv-hello' || ev.origin !== siteOrigin() || !PVWIN.has(ev.source)) return;
  pvHello = true; sendContent(ev.source);
});
const prevUrl = p => { const b = baseUrl(), [f, h] = p.split('#'); return b + f + '?gy_preview=1' + (h ? '#' + h : ''); };
function openPrev(t) {
  const list = PREV[t]; if (!list) return;
  const msg = !sameOrigin();
  if (!baseUrl()) return X.toast('Az előnézethez add meg a Beállításokban a weboldal címét.', true);
  if (!msg && !writePrev()) return;
  let o = $('#ux-prev');
  if (!o) { o = document.createElement('div'); o.id = 'ux-prev'; o.setAttribute('role', 'dialog'); o.setAttribute('aria-modal', 'true'); o.setAttribute('aria-label', 'Előnézet'); document.body.appendChild(o); }
  o.innerHTML = `<div class="uxp-bar"><b class="uxp-t">${ico('eye', 18)} Előnézet</b><select id="uxp-page" aria-label="Oldal">${list.map(([n, p], i) => `<option value="${i}">${esc(n)}</option>`).join('')}</select>
    <span class="uxp-dev" role="group" aria-label="Eszköz mérete"><button data-dev="390" title="Telefon" class="on">${ico('mobile', 18)}</button><button data-dev="820" title="Tablet">${ico('tablet', 18)}</button><button data-dev="full" title="Asztali gép">${ico('monitor', 18)}</button></span>
    <button id="uxp-reload" title="Frissítés a legfrissebb vázlattal">${ico('sync', 17)}<span class="hl"> Frissítés</span></button><button id="uxp-open" title="Megnyitás új lapon">${ico('ext', 17)}</button><span class="grow"></span><span class="uxp-note">Nem közzétett vázlat – a látogatók ezt még nem látják</span><button id="uxp-x" title="Bezárás">${ico('close', 18)}</button></div>
    <div class="uxp-stage"><iframe id="uxp-f" name="gy-preview-frame" title="Az oldal előnézete" sandbox="allow-scripts allow-same-origin allow-forms allow-popups"></iframe></div>`;
  o.hidden = false; document.body.classList.add('ux-noscroll'); PVWIN.clear(); pvHello = false;
  const f = $('#uxp-f'), sel = $('#uxp-page'); PVWIN.add(f.contentWindow);
  const dev = w => { f.style.width = w === 'full' ? '100%' : w + 'px'; o.querySelectorAll('[data-dev]').forEach(b => b.classList.toggle('on', b.dataset.dev === w)); };
  const load = () => { f.src = prevUrl(list[+sel.value][1]); };
  f.addEventListener('load', () => { if (msg) sendContent(f.contentWindow); });   // minden betöltés után a legfrissebb vázlat (azonos tartalomnál az oldal nem tölt újra)
  sel.onchange = load; o.querySelectorAll('[data-dev]').forEach(b => b.onclick = () => dev(b.dataset.dev));
  $('#uxp-reload').onclick = () => { if (msg) sendContent(f.contentWindow); else if (writePrev()) load(); };
  $('#uxp-open').onclick = () => {
    if (msg) { const w = window.open(prevUrl(list[+sel.value][1]), '_blank'); if (w) PVWIN.add(w); }
    else if (writePrev()) window.open(prevUrl(list[+sel.value][1]), '_blank', 'noopener');
  };
  $('#uxp-x').onclick = closePrev; dev(matchMedia('(max-width:760px)').matches ? 'full' : '390'); load(); $('#uxp-x').focus();
  if (msg) setTimeout(() => { if (!pvHello && !$('#ux-prev').hidden) X.toast('Az oldal nem kért vázlatot. A weboldal gy-content.js fájljában a PREVIEW_ORIGINS listába ezt a címet kell beírni: ' + location.origin + ' – és az oldalnak a legújabb csomagból kell futnia. (Ha az oldal már mutatja a vázlatot, ez az üzenet figyelmen kívül hagyható.)', true); }, 7000);
}
function closePrev() { const o = $('#ux-prev'); if (!o) return; o.hidden = true; o.innerHTML = ''; PVWIN.clear(); document.body.classList.remove('ux-noscroll'); clearTimeout(prevTimer); prevTimer = setTimeout(() => LS.del('gy_preview_content'), 2 * 60 * 1000); }

/* ---------- felhasználók és jogosultságok (csak tulajdonosnak) ---------- */
function permView() {
  const m = $('#main');
  if (!me.owner) { m.innerHTML = '<h2>Felhasználók és jogosultságok</h2><div class="warn">Ezt az oldalt csak a tulajdonos látja.</div>'; return; }
  draftFromP();
  const owners = ((P && P.owners) || [me.email]).map(lc).filter(Boolean);
  m.innerHTML = `<h2>Felhasználók és jogosultságok</h2>
  <div class="card"><p>Itt állíthatod be, hogy a további adminok <b>melyik lapon szerkeszthetnek</b> (a baloldali menü lapjai), és <b>melyik lap módosításait tehetik közzé</b>. A tulajdonosok (akik a Firestore-szabályban szerepelnek) mindent megtehetnek.</p>
  <p class="muted">Tulajdonos${owners.length > 1 ? 'ok' : ''}: ${owners.map(e => `<span class="ux-chip">${ico('user', 13)} ${esc(e)}</span>`).join(' ') || '–'}</p>
  <div class="g2"><div><label for="ux-new-mail">Új szerkesztő Google-fiókjának e-mail-címe</label><input id="ux-new-mail" type="email" autocomplete="off" placeholder="nev@gmail.com"></div><div><label for="ux-new-name">Név (csak a te tájékoztatásodra)</label><input id="ux-new-name" maxlength="60" autocomplete="off"></div></div>
  <div class="row"><button class="primary" data-ux="u-add">${ico('plus', 16)} Szerkesztő felvétele</button></div></div>
  <div id="ux-users">${userCards()}</div>
  <div class="row"><button class="primary" data-ux="perm-save">${ico('check', 16)} Jogosultságok mentése</button></div>
  <div class="warn" style="margin-top:14px"><b>Két fontos tudnivaló.</b> (1) A beállítások akkor kötelezőek a Firebase-ben is, ha a Beállítások → Szabályok másolása oldalon lévő <i>új</i> szabályt beillesztetted a Firebase konzolba (Firestore → Szabályok → Közzététel); addig a szerkesztők még nem is tudnak belépni. (2) Közzétenni csak az tud, akinek az eszközén a GitHub-token megvan (Beállítások): a tokent csak annak add meg, aki közzétehet. Ha egy szerkesztő olyan lap módosítását is közzétenné, amelyhez nincs joga, a közzététel megáll.</div>`;
}
function userCards() {
  const keys = Object.keys(DRAFT); if (!keys.length) return '<p class="muted">Még nincs felvett szerkesztő.</p>';
  const rows = GROUPS.filter(g => g.id !== 'start').map(g => ({ g, tabs: g.tabs.filter(k => k !== 'felhasznalok' && X.TABS.some(t => t[0] === k)) })).filter(r => r.tabs.length);
  return keys.map(e => { const u = DRAFT[e], open = OPEN['u:' + e] ? ' open' : '';
    return `<details class="card ux-u"${open} data-e="${esc(e)}"><summary>${ico('user', 18)}<span class="ux-un"><b>${esc(u.name || e)}</b><small>${esc(e)}</small></span><span class="ux-cnt">szerkeszt: ${u.edit.length} · közzétesz: ${u.pub.length}</span></summary>
      <div class="row"><span class="muted">Gyors beállítás:</span><button data-ux="pre" data-p="all" data-e="${esc(e)}">Mindent</button><button data-ux="pre" data-p="edit" data-e="${esc(e)}">Szerkeszthet, közzé nem tehet</button><button data-ux="pre" data-p="pub" data-e="${esc(e)}">Csak közzétehet (jóváhagyó)</button><button data-ux="pre" data-p="none" data-e="${esc(e)}">Semmit</button></div>
      <div style="overflow:auto"><table class="ux-mx"><thead><tr><th>Lap</th><th>${ico('pen', 14)} Szerkeszthet</th><th>${ico('upload', 14)} Közzétehet</th></tr></thead><tbody>${rows.map(r => `<tr class="gh"><td colspan="3">${ico(r.g.i, 14)} ${esc(r.g.l)}</td></tr>` + r.tabs.map(k => `<tr><td>${ico(TI[k] || 'file', 16)} ${esc(nm(k))}</td><td><input type="checkbox" data-ux="chk" data-w="edit" data-e="${esc(e)}" data-k="${k}" aria-label="${esc(nm(k))} – szerkeszthet" ${u.edit.includes(k) ? 'checked' : ''}></td><td><input type="checkbox" data-ux="chk" data-w="pub" data-e="${esc(e)}" data-k="${k}" aria-label="${esc(nm(k))} – közzétehet" ${u.pub.includes(k) ? 'checked' : ''}></td></tr>`).join('')).join('')}</tbody></table></div>
      <div class="row"><button class="danger" data-ux="u-del" data-e="${esc(e)}">${ico('trash', 16)} Szerkesztő eltávolítása</button></div></details>`; }).join('');
}
const refreshUsers = () => { const b = $('#ux-users'); if (b) b.innerHTML = userCards(); };
const allTabKeys = () => GROUPS.flatMap(g => g.tabs).filter(k => k !== 'attekintes' && k !== 'felhasznalok' && X.TABS.some(t => t[0] === k));

/* ---------- események ---------- */
async function onClick(e) {
  const ng = e.target.closest('[data-ng]');
  if (ng) { const id = ng.dataset.ng, g = ng.closest('.ng'); OPEN[id] = !g.classList.contains('open'); g.classList.toggle('open', OPEN[id]); ng.setAttribute('aria-expanded', String(OPEN[id])); return; }
  const t = e.target.closest('[data-ux]'); if (!t) return;
  const a = t.dataset.ux, em = t.dataset.e;
  try {
    if (a === 'prev') return openPrev(curTab);
    if (a === 'u-add') {
      const mail = lc($('#ux-new-mail').value), name = $('#ux-new-name').value.trim();
      if (!/^[^@\s/]+@[^@\s/]+\.[^@\s/]+$/.test(mail)) return X.toast('Adj meg érvényes e-mail-címet.', true);
      if (((P && P.owners) || [me.email]).map(lc).includes(mail)) return X.toast('Ez a fiók tulajdonos, neki nem kell külön jogosultság.', true);
      if (DRAFT[mail]) return X.toast('Ez a fiók már fel van véve.', true);
      DRAFT[mail] = { name, edit: [], pub: [] }; OPEN['u:' + mail] = true; $('#ux-new-mail').value = ''; $('#ux-new-name').value = ''; refreshUsers();
      return X.toast('Felvéve. Jelöld be a lapokat, majd kattints a „Jogosultságok mentése” gombra.');
    }
    if (a === 'u-del') { if (await X.confirmBox('Eltávolítod ezt a szerkesztőt: ' + (DRAFT[em].name || em) + '? A mentés után nem tud majd belépni.', 'Igen, eltávolítás')) { delete DRAFT[em]; refreshUsers(); } return; }
    if (a === 'pre') { const all = allTabKeys(), u = DRAFT[em]; OPEN['u:' + em] = true;
      u.edit = t.dataset.p === 'all' || t.dataset.p === 'edit' ? all : []; u.pub = t.dataset.p === 'all' || t.dataset.p === 'pub' ? all : []; return refreshUsers(); }
    if (a === 'perm-save') { await savePerm(); X.toast('Jogosultságok mentve.'); return permView(); }
  } catch (err) { X.fail(err); }
}
function onChange(e) {
  const t = e.target.closest('[data-ux="chk"]'); if (!t) return;
  const u = DRAFT[t.dataset.e]; if (!u) return; const w = t.dataset.w, k = t.dataset.k, s = new Set(u[w]);
  t.checked ? s.add(k) : s.delete(k); u[w] = [...s];
  const c = t.closest('details').querySelector('.ux-cnt'); if (c) c.textContent = 'szerkeszt: ' + u.edit.length + ' · közzétesz: ' + u.pub.length; OPEN['u:' + t.dataset.e] = true;
}

export async function init(ctx) {
  X = ctx;
  if (!X.TABS.some(t => t[0] === 'felhasznalok')) X.TABS.push(['felhasznalok', 'Felhasználók és jogosultságok']);
  X.V.felhasznalok = permView;
  document.querySelectorAll('[data-ico]').forEach(e => { e.innerHTML = ico(e.dataset.ico, +e.dataset.s || 18); });
  $('#btn-sync').onclick = async () => {
    if (me.owner) return X.sync();
    try { await X.refresh(); X.toast('Frissítve: a legújabb vázlatok és a közzétett állapot betöltve.'); } catch (err) { X.fail(err); }
  };
  $('#btn-pub').onclick = async () => { const b = $('#btn-pub'); if (b.dataset.busy === '1') return; b.dataset.busy = '1'; b.classList.add('busy'); b.disabled = true; try { await X.publish(); } finally { b.dataset.busy = ''; b.classList.remove('busy'); hdr(); } };
  $('#btn-perm').onclick = () => { $('#menu').hidden = true; X.go('felhasznalok'); };
  $('#btn-out').addEventListener('click', () => { LS.del('gy_preview_content'); closePrev(); });
  document.addEventListener('click', onClick); document.addEventListener('change', onChange);
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && $('#ux-prev') && !$('#ux-prev').hidden) closePrev(); });
  window.addEventListener('pagehide', () => LS.del('gy_preview_content'));
  new MutationObserver(applyRO).observe($('#main'), { childList: true, subtree: true });
  Object.assign(X.UX, { nav, page, gate, loaded: loadPerm });
  if (X.user()) { await loadPerm(); X.go(X.getTab()); }   // ha a belépés már megtörtént, mielőtt ez a modul betöltött
}

/* Weboldal / Applikáció csúszkás váltó */
(() => {
  const keep = ['attekintes', 'app', 'hirdetesek', 'pwa'].map(k => `[data-tab=${k}]`), st = document.createElement('style');
  st.textContent = `#gy-mode{position:relative;display:grid;grid-template-columns:1fr 1fr;width:150px;flex:0 0 auto;margin:0 8px;padding:4px;backdrop-filter:blur(14px);box-shadow:inset 0 1px 2px #fff6,0 2px 8px #0002;border-radius:99px;background:#8883}
#gy-mode button{position:relative;border:0;background:none;color:inherit;font:inherit;font-weight:700;padding:8px;cursor:pointer}
#gy-mode i{position:absolute;top:4px;bottom:4px;left:4px;width:calc(50% - 4px);border-radius:99px;background:#2e7d3255;transition:transform .3s}
body.m-app #gy-mode i{transform:translateX(100%)}
body:not(.m-app) #tabs [data-tab=app]{display:none}
body.m-app #tabs [data-tab]:not(${keep.join(',')}),body.m-app #tabs .ng:not(:has(${keep.join(',')})){display:none}`;
  document.head.append(st);
  const tabs = document.getElementById('tabs'); if (!tabs) return;
  const box = document.createElement('div'); box.id = 'gy-mode'; box.innerHTML = '<i></i><button type="button">Web</button><button type="button">App</button>';
  (document.querySelector('header .brand') || tabs).after(box);
  const re = /app\/(index\.html)?$/, isApp = re.test(location.pathname), root = location.pathname.replace(re, '').replace(/index\.html$/, '');
  box.querySelectorAll('button').forEach((b, i) => b.onclick = () => { if (!!i !== isApp) location.assign(root + (i ? 'app/' : '') + location.search); });
  if (isApp) { document.body.classList.add('m-app'); const main = document.getElementById('main');
    const mo = new MutationObserver(() => { const t = tabs.querySelector('[data-tab=app]'); if (t && main.firstElementChild) { mo.disconnect(); setTimeout(() => tabs.querySelector('[data-tab=app]')?.click(), 0); } });
    mo.observe(main, { childList: true }); }
})();
