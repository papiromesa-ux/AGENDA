/* CodeAgenda v2.1 — service worker
   - Precarga tolerante a fallos (un asset faltante no rompe la instalación).
   - Navegación: network-first con fallback offline.
   - Assets: stale-while-revalidate.
   - Share Target real (guarda el payload y la app lo consume).
   - Actualización controlada por la app (SKIP_WAITING). */

const VERSION = 'codeagenda-v2.1.0-r2';
const CORE_CACHE = VERSION;
const SHARED_CACHE = 'codeagenda-shared';

const CORE_ASSETS = [
  './',
  './index.html',
  './styles.css',
  './app.js',
  './lib/zip.js',
  './manifest.json',
  './icon-192.png',
  './icon-512.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CORE_CACHE);
    // Promise.allSettled: si un icono falta, el resto se cachea igual.
    await Promise.allSettled(
      CORE_ASSETS.map((asset) => cache.add(new Request(asset, { cache: 'reload' })))
    );
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(
      keys
        .filter((key) => key !== CORE_CACHE && key !== SHARED_CACHE)
        .map((key) => caches.delete(key))
    );
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  const data = event.data || {};
  if (data.type === 'SKIP_WAITING') self.skipWaiting();
});

function isShareTarget(url) {
  return /\/share-target\/?$/.test(url.pathname);
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);

  // Share Target (POST del sistema operativo / navegador).
  if (request.method === 'POST' && isShareTarget(url)) {
    event.respondWith(handleShareTarget(request));
    return;
  }

  if (request.method !== 'GET') return;
  if (url.origin !== self.location.origin) return;

  // Navegación: red primero, caché como respaldo.
  if (request.mode === 'navigate') {
    event.respondWith(handleNavigation(request));
    return;
  }

  // Assets estáticos: stale-while-revalidate.
  event.respondWith(handleAsset(request));
});

async function handleNavigation(request) {
  try {
    const response = await fetch(request);
    if (response && response.ok) {
      const cache = await caches.open(CORE_CACHE);
      cache.put('./index.html', response.clone()).catch(() => {});
    }
    return response;
  } catch (_) {
    const cache = await caches.open(CORE_CACHE);
    const cached = (await cache.match(request)) || (await cache.match('./index.html')) || (await cache.match('./'));
    if (cached) return cached;
    return new Response(
      '<!doctype html><meta charset="utf-8"><title>CodeAgenda offline</title>' +
      '<body style="background:#0a0a0a;color:#f2f2f2;font-family:monospace;padding:2rem">' +
      '<h1>sin conexión</h1><p>CodeAgenda no está cacheada todavía. Abrila una vez con internet y volvé a intentar.</p>',
      { status: 503, headers: { 'Content-Type': 'text/html;charset=utf-8' } }
    );
  }
}

async function handleAsset(request) {
  const cache = await caches.open(CORE_CACHE);
  const cached = await cache.match(request);

  const network = fetch(request)
    .then((response) => {
      if (response && response.ok && response.type === 'basic') {
        cache.put(request, response.clone()).catch(() => {});
      }
      return response;
    })
    .catch(() => null);

  if (cached) return cached;
  const response = await network;
  if (response) return response;

  return new Response('', { status: 504, statusText: 'offline' });
}

async function handleShareTarget(request) {
  try {
    const form = await request.formData();
    let title = String(form.get('title') || 'compartido').slice(0, 120);
    const text = String(form.get('text') || '');
    const url = String(form.get('url') || '');
    const file = form.get('codefile');

    let code = text;
    if (file && typeof file === 'object' && typeof file.text === 'function') {
      const fileText = await file.text();
      if (fileText) code = fileText.slice(0, 400000);
      if (!form.get('title') && file.name) {
        // el nombre del archivo lo usa la app como título cuando exista
        title = String(file.name).slice(0, 120);
      }
    }

    const payload = {
      title,
      code: String(code || url || '').slice(0, 400000),
      url,
      at: Date.now()
    };

    if (payload.code.trim()) {
      const cache = await caches.open(SHARED_CACHE);
      const key = new URL('__shared__', self.registration.scope).href;
      await cache.put(
        new Request(key),
        new Response(JSON.stringify(payload), { headers: { 'Content-Type': 'application/json' } })
      );
    }

    return Response.redirect(new URL('./?shared=1', self.registration.scope).href, 303);
  } catch (_) {
    return Response.redirect(new URL('./?shared=error', self.registration.scope).href, 303);
  }
}
