/**
 * Servicio multi-tenant de notificaciones Push nativas (Web Push VAPID).
 * - Registra/elimina dispositivos por usuario y marca.
 * - Envía push instantáneo al llegar mensajes entrantes (WhatsApp, Instagram, Messenger, SMS).
 * - Envía alertas periódicas de chats sin atender (> 5 min) respetando cooldown y aislamiento por marca.
 */

import type { AuthenticatedUser } from "@/lib/auth";
import { MESSAGE_DIRECTION } from "@/lib/constants/messaging";
import {
  PUSH_CHANNEL_LABEL,
  PUSH_ICON_URL,
  PUSH_TAG,
  UNATTENDED_PUSH_COOLDOWN_MS,
} from "@/lib/constants/push";
import {
  getVapidConfig,
  isWebPushConfigured,
  sendWebPushNotification,
  type WebPushNotificationPayload,
} from "@/lib/integrations/web-push";
import {
  buildIncomingMessagePushPayload,
  buildUnattendedChatsPushPayload,
} from "@/lib/push-payload";
import {
  formatWaitLabel,
  UNATTENDED_AFTER_SECONDS,
  UNATTENDED_GIVE_UP_SECONDS,
} from "@/lib/unattended-chats";
import { prisma } from "@/lib/prisma";
import type { PushSubscribeInput } from "@/lib/validations/push";

export async function getUserPushStatus(user: AuthenticatedUser) {
  const vapid = getVapidConfig();
  const count = await prisma.pushSubscription.count({
    where: { organizationId: user.organizationId, userId: user.id },
  });
  return {
    configured: Boolean(vapid),
    vapidPublicKey: vapid?.publicKey ?? null,
    subscribedDevices: count,
  };
}

export async function upsertPushSubscription(
  user: AuthenticatedUser,
  input: PushSubscribeInput,
  userAgent?: string | null
) {
  // Multi-tenant: un usuario CLIENT solo recibe push de su marca; ADMIN recibe alertas de su organización.
  const effectiveClientId = user.isClientUser ? user.clientId : null;

  const saved = await prisma.pushSubscription.upsert({
    where: { endpoint: input.endpoint },
    create: {
      organizationId: user.organizationId,
      userId: user.id,
      clientId: effectiveClientId,
      endpoint: input.endpoint,
      p256dh: input.keys.p256dh,
      auth: input.keys.auth,
      userAgent: userAgent?.slice(0, 300) ?? null,
    },
    update: {
      organizationId: user.organizationId,
      userId: user.id,
      clientId: effectiveClientId,
      p256dh: input.keys.p256dh,
      auth: input.keys.auth,
      userAgent: userAgent?.slice(0, 300) ?? null,
    },
    select: { id: true, endpoint: true },
  });

  if (input.sendWelcomePush && isWebPushConfigured()) {
    await sendWebPushNotification(
      { endpoint: input.endpoint, p256dh: input.keys.p256dh, auth: input.keys.auth },
      {
        title: "Bunker App · Notificaciones activas",
        body: "Recibirás avisos nativos aquí cuando lleguen mensajes nuevos o chats sin atender.",
        url: effectiveClientId ? `/inbox?clientId=${encodeURIComponent(effectiveClientId)}` : "/inbox",
        tag: PUSH_TAG.TEST,
        icon: PUSH_ICON_URL,
        renotify: true,
      }
    ).catch(() => {});
  }

  return saved;
}

export async function removePushSubscription(user: AuthenticatedUser, endpoint: string) {
  await prisma.pushSubscription.deleteMany({
    where: {
      organizationId: user.organizationId,
      userId: user.id,
      endpoint,
    },
  });
}

