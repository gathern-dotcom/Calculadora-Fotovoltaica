// Service worker: permite abrir las visitas de campo sin señal.
// - Archivos de la app (/_next/static): se guardan la primera vez y se sirven desde el celular.
// - Páginas: se piden a internet y se guarda copia; sin señal se usa la copia.
// - API y Supabase: siempre por internet (la app maneja la falta de señal).
const VERSION = 'campo-v3';
const ESTATICOS = `${VERSION}-estaticos`;
const PAGINAS = `${VERSION}-paginas`;
const SHELL_VISITA = '/visitas/__shell';
const SHELL_HOJA = '/hojas-vida/__shell';

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(PAGINAS).then(c => c.addAll(['/visitas', '/hojas-vida', '/logo-sinergy.webp', '/manifest.webmanifest']).catch(() => null))
  );
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches
      .keys()
      .then(keys => Promise.all(keys.filter(k => !k.startsWith(VERSION)).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Guarda la página y los archivos de la app que necesita (JS y CSS), para que
// pueda arrancar sin señal aunque nunca se haya abierto antes en este celular.
async function guardarPagina(ruta, res) {
  const html = await res.clone().text();
  const paginas = await caches.open(PAGINAS);
  await paginas.put(ruta, res.clone());
  // Cualquier visita sirve de base para abrir otra sin señal
  if (/^\/visitas\/[^/]+$/.test(ruta)) await paginas.put(SHELL_VISITA, res.clone());
  // Igual con las hojas de vida
  if (/^\/hojas-vida\/[^/]+$/.test(ruta)) await paginas.put(SHELL_HOJA, res.clone());
  const recursos = [...new Set(html.match(/\/_next\/static\/[^"'\s)\\]+/g) || [])];
  const estaticos = await caches.open(ESTATICOS);
  await Promise.all(
    recursos.map(async r => {
      if (await estaticos.match(r)) return;
      const resp = await fetch(r).catch(() => null);
      if (resp?.ok) await estaticos.put(r, resp);
    })
  );
}

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) return;
  // Peticiones internas de navegación de Next (RSC): sin señal fallan y Next recarga la página completa
  if (req.headers.get('RSC') === '1' || url.searchParams.has('_rsc')) return;

  if (url.pathname.startsWith('/_next/static/') || /\.(webp|png|svg|ico|woff2?)$/.test(url.pathname)) {
    event.respondWith(
      caches.match(req).then(
        hit =>
          hit ||
          fetch(req).then(res => {
            if (res.ok) {
              const copia = res.clone();
              caches.open(ESTATICOS).then(c => c.put(req, copia));
            }
            return res;
          })
      )
    );
    return;
  }

  const esPagina = req.mode === 'navigate' || (req.headers.get('accept') || '').includes('text/html');
  if (esPagina) {
    event.respondWith(
      fetch(req)
        .then(res => {
          if (res.ok) event.waitUntil(guardarPagina(url.pathname, res.clone()));
          return res;
        })
        .catch(async () => {
          const cache = await caches.open(PAGINAS);
          return (
            (await cache.match(url.pathname)) ||
            (url.pathname.startsWith('/visitas/') ? await cache.match(SHELL_VISITA) : null) ||
            (url.pathname.startsWith('/hojas-vida/') ? await cache.match(SHELL_HOJA) : null) ||
            (url.pathname.startsWith('/hojas-vida') ? await cache.match('/hojas-vida') : null) ||
            (await cache.match('/visitas')) ||
            new Response('<h1>Sin señal</h1><p>Esta página no está guardada en el celular.</p>', {
              status: 503,
              headers: { 'Content-Type': 'text/html; charset=utf-8' }
            })
          );
        })
    );
  }
});
