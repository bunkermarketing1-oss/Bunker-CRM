import { prisma } from "@/lib/prisma";
import { sendTwilioSms } from "@/lib/integrations/twilio";
import { createChatCompletion, getAiConfig } from "@/lib/integrations/openai";
import { buildAiReplyMessages, sanitizeAiReply } from "@/lib/ai-assistant/prompt";
import { isWithinBusinessHours } from "@/lib/ai-assistant/business-hours";
import { aiReplySkipReason, isAdvisorConsideredOnline } from "@/lib/ai-assistant/reply-guards";
import { firstNameOf } from "@/lib/automations/sms-template";
import { startOfDayInTimeZone } from "@/lib/team-live";
import { ROLES } from "@/lib/roles";
import { parseBusinessHours } from "@/services/ai-assistant.service";
import {
  AI_CHAT_REPLY_MAX_LENGTH,
  AI_CHAT_REPLY_MAX_OUTPUT_TOKENS,
  AI_CONTEXT_MESSAGES,
  AI_REPLY_CAP_WINDOW_MS,
  AI_REPLY_MAX_LENGTH,
  AI_REPLY_MAX_OUTPUT_TOKENS,
  AI_REPLY_SKIP_REASON,
  AI_REPLY_TIMEOUT_MS,
  type AiReplySkipReason,
} from "@/lib/constants/ai-assistant";
import { ACTIVITY_OUTCOME, ACTIVITY_TYPE } from "@/lib/constants/crm";
import { ADVISOR_IDLE_MINUTES } from "@/lib/constants/team";
import {
  MESSAGE_CHANNEL,
  MESSAGE_DIRECTION,
  MESSAGE_GENERATED_BY,
  MESSAGE_STATUS,
  type MessageChannel,
  type MessageGeneratedBy,
} from "@/lib/constants/messaging";
import type { ReplyTarget } from "@/lib/messaging/sms-rules";

export type AiSupportedChannel =
  | typeof MESSAGE_CHANNEL.SMS
  | typeof MESSAGE_CHANNEL.WHATSAPP
  | typeof MESSAGE_CHANNEL.INSTAGRAM
  | typeof MESSAGE_CHANNEL.MESSENGER;

export interface AiReplyDraft {
  body: string;
  generatedBy: MessageGeneratedBy;
  triggerMode: "out_of_hours" | "offline";
}

export interface AiReplyRequest {
  /** E.164 del lead. */
  from: string;
  body: string;
  target: ReplyTarget;
  duplicate: boolean;
  isKeyword: boolean;
  optedOut: boolean;
  now?: Date;
}

export interface OmnichannelAiReplyRequest {
  channel: AiSupportedChannel;
  organizationId: string;
  clientId: string | null;
  leadId: string | null;
  contactId?: string | null;
  recipient: string;
  body: string;
  duplicate?: boolean;
  isKeyword?: boolean;
  optedOut?: boolean;
  ambiguous?: boolean;
  now?: Date;
  sendMessage: (draft: AiReplyDraft) => Promise<boolean>;
}

export type AiReplyOutcome =
  | { replied: true; generatedBy: MessageGeneratedBy; sent: boolean }
  | { replied: false; reason: AiReplySkipReason };

const AI_GENERATED_VALUES = [MESSAGE_GENERATED_BY.AI, MESSAGE_GENERATED_BY.AI_HANDOFF];
const IDLE_MS = ADVISOR_IDLE_MINUTES * 60 * 1000;

const CHANNEL_DISPLAY_LABEL: Record<AiSupportedChannel, string> = {
  [MESSAGE_CHANNEL.SMS]: "SMS",
  [MESSAGE_CHANNEL.WHATSAPP]: "WhatsApp",
  [MESSAGE_CHANNEL.INSTAGRAM]: "Instagram",
  [MESSAGE_CHANNEL.MESSENGER]: "Facebook Messenger",
};

async function loadContext(organizationId: string, clientId: string | null, leadId: string | null, ambiguous: boolean) {
  if (ambiguous || !clientId || !leadId) return null;
  const [assistant, lead] = await Promise.all([
    prisma.clientAiAssistant.findFirst({
      where: { organizationId, clientId, client: { isDeleted: false } },
      select: {
        isEnabled: true,
        timezone: true,
        businessHoursJson: true,
        knowledgeBase: true,
        instructions: true,
        handoffMessage: true,
        maxRepliesPerDay: true,
        client: { select: { name: true } },
      },
    }),
    prisma.lead.findFirst({
      where: { id: leadId, organizationId, isDeleted: false },
      select: { id: true, name: true },
    }),
  ]);
  return { assistant, lead };
}