async function deliverToSubscriptions(
  subs: Array<{ id: string; endpoint: string; p256dh: string; auth: string }>,
  payload: WebPushNotificationPayload,
  markNotified = false
): Promise<{ sent: number; removed: number }> {
  if (subs.length === 0 || !isWebPushConfigured()) return { sent: 0, removed: 0 };

  const results = await Promise.all(
    subs.map(async (sub) => {
      const res = await sendWebPushNotification(sub, payload);
      return { id: sub.id, ...res };
    })
  );

  const goneIds = results.filter((r) => r.gone).map((r) => r.id);
  const sentIds = results.filter((r) => r.ok).map((r) => r.id);

  if (goneIds.length > 0) {
    await prisma.pushSubscription.deleteMany({ where: { id: { in: goneIds } } }).catch(() => {});
  }
  if (markNotified && sentIds.length > 0) {
    await prisma.pushSubscription
      .updateMany({ where: { id: { in: sentIds } }, data: { lastNotifiedAt: new Date() } })
      .catch(() => {});
  }

  return { sent: sentIds.length, removed: goneIds.length };
}

export async function sendTestPushToUser(user: AuthenticatedUser): Promise<{ sent: number; configured: boolean }> {
  if (!isWebPushConfigured()) {
    return { sent: 0, configured: false };
  }
  const subs = await prisma.pushSubscription.findMany({
    where: { organizationId: user.organizationId, userId: user.id },
    select: { id: true, endpoint: true, p256dh: true, auth: true },
  });
  const targetUrl = user.isClientUser && user.clientId
    ? `/inbox?clientId=${encodeURIComponent(user.clientId)}`
    : "/inbox";
  const { sent } = await deliverToSubscriptions(subs, {
    title: "Bunker App · Prueba de notificación",
    body: "Las notificaciones push nativas están funcionando correctamente en este dispositivo.",
    url: targetUrl,
    tag: PUSH_TAG.TEST,
    icon: PUSH_ICON_URL,
    renotify: true,
  });
  return { sent, configured: true };
}

/**
 * Envía una notificación push nativa a los dispositivos autorizados (asesores/dueños de esa marca
 * y administradores de la organización) cuando entra un mensaje real por cualquier canal.
 * Nunca lanza: un error de push jamás debe interrumpir un webhook de Meta o Twilio.
 */
export async function notifyIncomingMessagePush(params: {
  organizationId: string;
  clientId: string | null;
  channel: string;
  senderName: string;
  body: string;
  leadId?: string | null;
}): Promise<void> {
  if (!isWebPushConfigured()) return;

  try {
    const [subs, client] = await Promise.all([
      prisma.pushSubscription.findMany({
        where: {
          organizationId: params.organizationId,
          // Aislamiento multi-tenant estricto: solo dispositivos de esa marca o admins (clientId = null).
          OR: params.clientId
            ? [{ clientId: params.clientId }, { clientId: null }]
            : [{ clientId: null }],
        },
        select: { id: true, endpoint: true, p256dh: true, auth: true },
      }),
      params.clientId
        ? prisma.client.findUnique({ where: { id: params.clientId }, select: { name: true } })
        : Promise.resolve(null),
    ]);

    if (subs.length === 0) return;

    const payload = buildIncomingMessagePushPayload({
      channelLabel: PUSH_CHANNEL_LABEL[params.channel] || "Mensaje",
      senderName: params.senderName,
      body: params.body,
      brandName: client?.name ?? null,
      clientId: params.clientId,
      leadId: params.leadId,
    });

    await deliverToSubscriptions(subs, payload);
  } catch (error) {
    console.error("[push] Error enviando push de mensaje entrante:", error);
  }
}

/**
 * Barrido programado (cron cada 5 min): detecta chats cuyo último mensaje es entrante y lleva
 * >= 5 minutos sin respuesta (el mismo criterio del relojito saltando) y notifica por Push
 * respetando un enfriamiento de 15 min por dispositivo para no saturar el celular.
 */
