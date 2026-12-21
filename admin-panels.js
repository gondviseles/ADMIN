/* admin-panels.js – főoldali panelszerkesztő: saját panelek, a meglévő panelek kiegészítése (új szöveg, pontsor, cím, gomb),
   színezhető gombok szerkeszthető felirattal és hivatkozással, valamint ikon-választó (az ikon a szöveg elejére, közepére vagy végére illeszthető).
   Az adat az S.menu.fooldal.custom / .extra mezőkben van (vázlat: Firestore site/menu), közzététel után kerül a weboldalra. */
import { SITE_ICONS, ICON_HU } from './site-ikonok.js';
import { ico } from './ikonok.js';

const $ = (s, r = document) => r.querySelector(s);
// [kulcs, név, háttér, betűszín, körvonal]
const TONES = [['zold', 'Zöld (arculat, ajánlott)', '#2E7D32', '#fff'], ['kek', 'Kék (arculat, ajánlott)', '#2c4a66', '#fff'], ['sotetzold', 'Sötétzöld', '#1d5a34', '#fff'], ['vilagoskek', 'Világoskék', '#1565c0', '#fff'], ['narancs', 'Narancs', '#b45309', '#fff'], ['piros', 'Piros', '#c62828', '#fff'], ['grafit', 'Grafit', '#4a5b69', '#fff'], ['kontur-zold', 'Zöld körvonalas', '#fff', '#1d5a34', '#2E7D32'], ['kontur-kek', 'Kék körvonalas', '#fff', '#2c4a66', '#2c4a66'], ['feher', 'Fehér, zöld felirattal', '#fff', '#1d5a34', '#bfe3c2']];
const PTONES = [['feher', 'Fehér'], ['zold', 'Halványzöld'], ['kek', 'Halványkék'], ['szurke', 'Világosszürke']];
const BTYPE = { h: 'Cím', p: 'Szöveg', li: 'Pontsor', btn: 'Gomb' };
const EXTRA = [['szolgaltatasok', 'Szolgáltatások (a panel végén)'], ['szolg-bal', 'Szolgáltatások – bal doboz (gyógyszer, készítmény, segédeszköz)'], ['szolg-jobb', 'Szolgáltatások – jobb doboz (fizetési lehetőségek)'], ['nyitvatartas', 'Nyitvatartás'], ['terkep-szekcio', 'Térkép'], ['kapcsolat', 'Kapcsolat']];
const MAX_PANELS = 12, MAX_BLOCKS = 60;

let X, PE = null, iconTarget = null;
const S = () => X.S();
const esc = s => X.esc(s);
const fo = () => S().menu.fooldal;
const toneOf = k => TONES.find(t => t[0] === k) || TONES[0];
const swStyle = t => `background:${t[2]};color:${t[3]};${t[4] ? 'border:2px solid ' + t[4] + ';' : 'border:2px solid transparent;'}`;
const cnt = a => (a && a.length) || 0;

/* ---------- a „Menü és főoldal” lapra kerülő kártyák ---------- */
function cards() {
  const f = fo(), cust = f.custom || [];
  const own = cust.length ? cust.map(p => `<div class="item"><div class="t"><b>${esc(p.title || '(cím nélküli panel)')}</b><small>${cnt(p.blocks)} blokk · háttér: ${esc((PTONES.find(t => t[0] === p.tone) || PTONES[0])[1])}</small></div><button data-act="pp-edit" data-k="cp" data-id="${esc(p.id)}">${ico('pen', 15)} Szerkesztés</button><button class="danger" data-act="pp-del" data-id="${esc(p.id)}">Törlés</button></div>`).join('') : '<p class="muted">Még nincs saját panel.</p>';
  const ext = EXTRA.map(([id, n]) => `<div class="item"><div class="t"><b>${esc(n)}</b><small>${cnt((f.extra || {})[id])} kiegészítő blokk ${/^szolg-/.test(id) ? 'a doboz végén' : 'a panel végén'}</small></div><button data-act="pp-edit" data-k="extra" data-id="${id}">${ico('pen', 15)} Kiegészítés szerkesztése</button></div>`).join('');
  return `<div class="card"><h3 style="margin-top:0">Saját főoldali panelek</h3><p class="muted">Új panel a főoldalra: cím, háttérszín, és benne tetszőleges cím, szöveg, pontsor és gomb. A panel a fenti listában a sorrendbe és az elrejtésbe is bekerül. A módosítás a Közzététel után jelenik meg.</p>${own}<div class="row"><button class="primary" data-act="pp-new" ${cust.length >= MAX_PANELS ? 'disabled' : ''}>${ico('plus', 15)} Új panel</button></div></div>
  <div class="card"><h3 style="margin-top:0">Meglévő panelek kiegészítése</h3><p class="muted">A meglévő panelek tartalma (Szövegek fül) változatlan marad, de a panel aljára új szöveg, pontsor vagy gomb tehető.</p>${ext}</div>`;
}

