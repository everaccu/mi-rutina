// Guarda los archivos de la app en el teléfono para que abra sin internet.
// Al publicar cambios hay que subir este número (y VERSION_APP en app.js).
// Esto solo guarda los archivos de la app: los entrenamientos viven aparte, en IndexedDB.
const CACHE = 'mi-rutina-v10';
const ARCHIVOS = [
  './', 'index.html', 'estilos.css', 'catalogo.js', 'maquinas.js', 'logica.js', 'datos.js', 'cronometro.js', 'historial.js', 'progreso.js', 'app.js',
  'manifest.webmanifest',
  'iconos/icono-180.png', 'iconos/icono-192.png', 'iconos/icono-512.png'
];

self.addEventListener('install', ev => {
  ev.waitUntil(caches.open(CACHE).then(c => c.addAll(ARCHIVOS.map(a => new Request(a, { cache: 'reload' })))));
});

self.addEventListener('activate', ev => {
  ev.waitUntil((async () => {
    const viejas = (await caches.keys()).filter(n => n.startsWith('mi-rutina-') && n !== CACHE);
    await Promise.all(viejas.map(n => caches.delete(n)));
    await self.clients.claim();
  })());
});

// La versión nueva espera a que el usuario toque «Actualizar».
self.addEventListener('message', ev => { if (ev.data === 'activar') self.skipWaiting(); });

self.addEventListener('fetch', ev => {
  if (ev.request.method !== 'GET' || !ev.request.url.startsWith(self.registration.scope)) return;
  ev.respondWith((async () => {
    const c = await caches.open(CACHE);
    return await c.match(ev.request, { ignoreSearch: true }) ?? fetch(ev.request);
  })());
});
