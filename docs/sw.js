// Service worker de Radar : l'app s'ouvre hors connexion avec la dernière veille consultée.
// Stratégie : réseau d'abord (le contenu est mis à jour 4 fois par jour), copie locale en secours.
// Les images des articles sont gardées en cache (au plus 120) pour s'afficher hors connexion.
const VERSION = 'radar-v1';
const SHELL = ['./', 'index.html', 'app.js', 'style.css', 'topo.svg', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png'];
const IMAGES = 'radar-images';

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== VERSION && k !== IMAGES).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

async function networkFirst(req) {
  const cache = await caches.open(VERSION);
  try {
    const res = await fetch(req, { cache: 'no-cache' });
    if (res.ok) cache.put(req, res.clone());
    return res;
  } catch {
    const hit = await cache.match(req, { ignoreSearch: true });
    if (hit) return hit;
    if (req.mode === 'navigate') return cache.match('index.html');
    throw new Error('offline');
  }
}

async function imageCache(req) {
  const cache = await caches.open(IMAGES);
  const hit = await cache.match(req);
  const update = fetch(req).then(async (res) => {
    if (res.ok || res.type === 'opaque') {
      await cache.put(req, res.clone());
      const keys = await cache.keys();
      for (const k of keys.slice(0, Math.max(0, keys.length - 120))) await cache.delete(k);
    }
    return res;
  }).catch(() => hit);
  return hit || update;
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin === location.origin) e.respondWith(networkFirst(req));
  else if (req.destination === 'image') e.respondWith(imageCache(req));
  else if (/fonts\.(googleapis|gstatic)\.com$/.test(url.hostname)) e.respondWith(imageCache(req));
});
