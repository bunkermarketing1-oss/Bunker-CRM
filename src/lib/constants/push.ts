/**
 * Constantes para notificaciones push nativas (Web Push VAPID) y alertas locales.
 */

export const PUSH_ICON_URL = "/icons/icon-192.png?v=2";

/** Sujeto de contacto requerido por el protocolo VAPID (Apple Push y Google FCM). */
export const DEFAULT_VAPID_SUBJECT = "mailto:soporte@bunkeragency.com";

/** Tiempo mínimo entre recordatorios push de chats sin atender al mismo dispositivo (evita spam). */
export const UNATTENDED_PUSH_COOLDOWN_MS = 15 * 60 * 1000;

/** Tiempo máximo por envío push hacia Apple/Google antes de abortar. */
export const WEB_PUSH_TIMEOUT_MS = 8_000;

export const PUSH_TAG = {
  NEW_MESSAGE: "bunker-new-message",
  UNATTENDED_CHATS: "bunker-unattended-chats",
  TEST: "bunker-push-test",
} as const;

export const PUSH_CHANNEL_LABEL: Record<string, string> = {
  whatsapp: "WhatsApp",
  instagram: "Instagram",
  messenger: "Messenger",
  sms: "SMS",
};
