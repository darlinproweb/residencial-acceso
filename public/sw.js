const CACHE_NAME = 'residencial-v1';
const OFFLINE_URL = '/index.html';

// App shell: archivos estáticos que se precachian para funcionar sin conexión
const APP_SHELL = [
  '/',
  '/index.html',
  '/oficina.html',
  '/residente.html',
  '/seguridad.html',
  '/pagos.html',
  '/style.css',
  '/app.js',
  '/oficina.js',
  '/residente.js',
  '/seguridad.js',
  '/pagos.js',
  '/sw-register.js',
  '/manifest.json',
  '/icon.svg'
];

// --- Instalar: precachar el app shell ---
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      return cache.addAll(APP_SHELL.map((url) => new Request(url, { credentials: 'same-origin' })));
    }).then(() => self.skipWaiting())
  );
});

// --- Activar: eliminar caches viejas y tomar control inmediato de las pestañas ---
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
      );
    }).then(() => self.clients.claim())
  );
});

// --- Fetch: estrategias de caché ---
self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  // Solo manejar peticiones del mismo origen
  if (url.origin !== self.location.origin) return;

  // --- API (/api/*): red primero; sin conexión -> JSON de aviso (no se cachean respuestas de sesión) ---
  if (url.pathname.startsWith('/api/')) {
    event.respondWith(
      fetch(request).catch(() => {
        if (request.method === 'GET') {
          return new Response(
            JSON.stringify({ error: 'sin_conexion', message: 'Estás sin conexión a internet.' }),
            { status: 503, headers: { 'Content-Type': 'application/json' } }
          );
        }
        throw new Error('Sin conexión');
      })
    );
    return;
  }

  // --- Navegación (HTML): red primero; sin conexión -> index.html en caché ---
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(() => caches.match(OFFLINE_URL))
    );
    return;
  }

  // --- Recursos estáticos (CSS, JS, imágenes, fuentes): caché primero, luego red ---
  event.respondWith(
    caches.match(request).then((cached) => {
      if (cached) return cached;
      return fetch(request).then((response) => {
        if (response.ok && request.method === 'GET') {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, copy));
        }
        return response;
      });
    })
  );
});