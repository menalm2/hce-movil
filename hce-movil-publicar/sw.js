// HCE Móvil sin conexión: guarda los archivos del programa (no los datos de pacientes, que están en IndexedDB).
// Al publicar una versión nueva, cambiar VERSION para que los celulares la descarguen.
const VERSION = 'hce-movil-1.9.3';
const ARCHIVOS = [
	'./', 'index.html', 'app.css', 'manifest.webmanifest',
	'js/app.js', 'js/almacen.js', 'js/formato.js', 'js/pdf.js', 'js/util.js', 'js/reportes.js', 'js/graficos.js', 'js/notificables.js', 'js/his.js', 'js/febriles.js', 'js/paneles.js', 'js/video.js', 'vendor/mp4-muxer.js', 'vendor/qrcode.js', 'formatos/his_cab.png', 'formatos/his_det.png',
	'vendor/jspdf.umd.min.js', 'vendor/jspdf.plugin.autotable.min.js',
	'iconos/icono-192.png', 'iconos/icono-512.png', 'iconos/icono-mascara-512.png', 'iconos/apple-touch-icon.png',
];

self.addEventListener('install', e => {
	e.waitUntil(caches.open(VERSION).then(c => c.addAll(ARCHIVOS.map(a => new Request(a, { cache: 'reload' })))));
});

self.addEventListener('activate', e => {
	e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});

self.addEventListener('message', e => { if (e.data === 'activar') self.skipWaiting(); });

// Primero lo guardado (funciona sin Internet); solo archivos de esta misma dirección
self.addEventListener('fetch', e => {
	const req = e.request;
	if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
	e.respondWith(caches.match(req, { ignoreSearch: true }).then(r => r || fetch(req).catch(() => caches.match('index.html'))));
});
