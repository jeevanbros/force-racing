self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('push', e => {
  e.waitUntil((async () => {
    let data = {};
    try {
      const r = await fetch('/api/bot/push/latest', { credentials: 'include' });
      if (r.ok) data = await r.json();
    } catch {}
    if (!data || !data.body) return;
    try { self.navigator && self.navigator.setAppBadge && self.navigator.setAppBadge(1); } catch {}
    await self.registration.showNotification(data.title || 'Force Racing', {
      body: data.body,
      icon: '/force-racing-logo-white-1x1.png',
      badge: '/force-racing-logo-white-1x1.png',
      tag: 'fr-bot-alert-' + Date.now(),
      renotify: true,
      data: { url: '/bot?launch=1' }
    });
  })());
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil((async () => {
    const targetUrl = e.notification.data?.url || '/bot?launch=1';
    const list = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const c of list) {
      if (new URL(c.url).pathname.startsWith('/bot') && 'focus' in c) {
        try { c.navigate(targetUrl); } catch {}
        return c.focus();
      }
    }
    return self.clients.openWindow(targetUrl);
  })());
});
