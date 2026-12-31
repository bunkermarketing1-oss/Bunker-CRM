const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;

const SHORT_DATE_FORMATTER = new Intl.DateTimeFormat("es-CO", {
  day: "numeric",
  month: "short",
});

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

  const formatted = SHORT_DATE_FORMATTER.format(date).replace(/\.$/, "");
  const parts = formatted.split(" ");
  if (parts.length >= 2) {
    return `${parts[0]} de ${parts[1]}.`;
  }
  return formatted;
}
