/* Az admin frissítése: észreveszi, ha új fájlokat töltöttek fel, és „Frissítés” sávot mutat. */
(function () {
  const FILES = ['index.html', 'admin.js', 'admin.css', 'admin-ux.js', 'admin-panels.js', 'admin-extra.js', 'huseg-admin.js', 'huseg-pos.js', 'huseg-draw.js', 'sorok.js', 'push-config.js', 'sw.js'];
  let first = null, bar = null;
  /* A fájlok TARTALMÁT hasonlítjuk (a dátum/etag akkor is változhat, ha a fájl nem). A már látott változatra nem szólunk újra. */
  const seen = (() => { try { return JSON.parse(sessionStorage.getItem('gy-seen')) || []; } catch (x) { return []; } })();
  const hash = t => { let h = 5381; for (let i = 0; i < t.length; i++) h = (h * 33 ^ t.charCodeAt(i)) >>> 0; return h; };
  const stamp = () => Promise.all(FILES.map(f => fetch(f, { cache: 'no-store' })
    .then(r => { if (!r.ok) throw 0; return r.text(); }).then(hash))).then(a => a.join('|'));
  const remember = s => { if (!seen.includes(s)) { seen.push(s); try { sessionStorage.setItem('gy-seen', JSON.stringify(seen.slice(-10))); } catch (x) {} } };
  function show() {
    if (bar) return;
    bar = document.createElement('button'); bar.type = 'button'; bar.textContent = 'Új verzió érhető el – Frissítés';
    bar.style.cssText = 'position:fixed;left:16px;right:16px;bottom:calc(16px + env(safe-area-inset-bottom,0px));z-index:99999;padding:14px;border:0;border-radius:99px;background:#1b6b2a;color:#fff;font:700 16px system-ui;box-shadow:0 8px 24px #0006;cursor:pointer';
    bar.onclick = () => location.reload();
    document.body.appendChild(bar);
  }
  const check = () => stamp().then(s => { if (first === null) first = s; else if (s !== first && !seen.includes(s)) show(); remember(s); }).catch(() => {});
  if (navigator.serviceWorker) navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(r => {
    document.addEventListener('visibilitychange', () => { if (!document.hidden) r.update().catch(() => {}); });
  }).catch(() => {});
  check();
  document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });
  setInterval(check, 5 * 60 * 1000);
})();
