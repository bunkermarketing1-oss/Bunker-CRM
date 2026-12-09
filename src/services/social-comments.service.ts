import { prisma } from "@/lib/prisma";
import { decryptSecret } from "@/lib/crypto";
import {
  MetaApiError,
  replyToFacebookComment,
  replyToInstagramComment,
  type MetaWebhookPayload,
} from "@/lib/integrations/meta";
import { parseFacebookCommentEvents, parseInstagramCommentEvents, type CommentNetwork } from "@/lib/instagram-comments";
import { ACCOUNT_STATUS, ACCOUNT_TYPE } from "@/lib/constants/integrations";
import { MESSAGE_CHANNEL, MESSAGE_DIRECTION, MESSAGE_STATUS } from "@/lib/constants/messaging";
import { LEAD_SOURCE, LEAD_STATUS } from "@/lib/constants/crm";
import { getLeadAvatarUrl } from "@/lib/avatar";

export interface ProcessCommentsResult {
  processed: number;
  skipped: number;
  errors: string[];
}

const NETWORK_CONFIG = {
  instagram: {
    accountType: ACCOUNT_TYPE.INSTAGRAM_BUSINESS,
    channel: MESSAGE_CHANNEL.INSTAGRAM_COMMENT,
    leadSource: LEAD_SOURCE.INSTAGRAM_DIRECT,
    leadNamePrefix: "Lead Instagram",
  },
  facebook: {
    accountType: ACCOUNT_TYPE.FACEBOOK_PAGE,
    channel: MESSAGE_CHANNEL.FACEBOOK_COMMENT,
    leadSource: LEAD_SOURCE.FACEBOOK_MESSENGER,
    leadNamePrefix: "Lead Facebook",
  },
} as const;

/** Guarda los comentarios de Instagram y de Facebook que Meta avisa por webhook, para verlos y responderlos en la Bandeja. */
export async function processSocialComments(payload: MetaWebhookPayload): Promise<ProcessCommentsResult> {
  const result: ProcessCommentsResult = { processed: 0, skipped: 0, errors: [] };

  const events = [
    ...parseInstagramCommentEvents(payload as Parameters<typeof parseInstagramCommentEvents>[0]),
    ...parseFacebookCommentEvents(payload as Parameters<typeof parseFacebookCommentEvents>[0]),
  ];
  for (const event of events) {
    const config = NETWORK_CONFIG[event.network];
    try {
      // Meta puede reintentar el aviso: el id del comentario evita guardarlo dos veces.
      const existing = await prisma.message.findUnique({ where: { providerMsgId: event.commentId }, select: { id: true } });
      if (existing) {
        result.skipped++;
        continue;
      }

      const account = await prisma.connectedAccount.findFirst({
        where: { externalId: event.accountExternalId, accountType: config.accountType, status: ACCOUNT_STATUS.ACTIVE },
        select: { organizationId: true, clientId: true },
      });
      if (!account) {
        result.skipped++;
        continue;
      }

      const name = event.authorUsername
        ? event.network === "instagram"
          ? `@${event.authorUsername}`
          : event.authorUsername
        : `${config.leadNamePrefix} (${event.authorId.slice(-4)})`;
      let lead = await prisma.lead.findFirst({
        where: { organizationId: account.organizationId, externalLeadId: event.authorId },
        select: { id: true, clientId: true },
      });
      if (!lead) {
        lead = await prisma.lead.create({
          data: {
            organizationId: account.organizationId,
            clientId: account.clientId,
            name,
            avatarUrl: getLeadAvatarUrl(name),
            source: config.leadSource,
            externalLeadId: event.authorId,
            status: LEAD_STATUS.CONTACTED,
          },
          select: { id: true, clientId: true },
        });
      } else if (!lead.clientId && account.clientId) {
        await prisma.lead.update({ where: { id: lead.id }, data: { clientId: account.clientId } });
      }

      await prisma.message.create({
        data: {
          organizationId: account.organizationId,
          clientId: account.clientId || lead.clientId || null,
          leadId: lead.id,
          channel: config.channel,
          direction: MESSAGE_DIRECTION.INBOUND,
          recipient: event.authorId,
          body: event.text,
          providerMsgId: event.commentId,
          status: MESSAGE_STATUS.DELIVERED,
        },
      });
      result.processed++;
    } catch (error) {
      result.errors.push(error instanceof Error ? error.message : "Error desconocido");
    }
  }
  return result;
}