/* ---------- szerkesztő nézet ---------- */
const target = () => {
  const f = fo();
  if (!PE) return null;
  if (PE.k === 'cp') { const p = (f.custom || []).find(c => c.id === PE.id); return p ? { blocks: p.blocks, panel: p, name: p.title || 'Új panel' } : null; }
  f.extra = f.extra || {}; f.extra[PE.id] = f.extra[PE.id] || [];
  return { blocks: f.extra[PE.id], panel: null, name: 'Kiegészítés: ' + ((EXTRA.find(e => e[0] === PE.id) || [])[1] || PE.id) };
};
function blockRow(b, i, n) {
  const field = b.t === 'btn'
    ? `<input data-pb="${i}" data-f="x" value="${esc(b.x)}" placeholder="Gomb felirata" maxlength="120" style="flex:1;min-width:170px"><input data-pb="${i}" data-f="h" value="${esc(b.h || '')}" placeholder="Hivatkozás: https://…, tel:…, mailto:…, /oldal vagy #horgony" maxlength="400" style="flex:1.4;min-width:230px">
       <select data-pb="${i}" data-f="c" aria-label="Gomb színe">${TONES.map(t => `<option value="${t[0]}" ${t[0] === (b.c || 'zold') ? 'selected' : ''}>${esc(t[1])}</option>`).join('')}</select>
       <span class="pe-sw" data-sw="${i}" style="${swStyle(toneOf(b.c || 'zold'))}">Minta</span><label class="inl"><input type="checkbox" data-pb="${i}" data-f="n" ${b.n ? 'checked' : ''}> új lapon</label>`
    : b.t === 'p' ? `<textarea data-pb="${i}" data-f="x" rows="3" maxlength="600" placeholder="Szöveg" style="flex:1;min-width:260px">${esc(b.x)}</textarea>`
      : `<input data-pb="${i}" data-f="x" value="${esc(b.x)}" maxlength="${b.t === 'h' ? 120 : 300}" placeholder="${b.t === 'h' ? 'Alcím' : 'Pontsor szövege'}" style="flex:1;min-width:260px">`;
  return `<div class="item pe-b" style="flex-wrap:wrap;align-items:center"><b class="pe-ty">${BTYPE[b.t] || b.t}</b>${field}<button data-act="pe-icon" data-i="${i}" title="Ikon beszúrása a szövegbe">${ico('star', 15)} Ikon</button><button data-act="pe-up" data-i="${i}" ${i ? '' : 'disabled'} aria-label="Feljebb">↑</button><button data-act="pe-down" data-i="${i}" ${i < n - 1 ? '' : 'disabled'} aria-label="Lejjebb">↓</button><button class="danger" data-act="pe-del" data-i="${i}">Törlés</button></div>`;
}
function render() {
  const t = target(); if (!t) return X.go('menu');
  const head = t.panel ? `<div class="g2"><div><label for="pe-title">Panel címe</label><input id="pe-title" data-pp="title" value="${esc(t.panel.title)}" maxlength="100" placeholder="pl. Őszi akcióink"></div><div><label for="pe-tone">Panel háttere</label><select id="pe-tone" data-pp="tone">${PTONES.map(p => `<option value="${p[0]}" ${p[0] === (t.panel.tone || 'feher') ? 'selected' : ''}>${p[1]}</option>`).join('')}</select></div></div>` : '<p class="muted">A kiegészítés a meglévő panel tartalma után, a panel alján jelenik meg.</p>';
  $('#main').innerHTML = `<h2>${esc(t.name)}</h2><div class="card"><div class="row"><button data-act="back">← Vissza (a nem mentett módosítások elvesznek)</button></div>${head}
    <p class="muted">A szövegbe ikon is tehető: az „Ikon” gombbal a szöveg elejére, a kurzorhoz vagy a végére. A jelölés <code>{ikon:név}</code> alakú. A gombok színe, felirata és hivatkozása szabadon állítható.</p>
    <div id="pe-list">${t.blocks.length ? t.blocks.map((b, i) => blockRow(b, i, t.blocks.length)).join('') : '<p class="muted">Még nincs blokk. Adj hozzá egyet lent.</p>'}</div>
    <div class="row"><span class="muted">Új blokk:</span><button data-act="pe-add" data-k="h">+ Cím</button><button data-act="pe-add" data-k="p">+ Szöveg</button><button data-act="pe-add" data-k="li">+ Pontsor</button><button data-act="pe-add" data-k="btn">+ Gomb</button></div>
    <div class="row"><button class="primary" data-act="pe-save">Mentés (vázlat)</button></div></div>`;
}
function read() {
  const t = target(); if (!t) return;
  document.querySelectorAll('[data-pb]').forEach(el => { const b = t.blocks[+el.dataset.pb]; if (!b) return; const f = el.dataset.f; if (f === 'n') { if (el.checked) b.n = true; else delete b.n; } else b[f] = el.value.trim(); });
  document.querySelectorAll('[data-pp]').forEach(el => { if (t.panel) t.panel[el.dataset.pp] = el.value.trim(); });
}

