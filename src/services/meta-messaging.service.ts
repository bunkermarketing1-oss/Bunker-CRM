import { prisma } from "@/lib/prisma";
import { decryptSecret } from "@/lib/crypto";
import {
  sendMetaDirectMessage,
  getMetaSenderProfile,
  listPageConversations,
  type MetaWebhookPayload,
  type MetaMessagingItem,
} from "@/lib/integrations/meta";
import { ACCOUNT_STATUS, ACCOUNT_TYPE } from "@/lib/constants/integrations";
import {
  MESSAGE_CHANNEL,
  MESSAGE_DIRECTION,
  MESSAGE_GENERATED_BY,
  MESSAGE_STATUS,
  type MessageChannel,
  type MessageGeneratedBy,
} from "@/lib/constants/messaging";
import { ACTIVITY_OUTCOME, ACTIVITY_TYPE, LEAD_SOURCE, LEAD_STATUS } from "@/lib/constants/crm";
import { getLeadAvatarUrl } from "@/lib/avatar";
import { isMetaCdnMediaUrl } from "@/lib/inbox-media-url";
import {
  composeMetaMessageBody,
  extractMetaGraphMessageContent,
  extractMetaWebhookContent,
  isMetaPlaceholderBody,
} from "@/lib/meta-attachments";
import { storeInboxMedia } from "@/services/inbox-media.service";
import { replyToInboundChannelMessageWithAi } from "@/services/ai-reply.service";
import { notifyIncomingMessagePush } from "@/services/push-notifications.service";

const META_MEDIA_DOWNLOAD_TIMEOUT_MS = 10_000;
const META_MEDIA_MAX_BYTES = 20 * 1024 * 1024; // 20 MB

/**
 * Descarga un archivo multimedia de los CDN temporales de Meta (`lookaside.fbsbx.com`, `cdn.fbsbx.com`,
 * `fbcdn.net`) y lo sube a nuestro almacenamiento con su extensión real (`.mp4`, `.jpg`, `.ogg`, etc.),
 * para que la bandeja sepa exactamente cómo reproducirlo y no expire con el tiempo.
 */
async function persistMetaMediaUrl(url: string, organizationId: string): Promise<string> {
  if (!isMetaCdnMediaUrl(url)) return url;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), META_MEDIA_DOWNLOAD_TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return url;

    const contentType = (res.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
    // Si Meta devolvió HTML o JSON (por ejemplo un error de firma), no guardarlo como archivo.
    if (!contentType || contentType.startsWith("text/") || contentType.includes("json")) {
      return url;
    }

    const declaredLength = Number(res.headers.get("content-length") || 0);
    if (declaredLength > META_MEDIA_MAX_BYTES) return url;

    const buffer = Buffer.from(await res.arrayBuffer());
    if (buffer.length === 0 || buffer.length > META_MEDIA_MAX_BYTES) return url;

    const storedUrl = await storeInboxMedia({ organizationId, buffer, contentType });
    return storedUrl || url;
  } catch {
    return url;
  } finally {
    clearTimeout(timeout);
  }
}

async function persistMetaMediaUrls(urls: string[], organizationId: string): Promise<string[]> {
  if (urls.length === 0) return [];
  return Promise.all(urls.map((url) => persistMetaMediaUrl(url, organizationId)));
}

function isGenericLeadName(name: unknown): boolean {
  if (!name || typeof name !== "string") return true;
  const lower = name.toLowerCase().trim();
  return (
    lower === "usuario de facebook" ||
    lower === "facebook user" ||
    lower === "cliente messenger" ||
    lower.startsWith("lead messenger") ||
    lower.startsWith("lead instagram")
  );
}

export interface ProcessMessagingResult {
  processed: number;
  skipped: number;
  errors: string[];
}

// Meta identifica un mismo mensaje de Instagram con dos ids distintos: uno en el webhook y otro en la lista de
// conversaciones (y en la respuesta al enviar). Sin esta comprobación cada mensaje quedaba guardado dos veces.
// Solo se considera duplicado si el gemelo llegó por la OTRA vía (los ids de cada vía empiezan distinto): así, si el
// cliente escribe "Hola" tres veces seguidas, se guardan las tres.
const INSTAGRAM_DUPLICATE_WINDOW_MS = 2 * 60 * 1000;
const INSTAGRAM_MEDIA_DUPLICATE_WINDOW_MS = 15 * 1000;
const ID_FAMILY_PREFIX_LENGTH = 4;