export async function notifyUnattendedChatsForAllOrganizations(): Promise<{
  configured: boolean;
  brandsAlerted: number;
  notificationsSent: number;
  subscriptionsCleaned: number;
}> {
  if (!isWebPushConfigured()) {
    return { configured: false, brandsAlerted: 0, notificationsSent: 0, subscriptionsCleaned: 0 };
  }

  const now = Date.now();
  const minCreatedAt = new Date(now - UNATTENDED_GIVE_UP_SECONDS * 1000);
  const maxCreatedAt = new Date(now - UNATTENDED_AFTER_SECONDS * 1000);
  const cooldownCutoff = new Date(now - UNATTENDED_PUSH_COOLDOWN_MS);

  // Solo revisamos organizaciones que efectivamente tienen al menos un dispositivo suscrito y fuera de cooldown.
  const eligibleSubs = await prisma.pushSubscription.findMany({
    where: {
      OR: [{ lastNotifiedAt: null }, { lastNotifiedAt: { lte: cooldownCutoff } }],
    },
    select: { id: true, organizationId: true, clientId: true, endpoint: true, p256dh: true, auth: true },
  });

  if (eligibleSubs.length === 0) {
    return { configured: true, brandsAlerted: 0, notificationsSent: 0, subscriptionsCleaned: 0 };
  }

  const orgIds = Array.from(new Set(eligibleSubs.map((s) => s.organizationId)));

  // Último mensaje por conversación (organizationId + channel + recipient) en la ventana de 72 h.
  const recentMessages = await prisma.message.findMany({
    where: {
      organizationId: { in: orgIds },
      createdAt: { gte: minCreatedAt },
      isDemo: false,
    },
    orderBy: { createdAt: "desc" },
    take: 2000,
    select: {
      organizationId: true,
      clientId: true,
      channel: true,
      recipient: true,
      direction: true,
      createdAt: true,
      lead: { select: { name: true } },
      client: { select: { name: true } },
    },
  });

  // Quedarnos solo con el mensaje más reciente de cada hilo.
  const latestByThread = new Map<string, (typeof recentMessages)[number]>();
  for (const msg of recentMessages) {
    const key = `${msg.organizationId}|${msg.clientId ?? ""}|${msg.channel}|${msg.recipient}`;
    if (!latestByThread.has(key)) {
      latestByThread.set(key, msg);
    }
  }

  // Agrupar hilos cuyo último mensaje es entrante y supera el umbral de 5 minutos, por (organizationId, clientId).
  interface UnattendedBucket {
    organizationId: string;
    clientId: string | null;
    brandName: string | null;
    count: number;
    oldestAt: Date;
    oldestSenderName: string;
  }

  const buckets = new Map<string, UnattendedBucket>();
  for (const msg of Array.from(latestByThread.values())) {
    if (msg.direction !== MESSAGE_DIRECTION.INBOUND) continue;
    if (msg.createdAt > maxCreatedAt) continue;

    const bucketKey = `${msg.organizationId}|${msg.clientId ?? ""}`;
    const senderName = msg.lead?.name || msg.recipient;
    const existing = buckets.get(bucketKey);
    if (!existing) {
      buckets.set(bucketKey, {
        organizationId: msg.organizationId,
        clientId: msg.clientId,
        brandName: msg.client?.name ?? null,
        count: 1,
        oldestAt: msg.createdAt,
        oldestSenderName: senderName,
      });
    } else {
      existing.count += 1;
      if (msg.createdAt < existing.oldestAt) {
        existing.oldestAt = msg.createdAt;
        existing.oldestSenderName = senderName;
      }
    }
  }

  let brandsAlerted = 0;
  let notificationsSent = 0;
  let subscriptionsCleaned = 0;

  for (const bucket of Array.from(buckets.values())) {
    const matchingSubs = eligibleSubs.filter(
      (s) =>
        s.organizationId === bucket.organizationId &&
        (s.clientId === null || (bucket.clientId !== null && s.clientId === bucket.clientId))
    );
    if (matchingSubs.length === 0) continue;

    const waitingSeconds = Math.max(0, Math.floor((now - bucket.oldestAt.getTime()) / 1000));
    const payload = buildUnattendedChatsPushPayload({
      count: bucket.count,
      oldestSenderName: bucket.oldestSenderName,
      oldestWaitLabel: formatWaitLabel(waitingSeconds),
      brandName: bucket.brandName,
      clientId: bucket.clientId,
    });

    const { sent, removed } = await deliverToSubscriptions(matchingSubs, payload, true);
    if (sent > 0) brandsAlerted += 1;
    notificationsSent += sent;
    subscriptionsCleaned += removed;
  }

  return {
    configured: true,
    brandsAlerted,
    notificationsSent,
    subscriptionsCleaned,
  };
}