/* ---------- ikon-választó ---------- */
function iconModal(field) {
  iconTarget = field;
  let o = $('#pp-ico'); if (o) o.remove();
  o = document.createElement('div'); o.id = 'pp-ico'; o.setAttribute('role', 'dialog'); o.setAttribute('aria-modal', 'true'); o.setAttribute('aria-label', 'Ikon választása');
  const names = Object.keys(SITE_ICONS).sort();
  o.innerHTML = `<div class="ppi-box"><div class="ppi-top"><b>Ikon beszúrása</b><button data-ppi="x" aria-label="Bezárás">${ico('close', 16)}</button></div>
    <input id="ppi-q" type="search" placeholder="Keresés (pl. telefon, szív, gyógyszer)" autocomplete="off">
    <div class="ppi-pos" role="radiogroup" aria-label="Hová kerüljön">Hová: <label><input type="radio" name="ppi-pos" value="caret" checked> a kurzorhoz</label> <label><input type="radio" name="ppi-pos" value="start"> a szöveg elejére</label> <label><input type="radio" name="ppi-pos" value="end"> a szöveg végére</label></div>
    <div class="ppi-grid" id="ppi-grid">${names.map(n => `<button type="button" data-ppi="${n}" title="${n}" data-s="${n} ${ICON_HU[n] || ''}"><svg viewBox="${SITE_ICONS[n][0]}" width="26" height="26" fill="currentColor" aria-hidden="true">${SITE_ICONS[n][1]}</svg><small>${ICON_HU[n] ? ICON_HU[n].split(' ')[0] : n}</small></button>`).join('')}</div></div>`;
  document.body.appendChild(o);
  $('#ppi-q').addEventListener('input', e => { const q = e.target.value.trim().toLowerCase(); o.querySelectorAll('#ppi-grid button').forEach(b => { b.hidden = !!q && !b.dataset.s.toLowerCase().includes(q); }); });
  $('#ppi-q').focus();
}
function insertToken(name) {
  const el = iconTarget; if (!el) return;
  const pos = (document.querySelector('input[name="ppi-pos"]:checked') || {}).value || 'caret', tok = '{ikon:' + name + '}', v = el.value;
  let s = v.length, e = v.length;
  if (pos === 'start') { s = e = 0; } else if (pos === 'caret' && el.dataset.touched) { s = el.selectionStart; e = el.selectionEnd; }
  const before = v.slice(0, s), after = v.slice(e);
  const ins = (before && !/\s$/.test(before) ? ' ' : '') + tok + (after && !/^\s/.test(after) ? ' ' : '');
  el.value = before + ins + after; const c = (before + ins).length; el.focus(); try { el.setSelectionRange(c, c); } catch (x) { /* nem szöveges mező */ }
  el.dispatchEvent(new Event('input', { bubbles: true }));
}
function closeModal() { const o = $('#pp-ico'); if (o) o.remove(); iconTarget = null; }

