// Service Worker de Bunker App: habilita instalación PWA y notificaciones Push nativas
// (iPhone iOS 16.4+ PWA, Android Chrome y escritorio) sin cachear respuestas de API ni builds viejos.

const DEFAULT_ICON = "/icons/icon-192.png?v=2";
const DEFAULT_URL = "/inbox";

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("fetch", () => {
  // Dejar pasar siempre a la red para datos en tiempo real del CRM.
});

self.addEventListener("push", (event) => {
  let payload = {};
  if (event.data) {
    try {
      payload = event.data.json();
    } catch {
      payload = { title: "Bunker App", body: event.data.text() };
    }
  }

  const title = typeof payload.title === "string" && payload.title.trim() ? payload.title : "Bunker App";
  const body = typeof payload.body === "string" ? payload.body : "Tienes una nueva alerta en el CRM.";
  const url = typeof payload.url === "string" && payload.url.startsWith("/") ? payload.url : DEFAULT_URL;
  const tag = typeof payload.tag === "string" ? payload.tag : "bunker-alert";
  const renotify = Boolean(payload.renotify);
  const badgeCount = typeof payload.badgeCount === "number" ? payload.badgeCount : undefined;

  const showPromise = self.registration.showNotification(title, {
    body,
    icon: payload.icon || DEFAULT_ICON,
    badge: DEFAULT_ICON,
    tag,
    renotify,
    vibrate: [200, 100, 200],
    data: { url },
  });

  const badgePromise =
    badgeCount !== undefined && self.navigator && typeof self.navigator.setAppBadge === "function"
      ? badgeCount > 0
        ? self.navigator.setAppBadge(badgeCount).catch(() => {})
        : self.navigator.clearAppBadge().catch(() => {})
      : Promise.resolve();

  event.waitUntil(Promise.all([showPromise, badgePromise]));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl =
    (event.notification && event.notification.data && event.notification.data.url) || DEFAULT_URL;

  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((windowClients) => {
      for (const client of windowClients) {
        if ("focus" in client) {
          client.focus();
          if ("navigate" in client && typeof client.navigate === "function") {
            return client.navigate(targetUrl).catch(() => {});
          }
          return;
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    })
  );
});
