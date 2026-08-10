const CACHE = 'kharchyaad-v3';
const ASSETS = [
  '/', '/index.html', '/register.html', '/dashboard.html',
  '/expenses.html', '/reports.html', '/css/app.css',
  '/js/firebase-config.js', '/js/auth.js', '/js/app.js',
  '/js/expenses.js', '/js/reports.js', '/manifest.json'
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS)));
  self.skipWaiting();
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.matchAll({ type: 'window' }))
    .then(clients => clients.forEach(c => c.navigate(c.url)))
  );
  self.clients.claim();
});

self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET') return;
  e.respondWith(
    fetch(e.request).catch(() => caches.match(e.request))
  );
});
