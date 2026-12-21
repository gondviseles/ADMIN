/* Gondviselés Gyógyszertár – receptek: közös mag (böngészőben: window.GYRec; Node-ban: module.exports)
   - a recept- és kategória-címek (slug) képzése: /receptek/<kategoria>  és  /receptek/<recept-neve>
   - a recept-oldal megjelenítése (a weboldal és a statikus oldalak ugyanazt a kódot használják)
   - keresőoptimalizálás: cím, leírás, canonical, JSON-LD (Recipe)
   - build(): a receptek.html sablonból elkészíti az összes recept- és kategória-aloldal fájlját
     (az admin a közzétételkor ezt hívja; az admin mappájában ennek a fájlnak egy azonos másolata van) */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api; else root.GYRec = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var SITE = 'https://gyogyszertarorgovany.hu', BRAND = 'Gondviselés Gyógyszertár', BASE_H1 = 'Diétás és egészséges RECEPTEK',
      BASE_TITLE = 'Diétás és egészséges receptek - ' + BRAND, RESERVED = { index: 1, receptek: 1 };

  /* ---------- szöveg-segédek ---------- */
  function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'); }
  var NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
  function plain(s) {   // HTML-entitások visszafejtése (DOM nélkül, hogy a böngészőben és Node-ban ugyanazt adja)
    return String(s == null ? '' : s).replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, function (m, e) {
      if (e.charAt(0) === '#') { var n = e.charAt(1).toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : m; }
      var k = e.toLowerCase(); return Object.prototype.hasOwnProperty.call(NAMED, k) ? NAMED[k] : m;
    });
  }
  function slugify(s, sep) {
    var t = plain(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, sep);
    return sep ? t.replace(new RegExp('^' + sep + '+|' + sep + '+$', 'g'), '') : t;
  }
  function photoUrl(src) { src = String(src || ''); return /^(https?:|data:|\/)/i.test(src) ? src : '/' + src; }

  /* ---------- azonosítók: kategória (pl. konnyuetelek) és recept (pl. sult-alma-fahejjal-es-dioval) ---------- */
  function index(recipes, cats) {
    var catSlugs = {}, catBySlug = {}, seen = {}, rs = [];
    (cats || []).forEach(function (c) { var b = slugify(c, '') || 'kategoria', t = b, n = 2; while (catBySlug[t] || RESERVED[t]) t = b + (n++); catBySlug[t] = c; catSlugs[c] = t; });
    recipes.forEach(function (r) {
      var b = slugify(r.name, '-').slice(0, 60).replace(/-+$/, '') || 'recept', t = b, n = 2;
      while (seen[t] || catBySlug[t] || RESERVED[t]) t = b + '-' + (n++);
      seen[t] = 1; rs.push(t);
    });
    return { recipeSlugs: rs, catSlugs: catSlugs, catBySlug: catBySlug };
  }
  var catUrl = function (ix, c) { return c === 'Összes' || !ix.catSlugs[c] ? '/receptek' : '/receptek/' + ix.catSlugs[c]; };

  /* ---------- megjelenítés ---------- */
  var cookChip = function (c) { return !c ? '' : (/^[\d–\- ]+ ?(perc|óra)$/.test(c) ? '<span><b>Főzés/sütés:</b> ' + c + '</span>' : '<span>' + c + '</span>'); };
  function gallery(r) {
    if (!r.photos || !r.photos.length) return '';
    return '<div class="rgal"><div class="rgal-slides">' + r.photos.map(function (p, j) {
      return '<figure class="rgal-slide' + (j === 0 ? ' active' : '') + '"><img src="' + photoUrl(p.src) + '" alt="' + (p.cap || r.name) + '" loading="lazy">' + (p.cap ? '<figcaption class="rgal-cap">' + p.cap + '</figcaption>' : '') + '</figure>';
    }).join('') + '</div>' + (r.photos.length > 1 ? '<button type="button" class="rgal-nav prev" aria-label="Előző kép">‹</button><button type="button" class="rgal-nav next" aria-label="Következő kép">›</button><div class="rgal-dots">' + r.photos.map(function (p, j) {
      return '<button type="button" class="rgal-dot' + (j === 0 ? ' active' : '') + '" data-j="' + j + '" aria-label="' + (j + 1) + '. kép"></button>';
    }).join('') + '</div>' : '') + '</div>';
  }
  function crumbs(r, ix) {
    var c = (r.cats || [r.cat])[0];
    return '<nav class="rcrumbs" aria-label="Morzsamenü"><a href="/receptek">Receptek</a>' + (c ? ' › <a href="' + catUrl(ix, c) + '">' + c + '</a>' : '') + ' › <span>' + r.name + '</span></nav>';
  }
  function detail(r, ix) {   // a recept-oldal törzse (a recept neve a lap H1 címe, ezért itt nem ismétlődik)
    var cs = (r.cats || [r.cat]);
    return crumbs(r, ix) + gallery(r) +
      '<div>' + cs.map(function (c) { return '<a class="recipe-cat" href="' + catUrl(ix, c) + '">' + c + '</a>'; }).join(' ') + '</div>' +
      (r.desc ? '<p class="rm-desc">' + r.desc + '</p>' : '') +
      '<div class="recipe-meta">' + (r.serv ? '<span><b>Adag:</b> ' + r.serv + '</span>' : '') + (r.prep ? '<span><b>Előkészítés:</b> ' + r.prep + '</span>' : '') + cookChip(r.cook) + '</div>' +
      (r.oven ? '<div class="recipe-oven"><b>Sütőbeállítás:</b> ' + r.oven + '</div>' : '') +
      '<div class="rm-cols"><div><h2>Hozzávalók' + (r.serv ? ' (' + r.serv + ')' : '') + '</h2><ul>' + r.ingredients.map(function (x) { return '<li>' + x + '</li>'; }).join('') + '</ul></div>' +
      '<div><h2>Elkészítés</h2><ol>' + r.steps.map(function (x) { return '<li>' + x + '</li>'; }).join('') + '</ol></div></div>' +
      (r.tip ? '<div class="recipe-tip"><b>Tipp, tárolás:</b> ' + r.tip + '</div>' : '') +
      (r.allergens ? '<div class="recipe-allergen"><b>Allergének:</b> ' + r.allergens + '</div>' : '') +
      '<p class="rm-note">A recept tájékoztató jellegű, nem helyettesíti a szakember (orvos, dietetikus, gyógyszerész) tanácsát.</p>';
  }

  /* ---------- keresőoptimalizálás ---------- */
  var titleOf = function (r) { return plain(r.name) + ' – ' + BRAND; };
  var catTitleOf = function (c) { return plain(c) + ' – diétás és egészséges receptek - ' + BRAND; };
  function descOf(r) {
    var d = plain(r.desc || '').trim(), t = d + (d && !/[.!?]$/.test(d) ? '.' : '') + ' Hozzávalók és elkészítés lépésről lépésre – ' + BRAND + ', Orgovány.';
    return t.length > 200 ? t.slice(0, 197).replace(/\s+\S*$/, '') + '…' : t;
  }
  function iso(t) { t = plain(t || ''); var m = t.match(/^(\d+)\s*perc/i); if (m) return 'PT' + m[1] + 'M'; m = t.match(/^(\d+)\s*óra/i); return m ? 'PT' + m[1] + 'H' : ''; }
  function jsonLd(r, url) {
    var o = { '@context': 'https://schema.org', '@type': 'Recipe', name: plain(r.name), description: plain(r.desc || ''), url: url,
      recipeCategory: (r.cats || [r.cat]).map(plain).join(', '),
      recipeIngredient: r.ingredients.map(plain), recipeInstructions: r.steps.map(function (s) { return { '@type': 'HowToStep', text: plain(s) }; }),
      author: { '@type': 'Organization', name: BRAND, url: SITE } };
    if (!o.description) delete o.description;
    if (r.serv) o.recipeYield = plain(r.serv);
    var pt = iso(r.prep), ct = iso(r.cook); if (pt) o.prepTime = pt; if (ct) o.cookTime = ct;
    if (r.photos && r.photos.length) o.image = r.photos.map(function (p) { return SITE + photoUrl(p.src); });
    return JSON.stringify(o).replace(/</g, '\\u003c');
  }

  /* ---------- a (közzétett) adat tisztítása és a kategóriák ---------- */
  function clean(r) {   // ugyanaz, mint a weboldal gy-content.js-ének cleanRecipe-je: minden szöveg HTML-escape-elve
    function s(v) { return esc(typeof v === 'string' ? v : ''); }
    function a(v) { return (Array.isArray(v) ? v : []).filter(function (x) { return typeof x === 'string' && x.trim(); }).map(esc); }
    var cs = a(r.cats).slice(0, 12); if (!cs.length) cs = [s(r.cat) || 'Egyéb'];
    var ph = (Array.isArray(r.photos) ? r.photos : []).filter(function (p) { return p && typeof p.src === 'string' && /^kepek\/receptek\/[A-Za-z0-9_\-.]+\.(jpe?g|png|webp)$/i.test(p.src) && p.src.indexOf('..') < 0; }).slice(0, 12)
      .map(function (p) { return { src: esc(p.src), cap: s(p.cap).slice(0, 200) }; });
    return { name: s(r.name), cat: cs[0], cats: cs, photos: ph, desc: s(r.desc), serv: s(r.serv), prep: s(r.prep), cook: s(r.cook), oven: s(r.oven),
             ingredients: a(r.ingredients), steps: a(r.steps), tip: s(r.tip), allergens: s(r.allergens) };
  }
  function categories(raw, recipes, kat) {   // = a weboldal GY.recipeCats(): szerkesztett fülek vagy az első előfordulás szerinti sorrend
    var out = [];
    if (Array.isArray(kat)) {
      var map = [], n = 0; raw.forEach(function (r) { map.push(r && typeof r.name === 'string' && r.name.trim() ? n++ : -1); });
      kat.forEach(function (k) {
        if (!k || typeof k.name !== 'string' || !k.name.trim() || !Array.isArray(k.idx)) return;
        var idx = []; k.idx.forEach(function (j) { if (typeof j === 'number' && j >= 0 && j < map.length && map[j] >= 0 && idx.indexOf(map[j]) < 0) idx.push(map[j]); });
        if (idx.length) out.push({ name: esc(k.name.trim().slice(0, 40)), idx: idx });
      });
    }
    if (out.length) return out;
    recipes.forEach(function (x) { (x.cats || [x.cat]).forEach(function (c) { if (!out.some(function (o) { return o.name === c; })) out.push({ name: c, idx: [] }); }); });
    out.forEach(function (o) { recipes.forEach(function (x, i) { if ((x.cats || [x.cat]).indexOf(o.name) >= 0) o.idx.push(i); }); });
    return out;
  }

  /* ---------- a statikus aloldalak előállítása a receptek.html sablonból ---------- */
  var MARK = ['<!--GY-SEO-->', '<!--GY-H1-->', '<!--/GY-H1-->', '<!--GY-BODY-->', '<!--/GY-BODY-->', '<!--GY-NOSCRIPT-->', '<!--/GY-NOSCRIPT-->', 'id="recipe-list"', 'id="recipe-view" class="rpage" hidden'];
  function seoBlock(o) {
    var t = esc(o.title), d = esc(o.desc), u = esc(o.url);
    return '<meta name="description" content="' + d + '">\n<meta property="og:type" content="' + (o.ld ? 'article' : 'website') + '">\n<meta property="og:site_name" content="' + BRAND + '">\n<meta property="og:locale" content="hu_HU">\n<meta property="og:title" content="' + t + '">\n<meta property="og:description" content="' + d + '">\n<meta property="og:url" content="' + u + '">' +
      (o.image ? '\n<meta property="og:image" content="' + esc(o.image) + '">' : '') + '\n<meta name="twitter:card" content="' + (o.image ? 'summary_large_image' : 'summary') + '">' +
      (o.ld ? '\n<script type="application/ld+json">' + o.ld + '</script>' : '');
  }
  function page(shell, o) {
    var h = shell;
    h = h.replace(/<title>[\s\S]*?<\/title>/, function () { return '<title>' + esc(o.title) + '</title>'; });
    h = h.replace(/<link rel="canonical" href="[^"]*" ?\/?>/, function () { return '<link rel="canonical" href="' + esc(o.url) + '" />'; });
    h = h.replace('<!--GY-SEO-->', function () { return seoBlock(o); });
    h = h.replace(/<!--GY-H1-->[\s\S]*?<!--\/GY-H1-->/, function () { return o.h1; });
    if (o.body != null) {
      h = h.replace('id="recipe-list"', 'id="recipe-list" hidden').replace('id="recipe-view" class="rpage" hidden', 'id="recipe-view" class="rpage"');
      h = h.replace(/<!--GY-BODY-->[\s\S]*?<!--\/GY-BODY-->/, function () { return o.body; });
    }
    if (o.noscript) h = h.replace(/<!--GY-NOSCRIPT-->[\s\S]*?<!--\/GY-NOSCRIPT-->/, function () { return '<noscript>' + o.noscript + '</noscript>'; });
    return h;
  }
  function build(shell, data) {   // data: { recipes: [közzétett receptek], kat: [{name, idx}] | null }  →  { files: {'receptek/x.html': '…'}, urls: [teljes címek], index }
    MARK.forEach(function (m) { if (shell.indexOf(m) < 0) throw new Error('a receptek.html sablonból hiányzik a(z) ' + m + ' jelölés – töltsd fel a legújabb receptek.html-t'); });
    var raw = (data && data.recipes) || [], recipes = raw.filter(function (r) { return r && typeof r.name === 'string' && r.name.trim(); }).map(clean),
        cats = categories(raw, recipes, data && data.kat), ix = index(recipes, cats.map(function (c) { return c.name; })), files = {}, urls = [];
    cats.forEach(function (c) {
      var u = SITE + catUrl(ix, c.name), links = c.idx.map(function (i) { return '<li><a href="/receptek/' + ix.recipeSlugs[i] + '">' + recipes[i].name + '</a></li>'; }).join('');
      files['receptek/' + ix.catSlugs[c.name] + '.html'] = page(shell, { title: catTitleOf(c.name), desc: plain(c.name) + ' – diétás és egészséges receptek (' + c.idx.length + ' recept) a ' + BRAND + ' receptgyűjteményéből.', url: u,
        h1: esc(plain(c.name)) + ' – receptek', noscript: '<ul>' + links + '</ul>' });
      urls.push(u);
    });
    recipes.forEach(function (r, i) {
      var u = SITE + '/receptek/' + ix.recipeSlugs[i];
      files['receptek/' + ix.recipeSlugs[i] + '.html'] = page(shell, { title: titleOf(r), desc: descOf(r), url: u, ld: jsonLd(r, u), image: r.photos.length ? SITE + photoUrl(r.photos[0].src) : '',
        h1: r.name, body: detail(r, ix) });
      urls.push(u);
    });
    return { files: files, urls: urls, index: ix };
  }
  function patchSitemap(xml, urls) {   // a /receptek/… sorokat kicseréli az újakra (a /receptek sor után)
    var lines = String(xml).split('\n').filter(function (l) { return !/<loc>https?:\/\/[^<]*\/receptek\/[^<]*<\/loc>/.test(l); }), at = -1;
    lines.forEach(function (l, i) { if (/<loc>https?:\/\/[^<]*\/receptek<\/loc>/.test(l)) at = i; });
    if (at < 0) return xml;
    var add = urls.map(function (u) { return '  <url><loc>' + esc(u) + '</loc></url>'; });
    return lines.slice(0, at + 1).concat(add, lines.slice(at + 1)).join('\n');
  }

  return { SITE: SITE, BRAND: BRAND, BASE_H1: BASE_H1, BASE_TITLE: BASE_TITLE, esc: esc, plain: plain, slugify: slugify, photoUrl: photoUrl, index: index, catUrl: catUrl,
           gallery: gallery, cookChip: cookChip, detail: detail, titleOf: titleOf, catTitleOf: catTitleOf, descOf: descOf, jsonLd: jsonLd, clean: clean, categories: categories, build: build, patchSitemap: patchSitemap };
});
