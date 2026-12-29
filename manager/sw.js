// פותח את דף המנהל גם בלי אינטרנט. נתונים לא נשמרים כאן.
const C = 'nochehut-manager-3', F = ['./', 'web.js', '../style.css', '../config.js', '../xlsx.js', '../app.js', '../report.js', '../icon-180.png', '../logo-full.png', '../roof-red.png', '../roof-white.png', '../font.woff'];
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(C).then(c => c.addAll(F))); });
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request).then(r => { if (r.ok) { const k = r.clone(); caches.open(C).then(c => c.put(e.request, k)); } return r; }).catch(() => caches.open(C).then(c => c.match(e.request, { ignoreSearch: true }))));
});
