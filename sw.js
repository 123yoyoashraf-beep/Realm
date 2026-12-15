// Service Worker: ملفات الموقع شبكة أولاً (تتحدّث دائماً عند الاتصال) مع نسخة احتياطية، وملفات MediaPipe تُخزَّن بعد أول تحميل.
const V = 'realm-lab-1.2.0', CDN = 'realm-cdn';
const SHELL = ['./', './index.html', './style.css', './main.js', './config.js', './mathutil.js', './pose.js', './motion.js', './tracker.js', './capture.js', './perf.js', './bench.js', './analysis.js', './overlay.js', './gesture-engine.js', './gestures.js', './gl.js', './fx.js', './world.js', './game.js', './manifest.webmanifest', './icon-192.png', './icon-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(V).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== V && x !== CDN).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const r = e.request; if (r.method !== 'GET') return; const u = new URL(r.url);
  if (u.origin === location.origin) e.respondWith(fetch(r).then(x => { if (x.ok) { const c = x.clone(); caches.open(V).then(k => k.put(r, c)); } return x; }).catch(() => caches.match(r)));
  else if (/(^|\.)jsdelivr\.net$|^storage\.googleapis\.com$/.test(u.host)) e.respondWith(caches.open(CDN).then(async c => { const m = await c.match(r); if (m) return m; const x = await fetch(r); if (x.ok) c.put(r, x.clone()); return x; }));
});
