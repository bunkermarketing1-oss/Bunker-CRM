const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;

// Meses fijos en lugar de dividir Intl.DateTimeFormat: en iOS Safari "es-CO" ya incluye "de"
// ("29 de dic") y al dividir por espacios producía "29 de de.".
const SHORT_MONTHS_ES = [
  "ene.",
  "feb.",
  "mar.",
  "abr.",
  "may.",
  "jun.",
  "jul.",
  "ago.",
  "sep.",
  "oct.",
  "nov.",
  "dic.",
] as const;

/**
 * Formato compacto de fecha/hora para la lista de chats (estilo WhatsApp / app móvil):
 * "Ahora", "hace 10 m", "hace 3 h", "Ayer" o "15 de dic.".
 */
export function formatChatListTime(isoString: string, nowMs = Date.now()): string {
  const date = new Date(isoString);
  const timeMs = date.getTime();
  if (Number.isNaN(timeMs)) return "";

  const diffMs = Math.max(0, nowMs - timeMs);
  if (diffMs < MINUTE_MS) return "Ahora";

  const diffMinutes = Math.floor(diffMs / MINUTE_MS);
  if (diffMinutes < 60) return `hace ${diffMinutes} m`;

  const now = new Date(nowMs);
  const isSameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate();

  if (isSameDay) {
    const diffHours = Math.floor(diffMs / HOUR_MS);
    return `hace ${diffHours} h`;
  }

  const yesterday = new Date(nowMs);
  yesterday.setDate(yesterday.getDate() - 1);
  const isYesterday =
    date.getFullYear() === yesterday.getFullYear() &&
    date.getMonth() === yesterday.getMonth() &&
    date.getDate() === yesterday.getDate();

  if (isYesterday) return "Ayer";

  return `${date.getDate()} de ${SHORT_MONTHS_ES[date.getMonth()]}`;
}