/**
 * Comprueba si al menos un asesor responsable de esta marca está en línea (en turno activo o
 * con actividad reciente sin haber cerrado turno). Si la marca no tiene usuarios de portal,
 * evalúa a los administradores activos de la organización para no dejarla sin supervisión humana.
 */
export async function hasOnlineAdvisorForClient(
  organizationId: string,
  clientId: string,
  timezone: string,
  now: Date = new Date()
): Promise<boolean> {
  let advisors = await prisma.user.findMany({
    where: {
      isActive: true,
      clientId,
      memberships: { some: { organizationId } },
    },
    select: { id: true },
  });

  if (advisors.length === 0) {
    advisors = await prisma.user.findMany({
      where: {
        isActive: true,
        clientId: null,
        role: ROLES.ADMIN,
        memberships: { some: { organizationId } },
      },
      select: { id: true },
    });
  }

  const userIds = advisors.map((a) => a.id);
  if (userIds.length === 0) return false;

  const dayStart = startOfDayInTimeZone(now, timezone);
  const idleSince = new Date(now.getTime() - IDLE_MS);

  const [attendanceEvents, recentActivities, recentCalls] = await Promise.all([
    prisma.activity.findMany({
      where: {
        userId: { in: userIds },
        type: { in: [ACTIVITY_TYPE.CHECK_IN, ACTIVITY_TYPE.CHECK_OUT] },
        performedAt: { gte: dayStart },
      },
      select: { userId: true, type: true, performedAt: true },
      orderBy: { performedAt: "asc" },
    }),
    prisma.activity.groupBy({
      by: ["userId"],
      where: {
        userId: { in: userIds },
        type: { notIn: [ACTIVITY_TYPE.CHECK_IN, ACTIVITY_TYPE.CHECK_OUT] },
        createdAt: { gte: idleSince },
      },
      _max: { createdAt: true },
    }),
    prisma.call.groupBy({
      by: ["userId"],
      where: {
        organizationId,
        userId: { in: userIds },
        updatedAt: { gte: idleSince },
      },
      _max: { updatedAt: true },
    }),
  ]);

  const lastActivityByUser = new Map<string, Date>();
  for (const row of recentActivities) {
    if (row.userId && row._max.createdAt) {
      lastActivityByUser.set(row.userId, row._max.createdAt);
    }
  }
  for (const row of recentCalls) {
    if (!row.userId || !row._max.updatedAt) continue;
    const prev = lastActivityByUser.get(row.userId);
    if (!prev || row._max.updatedAt > prev) {
      lastActivityByUser.set(row.userId, row._max.updatedAt);
    }
  }

  for (const uid of userIds) {
    const events = attendanceEvents.filter((e) => e.userId === uid);
    const lastEvent = events[events.length - 1];
    const isCheckedIn = lastEvent?.type === ACTIVITY_TYPE.CHECK_IN;
    const isCheckedOut = lastEvent?.type === ACTIVITY_TYPE.CHECK_OUT;
    const lastActivityAt = lastActivityByUser.get(uid) ?? null;

    if (isAdvisorConsideredOnline({ isCheckedIn, isCheckedOut, lastActivityAt, now, idleMs: IDLE_MS })) {
      return true;
    }
  }

  return false;
}

/** Respuestas automáticas (IA o traspaso) que ya recibió esta conversación en la ventana. */
function countRecentAiReplies(
  organizationId: string,
  clientId: string,
  channel: MessageChannel,
  recipient: string,
  now: Date
) {
  return prisma.message.count({
    where: {
      organizationId,
      clientId,
      recipient,
      channel,
      direction: MESSAGE_DIRECTION.OUTBOUND,
      generatedBy: { in: AI_GENERATED_VALUES },
      createdAt: { gte: new Date(now.getTime() - AI_REPLY_CAP_WINDOW_MS) },
    },
  });
}

