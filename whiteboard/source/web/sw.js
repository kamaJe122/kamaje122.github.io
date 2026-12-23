/* KM 領域白板：離線用的背景程式。先上網拿最新版，沒網路才用存在裝置裡的那份。version.json 永遠上網拿。 */
const CACHE = 'km-whiteboard-__VERSION__', CORE = ['./', 'app.js?v=__VERSION__', 'vendor/firebase.min.js?v=__VERSION__', 'manifest.webmanifest', 'icons/192.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(CORE)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('km-whiteboard-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url); if (r.method !== 'GET' || u.origin !== location.origin || u.pathname.endsWith('/version.json')) return;
  if (r.mode === 'navigate') { // 分享進來的網址只留在裝置上，不送到伺服器
    e.respondWith(fetch('./', { cache: 'no-cache' }).then(res => { if (res.ok) { const c = res.clone(); caches.open(CACHE).then(k => k.put('./', c)); } return res; }).catch(() => caches.match('./'))); return;
  }
  e.respondWith(caches.match(r).then(hit => hit || fetch(r).then(res => { if (res.ok) { const c = res.clone(); caches.open(CACHE).then(k => k.put(r, c)); } return res; })));
});