interface SendCommentReplyParams {
  network: CommentNetwork;
  organizationId: string;
  targetClientId: string | null;
  leadId?: string | null;
  recipient: string;
  body: string;
}

/** Traduce el error de Meta a algo que el asesor pueda entender y accionar. */
function describeCommentReplyError(error: unknown): string {
  const raw = error instanceof Error ? error.message : "";
  const code = error instanceof MetaApiError ? error.code : undefined;
  if (code === 10 || code === 200 || /permission/i.test(raw)) {
    return "Meta no deja responder comentarios con esta conexión. Posiblemente falta el permiso de comentarios: reconecta Meta en Conexiones y acepta todos los permisos.";
  }
  if (code === 190) return "La conexión con Meta venció. Reconecta Meta en Conexiones.";
  if (code === 100 || /does not exist|cannot be replied|unsupported/i.test(raw)) {
    return "Ese comentario ya no se puede responder (puede que lo hayan borrado o ya tenga una respuesta limitada).";
  }
  return "No se pudo responder el comentario. Inténtalo de nuevo en un momento.";
}

/** Responde en público al último comentario del cliente y guarda la respuesta en la conversación. */
export async function sendCommentReply(params: SendCommentReplyParams) {
  const { network, organizationId, targetClientId, leadId, recipient, body } = params;
  const config = NETWORK_CONFIG[network];
  if (!body.trim()) throw new Error("Escribe la respuesta al comentario (los comentarios solo admiten texto).");

  const lastComment = await prisma.message.findFirst({
    where: {
      organizationId,
      channel: config.channel,
      direction: MESSAGE_DIRECTION.INBOUND,
      ...(leadId ? { OR: [{ leadId }, { recipient }] } : { recipient }),
      ...(targetClientId ? { clientId: targetClientId } : {}),
    },
    orderBy: { createdAt: "desc" },
    select: { providerMsgId: true, clientId: true },
  });
  if (!lastComment?.providerMsgId) throw new Error("No se encontró el comentario que se quiere responder.");

  const accounts = await prisma.connectedAccount.findMany({
    where: {
      organizationId,
      accountType: config.accountType,
      status: ACCOUNT_STATUS.ACTIVE,
      accessTokenEnc: { not: null },
      ...(lastComment.clientId ? { clientId: lastComment.clientId } : {}),
    },
    select: { accessTokenEnc: true },
  });
  if (accounts.length === 0) throw new Error(
      network === "instagram"
        ? "Esta marca no tiene una cuenta de Instagram conectada para responder."
        : "Esta marca no tiene una Página de Facebook conectada para responder."
    );

  // Si la marca tiene varias cuentas, el comentario pertenece a una sola: se prueba hasta que alguna lo acepte.
  let sent: { id: string } | null = null;
  let lastError: unknown = null;
  for (const account of accounts) {
    try {
      const send = network === "instagram" ? replyToInstagramComment : replyToFacebookComment;
      sent = await send(lastComment.providerMsgId, body.trim(), decryptSecret(account.accessTokenEnc as string));
      break;
    } catch (error) {
      lastError = error;
    }
  }
  if (!sent) {
    console.error(`Error al responder un comentario de ${network}:`, lastError);
    throw new Error(describeCommentReplyError(lastError));
  }

  return prisma.message.create({
    data: {
      organizationId,
      clientId: targetClientId || lastComment.clientId || null,
      leadId: leadId || null,
      channel: config.channel,
      direction: MESSAGE_DIRECTION.OUTBOUND,
      recipient,
      body: body.trim(),
      providerMsgId: sent.id,
      status: MESSAGE_STATUS.SENT,
    },
  });
}