/** Últimos mensajes con ese contacto, canal y marca, del más antiguo al más reciente. */
async function loadConversation(
  organizationId: string,
  clientId: string,
  channel: MessageChannel,
  recipient: string
) {
  const rows = await prisma.message.findMany({
    where: {
      organizationId,
      clientId,
      recipient,
      channel,
      // Un saliente fallido nunca le llegó al lead: no es parte de la conversación.
      NOT: { direction: MESSAGE_DIRECTION.OUTBOUND, status: MESSAGE_STATUS.FAILED },
    },
    orderBy: { createdAt: "desc" },
    select: { direction: true, body: true },
    take: AI_CONTEXT_MESSAGES,
  });
  return rows.reverse().map((row) => ({ fromLead: row.direction === MESSAGE_DIRECTION.INBOUND, body: row.body }));
}

/**
 * Texto a enviar: la respuesta de la IA (OpenAI o Gemini) o, si no hay clave, falla, tarda más
 * de AI_REPLY_TIMEOUT_MS o devuelve algo vacío, el mensaje de traspaso fijo del cliente.
 */
async function draftReply(input: {
  clientName: string;
  knowledgeBase: string;
  instructions: string;
  handoffMessage: string;
  leadName: string;
  channel: AiSupportedChannel;
  triggerMode: "out_of_hours" | "offline";
  conversation: Awaited<ReturnType<typeof loadConversation>>;
}): Promise<AiReplyDraft> {
  const handoff: AiReplyDraft = {
    body: input.handoffMessage,
    generatedBy: MESSAGE_GENERATED_BY.AI_HANDOFF,
    triggerMode: input.triggerMode,
  };
  const { apiKey, model, provider } = getAiConfig();
  if (!apiKey) return handoff;

  const isSms = input.channel === MESSAGE_CHANNEL.SMS;
  const maxLength = isSms ? AI_REPLY_MAX_LENGTH : AI_CHAT_REPLY_MAX_LENGTH;
  const maxOutputTokens = isSms ? AI_REPLY_MAX_OUTPUT_TOKENS : AI_CHAT_REPLY_MAX_OUTPUT_TOKENS;

  const result = await createChatCompletion({
    apiKey,
    model,
    provider,
    messages: buildAiReplyMessages({
      clientName: input.clientName,
      knowledgeBase: input.knowledgeBase,
      instructions: input.instructions,
      leadFirstName: firstNameOf(input.leadName),
      conversation: input.conversation,
      maxLength,
      channelLabel: CHANNEL_DISPLAY_LABEL[input.channel],
      triggerMode: input.triggerMode,
    }),
    maxOutputTokens,
    timeoutMs: AI_REPLY_TIMEOUT_MS,
  });
  if (result.error) {
    console.error(`Asistente IA (${input.channel}): se envía el mensaje de traspaso.`, result.error);
    return handoff;
  }
  const body = sanitizeAiReply(result.text, maxLength);
  return body ? { body, generatedBy: MESSAGE_GENERATED_BY.AI, triggerMode: input.triggerMode } : handoff;
}

/** Envía y registra la respuesta por SMS: Message (marcado como IA) antes de Twilio, y Activity. */
async function sendSmsReply(target: ReplyTarget, leadId: string, phone: string, draft: AiReplyDraft) {
  const pending = await prisma.message.create({
    data: {
      organizationId: target.organizationId,
      clientId: target.clientId,
      leadId,
      contactId: target.contactId,
      channel: MESSAGE_CHANNEL.SMS,
      direction: MESSAGE_DIRECTION.OUTBOUND,
      recipient: phone,
      body: draft.body,
      status: MESSAGE_STATUS.PENDING,
      generatedBy: draft.generatedBy,
    },
    select: { id: true },
  });
  const result = await sendTwilioSms(phone, draft.body);
  await prisma.message.update({
    where: { id: pending.id },
    data: { status: result.status, providerMsgId: result.providerMsgId, errorMessage: result.errorMessage, isDemo: result.isDemo },
  });

  const sent = result.status === MESSAGE_STATUS.SENT;
  const modeLabel = draft.triggerMode === "offline" ? "sin asesores en línea" : "fuera de horario";
  await prisma.activity.create({
    data: {
      clientId: target.clientId,
      leadId,
      contactId: target.contactId,
      type: ACTIVITY_TYPE.SMS,
      title:
        draft.generatedBy === MESSAGE_GENERATED_BY.AI
          ? `Respuesta automática de IA (${modeLabel})`
          : `Mensaje automático de traspaso a asesor (${modeLabel})`,
      description: draft.body,
      outcome: sent ? ACTIVITY_OUTCOME.COMPLETED : ACTIVITY_OUTCOME.PENDING,
    },
  });
  return sent;
}

