// Service worker mínimo para habilitar la instalación PWA sin cachear respuestas de API ni builds viejos.
self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("fetch", () => {
  // Dejar pasar siempre a la red para datos en tiempo real del CRM.
});
