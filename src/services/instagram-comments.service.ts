import { prisma } from "@/lib/prisma";
import { decryptSecret } from "@/lib/crypto";
import { MetaApiError, replyToInstagramComment, type MetaWebhookPayload } from "@/lib/integrations/meta";
import { parseInstagramCommentEvents } from "@/lib/instagram-comments";
import { ACCOUNT_STATUS, ACCOUNT_TYPE } from "@/lib/constants/integrations";
import { MESSAGE_CHANNEL, MESSAGE_DIRECTION, MESSAGE_STATUS } from "@/lib/constants/messaging";
import { LEAD_SOURCE, LEAD_STATUS } from "@/lib/constants/crm";
import { getLeadAvatarUrl } from "@/lib/avatar";

export interface ProcessCommentsResult {
  processed: number;
  skipped: number;
  errors: string[];
}

/** Guarda los comentarios de Instagram que Meta avisa por webhook, para verlos y responderlos en la Bandeja. */
export async function processInstagramComments(payload: MetaWebhookPayload): Promise<ProcessCommentsResult> {
  const result: ProcessCommentsResult = { processed: 0, skipped: 0, errors: [] };

  for (const event of parseInstagramCommentEvents(payload as Parameters<typeof parseInstagramCommentEvents>[0])) {
    try {
      // Meta puede reintentar el aviso: el id del comentario evita guardarlo dos veces.
      const existing = await prisma.message.findUnique({ where: { providerMsgId: event.commentId }, select: { id: true } });
      if (existing) {
        result.skipped++;
        continue;
      }

      const account = await prisma.connectedAccount.findFirst({
        where: { externalId: event.accountExternalId, accountType: ACCOUNT_TYPE.INSTAGRAM_BUSINESS, status: ACCOUNT_STATUS.ACTIVE },
        select: { organizationId: true, clientId: true },
      });
      if (!account) {
        result.skipped++;
        continue;
      }

      const name = event.authorUsername ? `@${event.authorUsername}` : `Lead Instagram (${event.authorId.slice(-4)})`;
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
            source: LEAD_SOURCE.INSTAGRAM_DIRECT,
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
          channel: MESSAGE_CHANNEL.INSTAGRAM_COMMENT,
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
  return "No se pudo responder el comentario en Instagram. Inténtalo de nuevo en un momento.";
}

/** Responde en público al último comentario del cliente y guarda la respuesta en la conversación. */
export async function sendInstagramCommentReply(params: SendCommentReplyParams) {
  const { organizationId, targetClientId, leadId, recipient, body } = params;
  if (!body.trim()) throw new Error("Escribe la respuesta al comentario (los comentarios solo admiten texto).");

  const lastComment = await prisma.message.findFirst({
    where: {
      organizationId,
      channel: MESSAGE_CHANNEL.INSTAGRAM_COMMENT,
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
      accountType: ACCOUNT_TYPE.INSTAGRAM_BUSINESS,
      status: ACCOUNT_STATUS.ACTIVE,
      accessTokenEnc: { not: null },
      ...(lastComment.clientId ? { clientId: lastComment.clientId } : {}),
    },
    select: { accessTokenEnc: true },
  });
  if (accounts.length === 0) throw new Error("Esta marca no tiene una cuenta de Instagram conectada para responder.");

  // Si la marca tiene varias cuentas, el comentario pertenece a una sola: se prueba hasta que alguna lo acepte.
  let sent: { id: string } | null = null;
  let lastError: unknown = null;
  for (const account of accounts) {
    try {
      sent = await replyToInstagramComment(lastComment.providerMsgId, body.trim(), decryptSecret(account.accessTokenEnc as string));
      break;
    } catch (error) {
      lastError = error;
    }
  }
  if (!sent) {
    console.error("Error al responder un comentario de Instagram:", lastError);
    throw new Error(describeCommentReplyError(lastError));
  }

  return prisma.message.create({
    data: {
      organizationId,
      clientId: targetClientId || lastComment.clientId || null,
      leadId: leadId || null,
      channel: MESSAGE_CHANNEL.INSTAGRAM_COMMENT,
      direction: MESSAGE_DIRECTION.OUTBOUND,
      recipient,
      body: body.trim(),
      providerMsgId: sent.id,
      status: MESSAGE_STATUS.SENT,
    },
  });
}