/**
 * Motor omnicanal del asistente de IA (WhatsApp, Instagram, Messenger y SMS).
 * Contesta automáticamente cuando el cliente tiene el asistente activo y el mensaje llega:
 * 1) fuera del horario de atención de la marca, o
 * 2) dentro del horario pero con todos los asesores fuera de línea (sin turno activo).
 */
export async function replyToInboundChannelMessageWithAi(
  request: OmnichannelAiReplyRequest
): Promise<AiReplyOutcome> {
  const now = request.now ?? new Date();
  const ambiguous = Boolean(request.ambiguous);
  const context = await loadContext(request.organizationId, request.clientId, request.leadId, ambiguous);
  const assistant = context?.assistant ?? null;
  const lead = context?.lead ?? null;
  const hours = assistant ? parseBusinessHours(assistant.businessHoursJson) : null;
  // Un horario corrupto cuenta como desactivado: sin horario no sabemos cuándo atender.
  const enabled = Boolean(assistant?.isEnabled && hours && assistant.knowledgeBase.trim());

  const withinBusinessHours = enabled && hours ? isWithinBusinessHours(now, assistant!.timezone, hours) : false;

  // Solo consultamos presencia de asesores si el asistente está activo y estamos dentro de horario.
  let hasOnlineAdvisor = true;
  if (enabled && withinBusinessHours && request.clientId) {
    hasOnlineAdvisor = await hasOnlineAdvisorForClient(request.organizationId, request.clientId, assistant!.timezone, now);
  }

  const baseContext = {
    duplicate: Boolean(request.duplicate),
    hasLead: Boolean(lead),
    ambiguous,
    isKeyword: Boolean(request.isKeyword),
    optedOut: Boolean(request.optedOut),
    body: request.body,
    enabled,
    withinBusinessHours,
    hasOnlineAdvisor,
    maxRepliesPerDay: assistant?.maxRepliesPerDay ?? 0,
  };

  // El conteo es una consulta: solo se hace si todo lo demás permite contestar.
  const early = aiReplySkipReason({ ...baseContext, repliesInWindow: 0 }, AI_REPLY_SKIP_REASON);
  if (early) return { replied: false, reason: early };

  const repliesInWindow = await countRecentAiReplies(
    request.organizationId,
    request.clientId!,
    request.channel,
    request.recipient,
    now
  );
  const reason = aiReplySkipReason({ ...baseContext, repliesInWindow }, AI_REPLY_SKIP_REASON);
  if (reason) return { replied: false, reason };

  const triggerMode: "out_of_hours" | "offline" = withinBusinessHours && !hasOnlineAdvisor ? "offline" : "out_of_hours";
  const draft = await draftReply({
    clientName: assistant!.client.name,
    knowledgeBase: assistant!.knowledgeBase,
    instructions: assistant!.instructions ?? "",
    handoffMessage: assistant!.handoffMessage,
    leadName: lead!.name,
    channel: request.channel,
    triggerMode,
    conversation: await loadConversation(request.organizationId, request.clientId!, request.channel, request.recipient),
  });

  const sent = await request.sendMessage(draft);
  return { replied: true, generatedBy: draft.generatedBy, sent };
}

/**
 * Contesta con IA un SMS entrante de un lead si su cliente tiene el asistente activo y llegó
 * fuera del horario de atención o sin asesores en turno.
 */
export async function replyOutOfHoursWithAi(request: AiReplyRequest): Promise<AiReplyOutcome> {
  return replyToInboundChannelMessageWithAi({
    channel: MESSAGE_CHANNEL.SMS,
    organizationId: request.target.organizationId,
    clientId: request.target.clientId,
    leadId: request.target.leadId,
    contactId: request.target.contactId,
    recipient: request.from,
    body: request.body,
    duplicate: request.duplicate,
    isKeyword: request.isKeyword,
    optedOut: request.optedOut,
    ambiguous: request.target.ambiguous,
    now: request.now,
    sendMessage: (draft) => sendSmsReply(request.target, request.target.leadId!, request.from, draft),
  });
}
