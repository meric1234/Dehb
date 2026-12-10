const CACHE_NAME = 'odak-not-v18';
const APP_SHELL = [
  './',
  './index.html',
  './style.css',
  './boot-guard.js',
  './storage.js',
  './icons.js',
  './core.js',
  './canvas-tools.js',
  './pdf-engine.js',
  './ai-study.js',
  './quiz.js',
  './app.js',
  './timer-ui.js',
  './export-pdf.js',
  './graph.js',
  './focus-studio.js',
  './focus-studio.css',
  './paste-tools.js',
  './mp3-player.js',
  './study-hub.js',
  './study-stats.js',
  './motivation.js', './odi.js',
  './manifest.webmanifest'
];

self.addEventListener('install', event => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => cache.addAll(APP_SHELL)).catch(() => {})
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.hostname.includes('generativelanguage.googleapis.com')) return;
  // Ses/video dosyaları parça parça (Range) istenir; araya girmek Safari'de çalmayı bozar.
  if (req.headers.has('range') || /\.(mp3|wav|ogg|m4a|aac)$/i.test(url.pathname)) return;

  const isCodeOrDoc =
    req.mode === 'navigate' ||
    url.pathname.endsWith('.html') ||
    url.pathname.endsWith('.js') ||
    url.pathname.endsWith('.css') ||
    url.pathname.endsWith('.webmanifest');

  if (isCodeOrDoc) {
    event.respondWith(
      fetch(req, { cache: 'no-store' })
        .then(res => {
          if (res && res.status === 200) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then(c => c.put(req, copy)).catch(() => {});
          }
          return res;
        })
        .catch(() => caches.match(req).then(cached => cached || (req.mode === 'navigate' ? caches.match('./index.html') : Response.error())))
    );
    return;
  }

  event.respondWith(
    caches.match(req).then(cached => {
      if (cached) return cached;
      return fetch(req).then(res => {
        if (res && res.status === 200) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then(c => c.put(req, copy)).catch(() => {});
        }
        return res;
      });
    })
  );
});
