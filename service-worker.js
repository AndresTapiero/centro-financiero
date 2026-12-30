// index.html se busca siempre en la red; css y js llevan ?v=VERSION, así que cada página carga
// exactamente los archivos con los que se publicó. Sin eso, GitHub Pages deja reutilizar archivos
// 10 minutos y tras publicar se veía la página nueva con estilos y código viejos.
// VERSION la pone ./version.sh; no se edita a mano.
const VERSION = 'f53e2a1f4c';
const CACHE_NAME = `centro-financiero-${VERSION}`;
const CRITICAL_FILES = [
  '/centro-financiero/index.html',
  '/centro-financiero/manifest.json',
  '/centro-financiero/icon-192-v2.png',
  '/centro-financiero/css/tokens.css',
  '/centro-financiero/css/layout.css',
  '/centro-financiero/css/hero.css',
  '/centro-financiero/css/cards.css',
  '/centro-financiero/css/forms.css',
  '/centro-financiero/css/buttons.css',
  '/centro-financiero/css/entries-list.css',
  '/centro-financiero/css/presupuesto.css',
  '/centro-financiero/css/metricas.css'
];
const JS_FILES = [
  '/centro-financiero/js/vendor/supabase-js-2.119.2.js',
  '/centro-financiero/js/constantes.js',
  '/centro-financiero/js/filtros-busqueda.js',
  '/centro-financiero/js/modales.js',
  '/centro-financiero/js/guardado-core.js',
  '/centro-financiero/js/metas.js',
  '/centro-financiero/js/cuentas-carga.js',
  '/centro-financiero/js/balances-formato.js',
  '/centro-financiero/js/movimientos.js',
  '/centro-financiero/js/render-metricas.js',
  '/centro-financiero/js/pendientes-transferencias.js',
  '/centro-financiero/js/movimiento-list-renderer.js',
  '/centro-financiero/js/pendiente-list-renderer.js',
  '/centro-financiero/js/swipe-delete.js',
  '/centro-financiero/js/accesibilidad.js',
  '/centro-financiero/js/respaldo.js',
  '/centro-financiero/js/ajustes.js',
  '/centro-financiero/js/verificacion-sync.js',
  '/centro-financiero/js/offline-sync.js',
  '/centro-financiero/js/prestamos.js',
  '/centro-financiero/js/dolar-fisico.js',
  '/centro-financiero/js/inversiones.js',
  '/centro-financiero/js/bienes.js',
  '/centro-financiero/js/tarjetas.js',
  '/centro-financiero/js/categorias.js',
  '/centro-financiero/js/en-que-se-va.js',
  '/centro-financiero/js/aviso-saldo.js',
  '/centro-financiero/js/bandeja.js',
  '/centro-financiero/js/express-notif.js',
  '/centro-financiero/js/demo-mode.js',
  '/centro-financiero/js/selectores.js',
  '/centro-financiero/js/experiencia.js',
  '/centro-financiero/js/auth-arranque.js'
];
const IMAGENES = ['alcancia', 'cerdito', 'moneda', 'maleta', 'escudo', 'billetes', 'libreta', 'calendario',
  'billetera', 'tarjeta', 'mano', 'planta', 'frasco', 'cohete', 'casa', 'camara']
  .map(n => `/centro-financiero/img/${n}.webp`);
const urlsToCache = [...CRITICAL_FILES, ...JS_FILES, ...IMAGENES]
  .map(u => /\/(css|js)\//.test(u) ? `${u}?v=${VERSION}` : u);
const ESPERA_RED_MS = 4000;

// Install: se descarga todo de la red, sin pasar por la caché del navegador. Si algo falla,
// la instalación falla y sigue la versión anterior completa, que también abre sin internet.
self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(cache => cache.addAll(urlsToCache.map(u => new Request(u, { cache: 'reload' }))))
  );
  self.skipWaiting();
});

// Activate: clean old caches
self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(cacheNames => {
      return Promise.all(
        cacheNames.map(cacheName => {
          if (cacheName !== CACHE_NAME) {
            return caches.delete(cacheName);
          }
        })
      );
    })
  );
  self.clients.claim();
});

// Fetch: css y js con versión salen de la copia; lo demás, de la red y si no hay, de la copia
self.addEventListener('fetch', event => {
  const { request } = event;
  const url = new URL(request.url);

  // Skip non-GET requests
  if (request.method !== 'GET') {
    return;
  }

  // Solo se cachean los archivos de la propia app. Antes se guardaba en la Cache API TODA
  // respuesta GET con status 200, incluidas las de la API de Supabase: los movimientos
  // quedaban almacenados fuera de la sesión y, sin conexión, se servían respuestas viejas
  // como si fueran las actuales. Las peticiones a la API pasan directo a la red.
  if (url.origin !== self.location.origin) {
    return;
  }

  // La dirección incluye la versión: si está guardada, es la correcta y no hace falta la red
  if (url.searchParams.get('v') === VERSION) {
    event.respondWith(caches.match(request).then(c => c || fetch(request, { cache: 'reload' })));
    return;
  }

  // Con señal débil no se espera indefinidamente: a los 4 s se usa la copia guardada, si existe
  const conEspera = caches.match(request).then(async guardado => {
    const alterno = guardado || (request.mode === 'navigate' ? await caches.match('/centro-financiero/index.html') : null);
    if (!alterno) return fetch(request, { cache: 'no-cache' });
    return Promise.race([fetch(request, { cache: 'no-cache' }), new Promise(r => setTimeout(() => r(alterno), ESPERA_RED_MS))]);
  });
  event.respondWith(
    conEspera
      .then(response => {
        // Cache successful responses for offline use
        if (response.status === 200 && response.type !== 'error') {
          const responseToCache = response.clone();
          caches.open(CACHE_NAME).then(cache => {
            cache.put(request, responseToCache);
          });
        }
        return response;
      })
      .catch(() => {
        // Fall back to cache if network fails
        return caches.match(request).then(cached => {
          if (cached) return cached;

          // Offline fallback
          if (request.mode === 'navigate') {
            return caches.match('/centro-financiero/index.html');
          }

          return new Response('Offline - recurso no disponible', {
            status: 503,
            statusText: 'Service Unavailable',
            headers: new Headers({ 'Content-Type': 'text/plain' })
          });
        });
      })
  );
});

// Al tocar una notificación se abre (o enfoca) la app
self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(lista => {
      const abierta = lista.find(c => 'focus' in c);
      return abierta ? abierta.focus() : self.clients.openWindow('./');
    })
  );
});
