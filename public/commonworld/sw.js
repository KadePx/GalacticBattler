// Commonworld notifications. A push carries no text of its own; the worker asks the world what
// happened for this subscription and shows it.
self.addEventListener('push', (e) => {
  e.waitUntil((async () => {
    let t = { title: 'Commonworld', body: 'Something has happened in your realm.' };
    try {
      const sub = await self.registration.pushManager.getSubscription();
      if (sub) {
        const r = await fetch('/api/cw/push/text', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ endpoint: sub.endpoint }) });
        if (r.ok) t = await r.json();
      }
    } catch { /* show the plain notice */ }
    await self.registration.showNotification(t.title, { body: t.body, icon: '/commonworld/favicon.svg', tag: 'commonworld' });
  })());
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then((cs) => {
    for (const c of cs) if (c.url.includes('/commonworld')) return c.focus();
    return self.clients.openWindow('/commonworld/');
  }));
});
