const CACHE_NAME = 'codeagenda-m2';
const ASSETS = [
  './',
  './index.html',
  './styles.css',
  './app.js',
  './manifest.json',
  './icon-192.png',
  './icon-512.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

// Estrategia: cache-first para assets, network-first para datos
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);

  // Manejar Share Target (POST)
  if (url.pathname === '/share-target/' && event.request.method === 'POST') {
    event.respondWith(handleShareTarget(event.request));
    return;
  }

  // Manejar File Handler
  if (url.pathname === '/open-file/') {
    event.respondWith(handleOpenFile(event.request));
    return;
  }

  // Caché normal
  event.respondWith(
    caches.match(event.request).then((cached) => {
      return cached || fetch(event.request).then((response) => {
        if (response.ok && event.request.method === 'GET') {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
        }
        return response;
      });
    })
  );
});

async function handleShareTarget(request) {
  const formData = await request.formData();
  const title = formData.get('title') || 'Compartido';
  const text = formData.get('text') || '';
  const file = formData.get('codefile');

  let code = text;
  if (file && file instanceof File) {
    code = await file.text();
  }

  // Guardar en IndexedDB (o pasar a la app vía postMessage)
  const clients = await self.clients.matchAll();
  clients.forEach((client) => {
    client.postMessage({
      type: 'SHARED_CONTENT',
      title,
      code
    });
  });

  return Response.redirect('/?shared=1', 303);
}

async function handleOpenFile(request) {
  // Similar: leer archivo y redirigir a la app
  return Response.redirect('/?opened=1', 303);
}

// Background Sync (registrado desde la app)
self.addEventListener('sync', (event) => {
  if (event.tag === 'sync-blocks') {
    event.waitUntil(syncBlocks());
  }
});

async function syncBlocks() {
  // Lógica de sincronización (ej. enviar cambios pendientes a un backend)
  console.log('Sincronizando bloques en segundo plano...');
}
