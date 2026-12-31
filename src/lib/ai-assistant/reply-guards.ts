/**
 * Cuándo el asistente contesta un mensaje entrante (SMS, WhatsApp, Instagram, Messenger).
 * Lógica pura: los motivos llegan como argumento desde `AI_REPLY_SKIP_REASON`
 * (`lib/constants/ai-assistant.ts`) para probarla directo con Node.
 */

import type { AI_REPLY_SKIP_REASON, AiReplySkipReason } from "@/lib/constants/ai-assistant";

export interface AiReplyContext {
  /** El proveedor reintentó un mensaje ya guardado: ya se contestó (o se decidió no hacerlo). */
  duplicate: boolean;
  /** La conversación tiene lead y cliente (no es un número desconocido ni un contacto suelto). */
  hasLead: boolean;
  /** `resolveReplyTarget` no pudo decidir de qué cliente es: nadie le contesta en nombre de otro. */
  ambiguous: boolean;
  /** BAJA/STOP/ALTA/START…: la confirmación la da la ruta (o Twilio), no la IA. */
  isKeyword: boolean;
  optedOut: boolean;
  body: string;
  /** El cliente tiene el asistente activado. */
  enabled: boolean;
  withinBusinessHours: boolean;
  /**
   * Si hay al menos un asesor de la marca en turno/en línea. Si se omite, se asume `true` para
   * conservar la regla clásica (dentro de horario responden los asesores). Si es `false`, la IA
   * cubre la conversación porque todos los asesores están fuera de línea.
   */
  hasOnlineAdvisor?: boolean;
  repliesInWindow: number;
  maxRepliesPerDay: number;
}

const NON_TEXT_PLACEHOLDER_RE =
  /^\[(?:Sticker|Reacción|Archivo multimedia|Mensaje multimedia|Reacción de |Audio|Mensaje de voz|Foto enviada|Video enviado|Imagen recibida)[^\]]*\]$/i;

/** Detecta mensajes que solo traen un placeholder interno sin texto real (stickers, fotos sin texto, etc.). */
export function isNonTextMediaPlaceholder(body: string): boolean {
  const trimmed = body.trim();
  if (!trimmed) return false;
  const withoutUrls = trimmed.replace(/https?:\/\/\S+/g, "").trim();
  if (!withoutUrls) return true;
  return NON_TEXT_PLACEHOLDER_RE.test(withoutUrls);
}

/**
 * Determina si un asesor se considera en línea para responder chats:
 * - Si inició turno (`isCheckedIn`), está en línea.
 * - Si cerró explícitamente su turno (`isCheckedOut`), está fuera de línea aunque haya escrito hace minutos.
 * - Si no registró turno hoy, solo cuenta como en línea si tuvo actividad reciente dentro de `idleMs`.
 */
export function isAdvisorConsideredOnline(input: {
  isCheckedIn: boolean;
  isCheckedOut: boolean;
  lastActivityAt: Date | null;
  now: Date;
  idleMs: number;
}): boolean {
  if (input.isCheckedIn) return true;
  if (input.isCheckedOut) return false;
  if (!input.lastActivityAt) return false;
  return input.now.getTime() - input.lastActivityAt.getTime() <= input.idleMs;
}

/**
 * Motivo para NO contestar, o null si hay que contestar. El orden importa: primero lo que
 * nunca se contesta (reintentos, conversaciones sin dueño claro, bajas) y al final lo que
 * depende de la configuración del cliente y la disponibilidad del equipo.
 */
export function aiReplySkipReason(ctx: AiReplyContext, reasons: typeof AI_REPLY_SKIP_REASON): AiReplySkipReason | null {
  if (ctx.duplicate) return reasons.DUPLICATE;
  if (ctx.ambiguous) return reasons.AMBIGUOUS;
  if (!ctx.hasLead) return reasons.NO_LEAD;
  if (ctx.isKeyword) return reasons.KEYWORD;
  if (ctx.optedOut) return reasons.OPTED_OUT;
  if (!ctx.body.trim()) return reasons.EMPTY_BODY;
  if (isNonTextMediaPlaceholder(ctx.body)) return reasons.MEDIA_ONLY;
  if (!ctx.enabled) return reasons.DISABLED;
  if (ctx.withinBusinessHours && (ctx.hasOnlineAdvisor ?? true)) return reasons.BUSINESS_HOURS;
  if (ctx.repliesInWindow >= ctx.maxRepliesPerDay) return reasons.DAILY_CAP;
  return null;
}
