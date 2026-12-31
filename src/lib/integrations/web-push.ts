/**
 * Integración de envío Web Push (VAPID) hacia Apple Push (iOS 16.4+ PWA), Google FCM (Android)
 * y navegadores de escritorio. Nunca lanza: devuelve `{ ok, gone, error }`.
 */

import webpush from "web-push";
import { DEFAULT_VAPID_SUBJECT, WEB_PUSH_TIMEOUT_MS } from "@/lib/constants/push";

export interface VapidConfig {
  publicKey: string;
  privateKey: string;
  subject: string;
}

export interface WebPushTarget {
  endpoint: string;
  p256dh: string;
  auth: string;
}

export interface WebPushNotificationPayload {
  title: string;
  body: string;
  url: string;
  tag: string;
  icon?: string;
  renotify?: boolean;
  badgeCount?: number;
}

export interface WebPushSendResult {
  ok: boolean;
  /** `true` si el dispositivo revocó o expiró la suscripción (HTTP 404/410): debe borrarse de BD. */
  gone: boolean;
  error?: string;
}

export function getVapidConfig(): VapidConfig | null {
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim();
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim();
  if (!publicKey || !privateKey) return null;
  const subject = process.env.VAPID_SUBJECT?.trim() || DEFAULT_VAPID_SUBJECT;
  return { publicKey, privateKey, subject };
}

export function isWebPushConfigured(): boolean {
  return getVapidConfig() !== null;
}

export async function sendWebPushNotification(
  target: WebPushTarget,
  payload: WebPushNotificationPayload
): Promise<WebPushSendResult> {
  const vapid = getVapidConfig();
  if (!vapid) {
    return { ok: false, gone: false, error: "Claves VAPID no configuradas en el servidor." };
  }

  try {
    await webpush.sendNotification(
      {
        endpoint: target.endpoint,
        keys: {
          p256dh: target.p256dh,
          auth: target.auth,
        },
      },
      JSON.stringify(payload),
      {
        vapidDetails: {
          subject: vapid.subject,
          publicKey: vapid.publicKey,
          privateKey: vapid.privateKey,
        },
        timeout: WEB_PUSH_TIMEOUT_MS,
        TTL: 3600,
      }
    );
    return { ok: true, gone: false };
  } catch (error) {
    const statusCode =
      typeof error === "object" && error !== null && "statusCode" in error
        ? Number((error as { statusCode?: unknown }).statusCode)
        : 0;
    const gone = statusCode === 404 || statusCode === 410;
    const message = error instanceof Error ? error.message : "Error enviando notificación push.";
    return { ok: false, gone, error: message };
  }
}
