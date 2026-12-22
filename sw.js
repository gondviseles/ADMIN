/* Admin service worker: push értesítés + mindig friss fájlok (hálózat először, a gyorsítótár csak tartalék). */
const CACHE = 'gy-admin-v2';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(caches.keys()
  .then(k => Promise.all(k.filter(n => n.startsWith('gy-admin-') && n !== CACHE).map(n => caches.delete(n))))
  .then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || !req.url.startsWith(self.registration.scope)) return;
  e.respondWith(fetch(req.url, { cache: 'no-cache' }).then(r => {
    if (req.mode === 'navigate' && r.redirected) return Response.redirect(r.url);
    if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(req.url, copy)); }
    return r;
  }).catch(() => caches.match(req.url).then(r => r || Response.error())));
});
self.addEventListener('push', e => {
  let p = {}; try { p = e.data.json(); } catch (x) {}
  const d = p.data || p.notification || {};
  e.waitUntil(self.registration.showNotification(d.title || 'Gondviselés Admin', { body: d.body || 'Új esemény.', icon: 'icon-192.png' }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(l => {
    const own = l.find(c => c.url.startsWith(self.registration.scope));
    return own ? own.focus() : self.clients.openWindow('app/');
  }));
});