async function isDuplicateInstagramMessage(candidate: {
  organizationId: string;
  recipient: string;
  direction: string;
  body: string;
  at: Date;
  providerMsgId: string;
  hasMedia?: boolean;
}): Promise<boolean> {
  const otherFamily = { NOT: { providerMsgId: { startsWith: candidate.providerMsgId.slice(0, ID_FAMILY_PREFIX_LENGTH) } } };

  const exactTwin = await prisma.message.findFirst({
    where: {
      organizationId: candidate.organizationId,
      channel: MESSAGE_CHANNEL.INSTAGRAM,
      recipient: candidate.recipient,
      direction: candidate.direction,
      body: candidate.body,
      createdAt: {
        gte: new Date(candidate.at.getTime() - INSTAGRAM_DUPLICATE_WINDOW_MS),
        lte: new Date(candidate.at.getTime() + INSTAGRAM_DUPLICATE_WINDOW_MS),
      },
      ...otherFamily,
    },
    select: { id: true },
  });
  if (exactTwin) return true;

  // Cuando el webhook ya guardó el archivo en nuestro Storage y la sincronización vuelve a traer el mismo
  // mensaje desde la otra familia de IDs, sus URLs en Storage difieren aunque sean el mismo envío.
  if (candidate.hasMedia) {
    const mediaTwin = await prisma.message.findFirst({
      where: {
        organizationId: candidate.organizationId,
        channel: MESSAGE_CHANNEL.INSTAGRAM,
        recipient: candidate.recipient,
        direction: candidate.direction,
        body: { contains: "http" },
        createdAt: {
          gte: new Date(candidate.at.getTime() - INSTAGRAM_MEDIA_DUPLICATE_WINDOW_MS),
          lte: new Date(candidate.at.getTime() + INSTAGRAM_MEDIA_DUPLICATE_WINDOW_MS),
        },
        ...otherFamily,
      },
      select: { id: true },
    });
    if (mediaTwin) return true;
  }

  return false;
}

/**
 * Normaliza y procesa los eventos entrantes de mensajería directa de Meta
 * (Facebook Messenger e Instagram Direct).
 */
