/* Walk n' Talk · service worker (versão __VERSION__)
   - App (index.html): rede primeiro, cache como reserva para abrir sem internet.
   - SDK da Agora e ícones: cache primeiro.
   - API: sempre rede (nunca em cache). */
const CACHE = 'wnt-__VERSION__';
const CORE = ['./', './manifest.webmanifest', './icons/icon-192.png', './icons/icon-512.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE)).catch(() => { })); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('wnt-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('message', e => { if (e.data === 'skip') self.skipWaiting(); });
self.addEventListener('fetch', e => {
  const req = e.request; if (req.method !== 'GET') return;
  const url = new URL(req.url); if (url.origin !== location.origin || url.pathname.includes('/api/') || url.pathname.endsWith('/admin') || url.pathname.endsWith('admin.html')) return;
  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).then(r => { const cp = r.clone(); caches.open(CACHE).then(c => c.put('./', cp)); return r; }).catch(() => caches.match('./')));
    return;
  }
  if (url.pathname.includes('/vendor/') || url.pathname.includes('/icons/')) {
    e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(r => { if (r.ok) { const cp = r.clone(); caches.open(CACHE).then(c => c.put(req, cp)); } return r; })));
  }
});

// ---------------------------------------------------------------- lembrete diário (Web Push sem conteúdo)
// O servidor só "cutuca" o aparelho; o texto vem de /api/me/reminder com o cookie da sessão.
self.addEventListener('push', e => {
  e.waitUntil(fetch('./api/me/reminder', { credentials: 'include', cache: 'no-store' })
    .then(r => r.ok ? r.json() : null).catch(() => null)
    .then(t => {
      t = t && t.title ? t : { title: "Walk n' Talk", body: 'Hora de praticar a pronúncia de hoje.', view: 'hoje' };
      return self.registration.showNotification(t.title, { body: t.body, icon: './icons/icon-192.png', badge: './icons/icon-192.png', tag: 'wnt-lembrete', renotify: false, data: { url: './#' + (t.view === 'review' ? 'revisar' : t.view || 'hoje') } });
    }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = new URL(e.notification.data?.url || './', self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => {
    const c = list.find(x => x.url.startsWith(self.registration.scope));
    if (c) return c.focus().then(w => (w || c).navigate ? (w || c).navigate(url).catch(() => { }) : null);
    return self.clients.openWindow(url);
  }));
});
