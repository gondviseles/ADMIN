/* Admin: csak push értesítés, gyorsítótár nélkül. */
self.addEventListener('push', e => {
  let p = {}; try { p = e.data.json(); } catch (x) {}
  const d = p.data || {};
  e.waitUntil(self.registration.showNotification(d.title || 'Gondviselés Admin', { body: d.body || 'Új esemény.', icon: 'icon-192.png' }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(l => l.length ? l[0].focus() : self.clients.openWindow('app/')));
});