/* ---------- események ---------- */
async function act(a, t) {
  if (!a || !(a.startsWith('pp-') || a.startsWith('pe-'))) return false;
  const f = fo(), i = +t.dataset.i, id = t.dataset.id;
  try {
    if (a === 'pp-new') {
      f.custom = f.custom || []; if (f.custom.length >= MAX_PANELS) { X.toast('Legfeljebb ' + MAX_PANELS + ' saját panel vehető fel.', true); return true; }
      const p = { id: 'cp-' + X.uid(), title: 'Új panel', tone: 'feher', blocks: [] }; f.custom.push(p); f.order.push(p.id);
      await X.saveMenu(); PE = { k: 'cp', id: p.id }; render(); return true;
    }
    if (a === 'pp-edit') { PE = { k: t.dataset.k, id }; render(); return true; }
    if (a === 'pp-del') {
      const p = (f.custom || []).find(c => c.id === id);
      if (await X.confirmBox('Biztosan törlöd ezt a panelt: ' + ((p && p.title) || id) + '? A tartalma is elvész.', 'Igen, törlés')) { f.custom = f.custom.filter(c => c.id !== id); f.order = f.order.filter(x => x !== id); f.hidden = f.hidden.filter(x => x !== id); await X.saveMenu(); X.go('menu'); }
      return true;
    }
    const tg = target();
    if (a === 'pe-add') { read(); if (tg.blocks.length >= MAX_BLOCKS) { X.toast('Egy panelen legfeljebb ' + MAX_BLOCKS + ' blokk lehet.', true); return true; } const k = t.dataset.k; tg.blocks.push(k === 'btn' ? { t: 'btn', x: 'Új gomb', h: '', c: 'zold' } : { t: k, x: '' }); await X.saveMenu(); render(); return true; }
    if (a === 'pe-up' || a === 'pe-down') { read(); X.move(tg.blocks, i, i + (a === 'pe-up' ? -1 : 1)); await X.saveMenu(); render(); return true; }
    if (a === 'pe-del') { read(); tg.blocks.splice(i, 1); await X.saveMenu(); render(); return true; }
    if (a === 'pe-icon') { const fld = document.querySelector(`[data-pb="${i}"][data-f="x"]`); if (fld) iconModal(fld); return true; }
    if (a === 'pe-save') {
      read();
      for (const b of tg.blocks) if (b.t === 'btn' && b.h && !X.okKHref(b.h)) { X.toast('Hibás hivatkozás a gombon: ' + b.h, true); return true; }
      await X.saveMenu(); X.toast('Mentve (vázlat).'); X.go('menu'); return true;
    }
  } catch (err) { X.fail(err); return true; }
  return false;
}

export function init(ctx) {
  X = ctx; X.PP.cards = cards; X.PP.act = act;
  document.addEventListener('focusin', e => { const el = e.target; if (el && el.dataset && el.dataset.pb !== undefined) el.dataset.touched = '1'; });
  document.addEventListener('change', e => {   // a gomb színmintája azonnal frissül
    const el = e.target; if (!el.dataset || el.dataset.f !== 'c' || el.dataset.pb === undefined) return;
    const sw = document.querySelector(`[data-sw="${el.dataset.pb}"]`); if (sw) sw.setAttribute('style', swStyle(toneOf(el.value)));
  });
  document.addEventListener('click', e => {   // az ikon-választó saját gombjai
    const b = e.target.closest('[data-ppi]'); if (!b) return;
    if (b.dataset.ppi === 'x') return closeModal();
    insertToken(b.dataset.ppi); closeModal();
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && $('#pp-ico')) closeModal(); });
  if (X.getTab() === 'menu' && X.user()) X.go('menu');
}
