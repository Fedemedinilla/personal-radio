// Service worker del aviso de la mañana (SPEC §5.1). Solo avisos: no guarda nada en caché ni toca los
// pedidos de la app. Se registra recién cuando ella toca «Activar avisos».

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data?.json() ?? {};
  } catch {
    // Un cuerpo ilegible igual muestra el aviso: iOS corta la suscripción si un push no muestra nada.
  }
  event.waitUntil(
    self.registration.showNotification(data.title || 'Tu radio', {
      body: data.body || 'Ya está el episodio de hoy.',
      icon: '/icons/icon-192.png',
      lang: 'es-AR',
      // Dos avisos del mismo día se reemplazan, no se apilan.
      tag: data.tag || 'episodio',
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const open = windows.find((w) => w.focused) ?? windows[0];
      if (!open) return self.clients.openWindow('/radio');
      // Con la app abierta cambia de pestaña adentro: recargarla cortaría lo que esté sonando.
      open.postMessage({ type: 'open-radio' });
      return open.focus();
    })(),
  );
});