export async function processMetaMessaging(payload: MetaWebhookPayload): Promise<ProcessMessagingResult> {
  const result: ProcessMessagingResult = { processed: 0, skipped: 0, errors: [] };
  const entries = payload.entry || [];

  for (const entry of entries) {
    const messagingItems: MetaMessagingItem[] = entry.messaging || [];
    if (messagingItems.length === 0) continue;

    for (const item of messagingItems) {
      try {
        const handled = await handleSingleMessagingItem(entry.id, item, payload.object);
        if (handled) {
          result.processed++;
        } else {
          result.skipped++;
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Error desconocido";
        console.error("Error al procesar mensaje de Meta:", msg, item);
        result.errors.push(msg);
      }
    }
  }

  return result;
}

/**
 * Procesa un ítem individual de mensajería entrante o eco saliente.
 */
async function handleSingleMessagingItem(
  entryId: string,
  item: MetaMessagingItem,
  payloadObject?: string
): Promise<boolean> {
  const isEcho = Boolean(item.message?.is_echo);
  const mid = item.message?.mid || item.postback?.mid;
  if (!mid) {
    // Eventos de lectura o entrega sin mid de mensaje no se guardan como chat
    return false;
  }

  // Idempotencia: si el mid de Meta ya existe en base de datos, ignorar
  const existingMessage = await prisma.message.findUnique({
    where: { providerMsgId: mid },
    select: { id: true },
  });
  if (existingMessage) {
    return false;
  }

  // Identificar el canal (Instagram Direct vs Facebook Messenger)
  const isInstagram = payloadObject === "instagram";
  const channel: MessageChannel = isInstagram ? MESSAGE_CHANNEL.INSTAGRAM : MESSAGE_CHANNEL.MESSENGER;

  // El identificador del activo oficial (Página de Facebook o Cuenta de Instagram)
  const assetId = isEcho ? item.sender.id : item.recipient.id;
  // El identificador del prospecto o usuario que chatea (PSID o IGSID)
  const leadExternalId = isEcho ? item.recipient.id : item.sender.id;

  if (!leadExternalId || !assetId) {
    return false;
  }

  // Buscar la cuenta conectada activa correspondiente en Bunker CRM
  const connectedAccount = await prisma.connectedAccount.findFirst({
    where: {
      status: ACCOUNT_STATUS.ACTIVE,
      accessTokenEnc: { not: null },
      OR: [
        { externalId: assetId },
        { externalId: entryId },
      ],
    },
    select: {
      id: true,
      organizationId: true,
      clientId: true,
      accountType: true,
      accessTokenEnc: true,
      accountName: true,
      metadataJson: true,
    },
  });

  if (!connectedAccount || !connectedAccount.accessTokenEnc) {
    // El activo no está vinculado o activo en la organización
    return false;
  }

  // Contenido del mensaje (texto, adjuntos múltiples, plantillas, reels e historias) persistiendo CDN temporales
  const extracted = extractMetaWebhookContent(item);
  const resolvedUrls = await persistMetaMediaUrls(extracted.mediaUrls, connectedAccount.organizationId);
  const bodyText = composeMetaMessageBody(extracted, resolvedUrls);

  // 1. Localizar o registrar el Lead (Prospecto) en el CRM para esta conversación
  let lead = await prisma.lead.findFirst({
    where: {
      organizationId: connectedAccount.organizationId,
      externalLeadId: leadExternalId,
    },
    select: { id: true, name: true, clientId: true, avatarUrl: true },
  });

  if (!lead && !isEcho) {
    let senderName: string | null = null;
    let senderAvatar: string | null = null;
    try {
      const pageToken = decryptSecret(connectedAccount.accessTokenEnc);
      const profile = await getMetaSenderProfile(pageToken, leadExternalId, isInstagram);
      if (profile) {
        senderName = profile.name || (profile.first_name ? `${profile.first_name} ${profile.last_name || ""}`.trim() : null) || profile.username || null;
        senderAvatar = profile.profile_pic || null;
      }
    } catch {
      // Fallback seguro
    }

    const defaultName = isInstagram
      ? `Lead Instagram (${leadExternalId.slice(-4)})`
      : `Lead Messenger (${leadExternalId.slice(-4)})`;

    lead = await prisma.lead.create({
      data: {
        organizationId: connectedAccount.organizationId,
        clientId: connectedAccount.clientId,
        name: senderName || defaultName,
        avatarUrl: senderAvatar || getLeadAvatarUrl(senderName || defaultName),
        source: isInstagram ? LEAD_SOURCE.INSTAGRAM_DIRECT : LEAD_SOURCE.FACEBOOK_MESSENGER,
        externalLeadId: leadExternalId,
        status: LEAD_STATUS.NEW,
      },
      select: { id: true, name: true, clientId: true, avatarUrl: true },
    });

    // Registrar en auditoría la creación del prospecto por mensajería
    await prisma.auditLog.create({
      data: {
        organizationId: connectedAccount.organizationId,
        action: "lead_captured_meta_messaging",
        entityType: "Lead",
        entityId: lead.id,
        detailsJson: JSON.stringify({
          channel,
          senderId: leadExternalId,
          assetName: connectedAccount.accountName,
          clientId: connectedAccount.clientId,
        }),
      },
    });
  } else if (
    lead &&
    !isEcho &&
    (isGenericLeadName(lead.name) || !lead.avatarUrl || lead.avatarUrl.includes("randomuser.me"))
  ) {
    try {
      const pageToken = decryptSecret(connectedAccount.accessTokenEnc);
      const profile = await getMetaSenderProfile(pageToken, leadExternalId, isInstagram);
      if (profile) {
        const realName =
          profile.name ||
          (profile.first_name ? `${profile.first_name} ${profile.last_name || ""}`.trim() : null) ||
          (profile.username ? `@${profile.username}` : null);
        const pic = profile.profile_pic;
        const updateData: { name?: string; avatarUrl?: string } = {};
        if (realName && isGenericLeadName(lead.name)) {
          updateData.name = realName;
          lead.name = realName;
        }
        if (pic && (!lead.avatarUrl || lead.avatarUrl.includes("randomuser.me"))) {
          updateData.avatarUrl = pic;
          lead.avatarUrl = pic;
        }
        if (Object.keys(updateData).length > 0) {
          await prisma.lead.update({
            where: { id: lead.id },
            data: updateData,
          });
        }
      }
    } catch {
      // Silencioso
    }
  }

  if (lead && !lead.clientId && connectedAccount.clientId) {
    // Si el prospecto ya existía pero no tenía cliente asignado, asociarlo al cliente del activo
    await prisma.lead.update({
      where: { id: lead.id },
      data: { clientId: connectedAccount.clientId },
    });
    lead.clientId = connectedAccount.clientId;
  }

  const direction = isEcho ? MESSAGE_DIRECTION.OUTBOUND : MESSAGE_DIRECTION.INBOUND;
  if (
    isInstagram &&
    (await isDuplicateInstagramMessage({
      organizationId: connectedAccount.organizationId,
      recipient: leadExternalId,
      direction,
      body: bodyText,
      at: new Date(),
      providerMsgId: mid,
      hasMedia: resolvedUrls.length > 0,
    }))
  ) {
    return false;
  }

  // 2. Registrar el mensaje en la tabla Message
  const effectiveClientId = connectedAccount.clientId || lead?.clientId || null;
  await prisma.message.create({
    data: {
      organizationId: connectedAccount.organizationId,
      clientId: effectiveClientId,
      leadId: lead?.id || null,
      channel,
      direction: isEcho ? MESSAGE_DIRECTION.OUTBOUND : MESSAGE_DIRECTION.INBOUND,
      recipient: leadExternalId,
      body: bodyText,
      providerMsgId: mid,
      status: isEcho ? MESSAGE_STATUS.SENT : MESSAGE_STATUS.DELIVERED,
    },
  });

  // 2b. Notificación push nativa a celulares y navegadores suscritos (solo mensajes entrantes reales)
  if (!isEcho) {
    await notifyIncomingMessagePush({
      organizationId: connectedAccount.organizationId,
      clientId: effectiveClientId,
      channel,
      senderName: lead?.name || leadExternalId,
      body: bodyText,
      leadId: lead?.id || null,
    }).catch(() => {});
  }

  // 3. Asistente IA omnicanal (solo para mensajes entrantes en tiempo real, nunca ecos ni sincronizaciones)
  if (
    !isEcho &&
    lead &&
    effectiveClientId &&
    (channel === MESSAGE_CHANNEL.INSTAGRAM || channel === MESSAGE_CHANNEL.MESSENGER)
  ) {
    const metaChannel: "instagram" | "messenger" =
      channel === MESSAGE_CHANNEL.INSTAGRAM ? "instagram" : "messenger";
    await replyToInboundChannelMessageWithAi({
      channel,
      organizationId: connectedAccount.organizationId,
      clientId: effectiveClientId,
      leadId: lead.id,
      recipient: leadExternalId,
      body: bodyText,
      sendMessage: async (draft) => {
        try {
          await sendMetaOutboundReply({
            organizationId: connectedAccount.organizationId,
            targetClientId: effectiveClientId,
            leadId: lead.id,
            recipient: leadExternalId,
            channel: metaChannel,
            body: draft.body,
            generatedBy: draft.generatedBy,
          });
          await prisma.activity.create({
            data: {
              clientId: effectiveClientId,
              leadId: lead.id,
              type: isInstagram ? ACTIVITY_TYPE.INSTAGRAM : ACTIVITY_TYPE.MESSENGER,
              title:
                draft.generatedBy === MESSAGE_GENERATED_BY.AI
                  ? `${isInstagram ? "Instagram" : "Messenger"} · Respuesta automática de IA`
                  : `${isInstagram ? "Instagram" : "Messenger"} · Mensaje automático de traspaso`,
              description: draft.body,
              outcome: ACTIVITY_OUTCOME.COMPLETED,
            },
          });
          return true;
        } catch (err) {
          console.error(`Asistente IA (${metaChannel}) no pudo enviar la respuesta:`, err);
          return false;
        }
      },
    }).catch((err) => {
      console.error(`Asistente IA (${metaChannel}) falló sin afectar el webhook:`, err);
    });
  }

  return true;
}

export interface SendOutboundParams {
  organizationId: string;
  senderUserId?: string;
  targetClientId?: string | null;
  leadId?: string | null;
  recipient: string;
  channel: "messenger" | "instagram";
  body?: string;
  imageUrl?: string | null;
  generatedBy?: MessageGeneratedBy | null;
}

/**
 * Envía una respuesta por Meta (Facebook Messenger o Instagram Direct)
 * a través de la Graph API oficial y la guarda en la base de datos.
 */
export async function sendMetaOutboundReply(params: SendOutboundParams) {
  const { organizationId, targetClientId, leadId, recipient, channel, body, imageUrl, generatedBy } = params;

  const isInstagram = channel === "instagram";
  const accountType = isInstagram ? ACCOUNT_TYPE.INSTAGRAM_BUSINESS : ACCOUNT_TYPE.FACEBOOK_PAGE;

  let effectiveClientId = targetClientId;
  if (!effectiveClientId && leadId) {
    const lead = await prisma.lead.findUnique({ where: { id: leadId }, select: { clientId: true } });
    if (lead?.clientId) effectiveClientId = lead.clientId;
  }

  // Buscar todas las cuentas activas del canal (Facebook Page o Instagram) asociadas a la empresa
  let candidateAccounts = await prisma.connectedAccount.findMany({
    where: {
      organizationId,
      status: ACCOUNT_STATUS.ACTIVE,
      accessTokenEnc: { not: null },
      accountType,
      ...(effectiveClientId ? { clientId: effectiveClientId } : {}),
    },
    select: { id: true, accessTokenEnc: true, clientId: true, accountName: true, externalId: true },
  });

  // Si no se encontró filtrada por effectiveClientId, intentar cualquier cuenta activa del canal en la organización
  if (candidateAccounts.length === 0) {
    candidateAccounts = await prisma.connectedAccount.findMany({
      where: {
        organizationId,
        status: ACCOUNT_STATUS.ACTIVE,
        accessTokenEnc: { not: null },
        accountType,
      },
      select: { id: true, accessTokenEnc: true, clientId: true, accountName: true, externalId: true },
    });
  }

  if (candidateAccounts.length === 0) {
    throw new Error(
      `No se encontró una ${
        isInstagram ? "cuenta de Instagram" : "página de Facebook"
      } activa conectada para enviar la respuesta.`
    );
  }

  // Si hay más de una cuenta candidata, priorizar la que mejor coincida con el nombre de la empresa
  if (candidateAccounts.length > 1 && effectiveClientId) {
    const client = await prisma.client.findUnique({
      where: { id: effectiveClientId },
      select: { name: true },
    });
    if (client?.name) {
      const targetName = client.name.toLowerCase().trim();
      candidateAccounts.sort((a, b) => {
        const nameA = (a.accountName || "").toLowerCase().trim();
        const nameB = (b.accountName || "").toLowerCase().trim();
        const matchA = nameA === targetName ? 2 : (nameA.includes(targetName) || targetName.includes(nameA)) ? 1 : 0;
        const matchB = nameB === targetName ? 2 : (nameB.includes(targetName) || targetName.includes(nameB)) ? 1 : 0;
        return matchB - matchA;
      });
    }
  }

  // Enviar a través de la cuenta seleccionada con reintento automático si el PSID pertenece a otra página.
  // En Meta, cada página de Facebook tiene identificadores de usuario (PSID) propios. Si una empresa
  // tiene varias páginas y la primera falla con (#100 No matching user), intentamos automáticamente con la siguiente.
  let sendResult: { message_id: string; recipient_id: string } | null = null;
  let successfulAccount = candidateAccounts[0];
  let lastError: unknown = null;

  for (const account of candidateAccounts) {
    if (!account.accessTokenEnc) continue;
    try {
      const token = decryptSecret(account.accessTokenEnc);
      sendResult = await sendMetaDirectMessage(token, recipient, body, imageUrl || undefined);
      successfulAccount = account;
      break;
    } catch (err) {
      lastError = err;
      const errMsg = err instanceof Error ? err.message : String(err);
      const isUserNotFound =
        errMsg.includes("(#100)") ||
        errMsg.includes("No se encontró al usuario") ||
        errMsg.includes("No matching user") ||
        errMsg.includes("2018001");

      if (isUserNotFound && candidateAccounts.length > 1) {
        console.warn(
          `[META_REPLY] El destinatario ${recipient} no corresponde a la página "${account.accountName}". Probando siguiente página conectada...`
        );
        continue;
      }
      throw err;
    }
  }

  if (!sendResult) {
    throw (
      lastError ||
      new Error(
        `No se pudo enviar el mensaje por ${
          isInstagram ? "Instagram" : "Facebook Messenger"
        }. Verifique que el usuario mantenga una conversación activa.`
      )
    );
  }

  const messageBody = body && imageUrl
    ? `${body}\n${imageUrl}`
    : (imageUrl || body || "[Archivo adjunto]");

  // Si la sincronización llegó antes y ya guardó este mensaje (con el sentido equivocado), se corrige en vez de fallar.
  const outboundData = {
    organizationId,
    clientId: targetClientId || successfulAccount.clientId || null,
    leadId: leadId || null,
    channel: isInstagram ? MESSAGE_CHANNEL.INSTAGRAM : MESSAGE_CHANNEL.MESSENGER,
    direction: MESSAGE_DIRECTION.OUTBOUND,
    recipient,
    body: messageBody,
    providerMsgId: sendResult.message_id,
    status: MESSAGE_STATUS.SENT,
    generatedBy: generatedBy || null,
  };
  const savedMessage = await prisma.message.upsert({
    where: { providerMsgId: sendResult.message_id },
    create: outboundData,
    update: {
      direction: MESSAGE_DIRECTION.OUTBOUND,
      status: MESSAGE_STATUS.SENT,
      leadId: leadId || undefined,
      ...(generatedBy ? { generatedBy } : {}),
    },
  });

  return savedMessage;
}

/**
 * Sincroniza conversaciones históricas y recientes de una página de Facebook conectada
 * hacia la base de datos (Inbox y Leads).
 */
export async function syncConnectedPageConversations(connectedAccountId: string) {
  const account = await prisma.connectedAccount.findUnique({
    where: { id: connectedAccountId },
    select: {
      id: true,
      organizationId: true,
      clientId: true,
      externalId: true,
      accountType: true,
      accessTokenEnc: true,
      accountName: true,
      metadataJson: true,
    },
  });

  if (
    !account ||
    (account.accountType !== ACCOUNT_TYPE.FACEBOOK_PAGE &&
      account.accountType !== ACCOUNT_TYPE.INSTAGRAM_BUSINESS) ||
    !account.accessTokenEnc ||
    !account.externalId
  ) {
    return { synced: 0, messages: 0 };
  }

  let pageToken: string;
  try {
    pageToken = decryptSecret(account.accessTokenEnc);
  } catch (err) {
    console.error(`[SYNC_PAGE] No se pudo descifrar el token de la cuenta ${account.id}:`, err);
    return { synced: 0, messages: 0 };
  }

  const isInstagram = account.accountType === ACCOUNT_TYPE.INSTAGRAM_BUSINESS;
  let targetAssetId = account.externalId;
  if (isInstagram && account.metadataJson) {
    try {
      const parsedMeta = JSON.parse(account.metadataJson);
      if (parsedMeta.pageId) targetAssetId = parsedMeta.pageId;
    } catch {
      // Fallback
    }
  }

  let convs = await listPageConversations(targetAssetId, pageToken, 25, isInstagram ? "instagram" : "messenger");
  if (isInstagram && convs.length === 0 && targetAssetId !== account.externalId) {
    const fallbackConvs = await listPageConversations(account.externalId, pageToken, 25, "instagram");
    if (fallbackConvs.length > 0) convs = fallbackConvs;
  }

  let importedMsgs = 0;
  for (const conv of convs) {
    // Si la cuenta es de Instagram pero la conversación no tiene participantes de IG y tiene senders de Messenger, omitir
    if (isInstagram && !conv.participants?.data && conv.senders?.data) {
      continue;
    }
    // Determinar remitente (buscar en participants para Instagram, senders para Messenger, o en mensajes entrantes)
    let customerId: string | undefined;
    let customerName: string | undefined;

    if (isInstagram && conv.participants?.data) {
      const part = conv.participants.data.find((p) => p.id !== account.externalId && p.id !== targetAssetId);
      if (part) {
        customerId = part.id;
        customerName = part.username ? `@${part.username}` : part.name;
      }
    }

    if (!customerId && conv.senders?.data) {
      const sender = conv.senders.data.find((s) => s.id !== account.externalId && s.id !== targetAssetId);
      if (sender) {
        customerId = sender.id;
        customerName = sender.name;
      }
    }

    if (!customerId || customerId.startsWith("t_")) {
      const inboundMsg = (conv.messages?.data || []).find(
        (m) => m.from?.id && m.from.id !== account.externalId && m.from.id !== targetAssetId
      );
      if (inboundMsg?.from?.id) {
        customerId = inboundMsg.from.id;
        if (!customerName) {
          customerName = inboundMsg.from.name || (inboundMsg.from.username ? `@${inboundMsg.from.username}` : undefined);
        }
      }
    }

    if (!customerId) customerId = conv.id;
    const customer = { id: customerId, name: customerName || (isInstagram ? "Cliente Instagram" : "Cliente Messenger") };

    let lead = await prisma.lead.findFirst({
      where: {
        organizationId: account.organizationId,
        externalLeadId: customer.id,
      },
      select: { id: true, name: true, clientId: true, avatarUrl: true },
    });

    let realName = customer.name;
    let profilePic: string | null = null;

    // Consultar el perfil de Meta si el nombre es genérico o si aún no tenemos su foto real de perfil
    const needsAvatar = !lead?.avatarUrl || lead.avatarUrl.includes("randomuser.me");
    const shouldFetchProfile = isGenericLeadName(realName) || (lead && isGenericLeadName(lead.name)) || needsAvatar;
    if (shouldFetchProfile) {
      try {
        const profile = await getMetaSenderProfile(pageToken, customer.id, isInstagram);
        if (profile) {
          const profileName =
            profile.name ||
            (profile.first_name ? `${profile.first_name} ${profile.last_name || ""}`.trim() : null) ||
            (profile.username ? `@${profile.username}` : null);
          if (profileName) realName = profileName;
          if (profile.profile_pic) {
            profilePic = await persistMetaMediaUrl(profile.profile_pic, account.organizationId);
          }
        }
      } catch {
        // Fallback
      }
    }

    if (!lead) {
      const finalName = !isGenericLeadName(realName) ? realName : (isInstagram ? "Cliente Instagram" : "Cliente Messenger");
      try {
        lead = await prisma.lead.create({
          data: {
            organizationId: account.organizationId,
            clientId: account.clientId,
            name: finalName,
            avatarUrl: profilePic || getLeadAvatarUrl(finalName),
            source: isInstagram ? LEAD_SOURCE.INSTAGRAM_DIRECT : LEAD_SOURCE.FACEBOOK_MESSENGER,
            externalLeadId: customer.id,
            status: LEAD_STATUS.CONTACTED,
          },
          select: { id: true, name: true, clientId: true, avatarUrl: true },
        });
      } catch {
        lead = await prisma.lead.findFirst({
          where: {
            organizationId: account.organizationId,
            externalLeadId: customer.id,
          },
          select: { id: true, name: true, clientId: true, avatarUrl: true },
        });
      }
    } else {
      const updateData: { name?: string; avatarUrl?: string; clientId?: string } = {};
      if (realName && isGenericLeadName(lead.name) && !isGenericLeadName(realName)) {
        updateData.name = realName;
        lead.name = realName;
      }
      if (profilePic && (!lead.avatarUrl || lead.avatarUrl.includes("randomuser.me"))) {
        updateData.avatarUrl = profilePic;
        lead.avatarUrl = profilePic;
      }
      if (account.clientId && lead.clientId !== account.clientId) {
        updateData.clientId = account.clientId;
        lead.clientId = account.clientId;
      }
      if (Object.keys(updateData).length > 0) {
        await prisma.lead.update({
          where: { id: lead.id },
          data: updateData,
        });
      }
    }

    const messages = conv.messages?.data || [];
    for (const msg of messages) {
      if (!msg.message && !msg.id) continue;
      const existing = await prisma.message.findUnique({ where: { providerMsgId: msg.id } });
      if (existing) {
        const updateMsgData: { clientId?: string; leadId?: string; body?: string } = {};
        if (!existing.clientId && account.clientId) {
          updateMsgData.clientId = account.clientId;
          updateMsgData.leadId = lead.id;
        }
        // Reparar mensajes existentes que antes quedaron como "[Mensaje multimedia]"/"[TEMPLATE]"
        // o que aún apuntan a URLs temporales del CDN de Meta en vez de nuestro almacenamiento.
        const needsRepair = isMetaPlaceholderBody(existing.body) || isMetaCdnMediaUrl(existing.body);
        if (needsRepair) {
          const extracted = extractMetaGraphMessageContent(msg);
          const resolvedUrls = await persistMetaMediaUrls(extracted.mediaUrls, account.organizationId);
          const repairedBody = composeMetaMessageBody(extracted, resolvedUrls);
          const upgradedFromPlaceholder = isMetaPlaceholderBody(existing.body) && !isMetaPlaceholderBody(repairedBody);
          const upgradedToPermanentStorage =
            isMetaCdnMediaUrl(existing.body) && !isMetaCdnMediaUrl(repairedBody) && resolvedUrls.length > 0;
          if (upgradedFromPlaceholder || upgradedToPermanentStorage) {
            updateMsgData.body = repairedBody;
          }
        }
        if (Object.keys(updateMsgData).length > 0) {
          await prisma.message.update({
            where: { id: existing.id },
            data: updateMsgData,
          });
        }
      } else {
        const extracted = extractMetaGraphMessageContent(msg);
        const resolvedUrls = await persistMetaMediaUrls(extracted.mediaUrls, account.organizationId);
        const inboundBody = composeMetaMessageBody(extracted, resolvedUrls);

        // En Instagram el id con el que Meta firma los mensajes de la marca no siempre coincide con el id de la cuenta
        // conectada. Si ya sabemos quién es el cliente, todo mensaje que no sea suyo lo mandó la marca.
        const customerKnown = Boolean(customer.id) && customer.id !== conv.id && !customer.id.startsWith("t_");
        const sentByBrand =
          msg.from?.id === account.externalId ||
          (customerKnown && Boolean(msg.from?.id) && msg.from!.id !== customer.id) ||
          (Boolean(msg.from?.name && account.accountName) && msg.from!.name!.toLowerCase() === account.accountName!.toLowerCase());
        const syncedDirection = sentByBrand ? MESSAGE_DIRECTION.OUTBOUND : MESSAGE_DIRECTION.INBOUND;
        if (
          isInstagram &&
          (await isDuplicateInstagramMessage({
            organizationId: account.organizationId,
            recipient: customer.id,
            direction: syncedDirection,
            body: inboundBody,
            at: new Date(msg.created_time),
            providerMsgId: msg.id,
            hasMedia: resolvedUrls.length > 0,
          }))
        ) {
          continue;
        }

        await prisma.message.create({
          data: {
            organizationId: account.organizationId,
            clientId: account.clientId,
            leadId: lead.id,
            channel: isInstagram ? MESSAGE_CHANNEL.INSTAGRAM : MESSAGE_CHANNEL.MESSENGER,
            direction: syncedDirection,
            recipient: customer.id,
            body: inboundBody,
            providerMsgId: msg.id,
            status: MESSAGE_STATUS.DELIVERED,
            createdAt: new Date(msg.created_time),
          },
        });
        importedMsgs++;
      }
    }
  }

  try {
    await prisma.connectedAccount.update({
      where: { id: connectedAccountId },
      data: { lastSyncAt: new Date() },
    });
  } catch {
    // Non-fatal
  }

  return { synced: convs.length, messages: importedMsgs };
}

export const INSTAGRAM_WEBHOOK_TRACE_ACTION = "instagram_webhook_received";

/**
 * Deja constancia en la auditoría de cada aviso de Instagram recibido (sin el texto de los mensajes): cuántos venían,
 * de qué remitentes y si se guardaron. Es la prueba para distinguir "Meta no lo envió" de "el CRM lo rechazó".
 */
export async function recordInstagramWebhookTrace(payload: MetaWebhookPayload, outcome: ProcessMessagingResult) {
  for (const entry of payload.entry || []) {
    const account = await prisma.connectedAccount.findFirst({
      where: { externalId: entry.id, accountType: ACCOUNT_TYPE.INSTAGRAM_BUSINESS },
      select: { id: true, organizationId: true, clientId: true, accountName: true },
    });
    if (!account) {
      console.warn("Webhook de Instagram de una cuenta que no está conectada en el CRM", { entryId: entry.id });
      continue;
    }
    await prisma.auditLog.create({
      data: {
        organizationId: account.organizationId,
        action: INSTAGRAM_WEBHOOK_TRACE_ACTION,
        entityType: "ConnectedAccount",
        entityId: account.id,
        detailsJson: JSON.stringify({
          account: account.accountName,
          clientId: account.clientId,
          items: (entry.messaging || []).map((item) => ({
            sender: item.sender?.id,
            isEcho: Boolean(item.message?.is_echo),
            hasMessage: Boolean(item.message?.mid),
          })),
          processed: outcome.processed,
          skipped: outcome.skipped,
          errors: outcome.errors,
        }),
      },
    });
  }
}
