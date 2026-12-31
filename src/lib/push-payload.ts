/**
 * Funciones puras para construir payloads de notificaciones Push (mensajes nuevos y alertas
 * de chats sin atender) y helpers de navegador para notificaciones vía Service Worker.
 * Sin imports de Prisma ni React para probar directo con Node.
 */

export interface IncomingMessagePushInput {
  channelLabel: string;
  senderName: string;
  body: string;
  brandName?: string | null;
  clientId?: string | null;
  leadId?: string | null;
}

export interface PushPayloadData {
  title: string;
  body: string;
  url: string;
  tag: string;
  icon: string;
  renotify: boolean;
  badgeCount?: number;
}

const MAX_PUSH_BODY_CHARS = 140;
const ICON_PATH = "/icons/icon-192.png?v=2";

export function truncatePushBody(raw: string): string {
  const clean = raw.replace(/\s+/g, " ").trim();
  if (!clean) return "Envió un archivo o mensaje nuevo.";
  if (clean.length <= MAX_PUSH_BODY_CHARS) return clean;
  return `${clean.slice(0, MAX_PUSH_BODY_CHARS - 1).trimEnd()}…`;
}

export function buildInboxUrl(clientId?: string | null): string {
  return clientId ? `/inbox?clientId=${encodeURIComponent(clientId)}` : "/inbox";
}

export function buildIncomingMessagePushPayload(input: IncomingMessagePushInput): PushPayloadData {
  const brandSuffix = input.brandName ? ` · ${input.brandName}` : "";
  const title = `Nuevo ${input.channelLabel}${brandSuffix}`;
  const sender = input.senderName.trim() || "Cliente";
  const preview = truncatePushBody(input.body);

  return {
    title,
    body: `${sender}: ${preview}`,
    url: buildInboxUrl(input.clientId),
    tag: input.leadId ? `bunker-msg-${input.leadId}` : `bunker-msg-${input.clientId || "org"}`,
    icon: ICON_PATH,
    renotify: true,
  };
}

export function buildUnattendedChatsPushPayload(input: {
  count: number;
  oldestSenderName: string;
  oldestWaitLabel: string;
  brandName?: string | null;
  clientId?: string | null;
}): PushPayloadData {
  const brandSuffix = input.brandName ? ` · ${input.brandName}` : "";
  const title =
    input.count === 1
      ? `⏰ 1 chat sin atender${brandSuffix}`
      : `⏰ ${input.count} chats sin atender${brandSuffix}`;

  return {
    title,
    body: `${input.oldestSenderName} lleva ${input.oldestWaitLabel} esperando respuesta. Toca para atender.`,
    url: buildInboxUrl(input.clientId),
    tag: `bunker-unattended-${input.clientId || "org"}`,
    icon: ICON_PATH,
    renotify: true,
    badgeCount: input.count,
  };
}

/** Convierte una clave pública VAPID base64url al `Uint8Array` requerido por `PushManager.subscribe`. */
export function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

/**
 * Muestra una notificación nativa del sistema operativo desde la app abierta usando
 * `ServiceWorkerRegistration.showNotification` (compatible con Android e iPhone PWA),
 * con respaldo a `new Notification` en escritorio.
 */
export async function showLocalDeviceNotification(payload: {
  title: string;
  body: string;
  url?: string;
  tag?: string;
  icon?: string;
  badgeCount?: number;
}): Promise<boolean> {
  if (typeof window === "undefined" || !("Notification" in window)) return false;
  if (Notification.permission !== "granted") return false;

  const icon = payload.icon || ICON_PATH;
  const tag = payload.tag || "bunker-local-alert";
  const url = payload.url || "/inbox";

  if ("serviceWorker" in navigator) {
    try {
      const reg = await navigator.serviceWorker.ready;
      if (reg && typeof reg.showNotification === "function") {
        await reg.showNotification(payload.title, {
          body: payload.body,
          icon,
          badge: ICON_PATH,
          tag,
          data: { url },
        });
        return true;
      }
    } catch {
      // Fallback a Notification directa en escritorio.
    }
  }

  try {
    new Notification(payload.title, { body: payload.body, icon, tag });
    return true;
  } catch {
    return false;
  }
}
