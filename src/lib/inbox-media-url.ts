/** Ruta de las URLs temporales con las que Meta entrega archivos de WhatsApp (caducan y exigen token). */
export const WHATSAPP_TEMP_MEDIA_PATH = "whatsapp_business/attachments";

export type InboxMediaKind =
  | "expired_whatsapp"
  | "audio"
  | "video"
  | "image"
  | "meta_dynamic"
  | "instagram_link"
  | "file";

const IMAGE_EXT_RE = /\.(jpe?g|png|webp|gif|svg|bmp)$/i;
const VIDEO_EXT_RE = /\.(mp4|webm|mov|3gp|m4v)$/i;
const AUDIO_EXT_RE = /\.(mp3|wav|ogg|m4a|aac|opus)$/i;
const DOCUMENT_EXT_RE = /\.(pdf|docx?|xlsx?|pptx?|txt|csv|zip|rar)$/i;

/**
 * Clasifica una URL dentro de un mensaje del inbox respetando el tipo real del archivo.
 *
 * Orden crítico:
 * 1. Extensiones explícitas de audio/video/documento van ANTES que el dominio: Meta sirve notas de voz
 *    (`cdn.fbsbx.com/.../audioclip-*.ogg` o `.mp4`), videos y PDFs en los mismos dominios que imágenes.
 * 2. `lookaside.fbsbx.com/ig_messaging_cdn/` no trae extensión y Meta entrega ahí fotos, videos o audios,
 *    por lo que se marca como `meta_dynamic` para que el reproductor detecte el tipo real en el cliente.
 */
export function classifyInboxMediaUrl(url: string): InboxMediaKind {
  if (!url) return "file";
  const lower = url.toLowerCase();
  const clean = lower.split("?")[0];

  if (lower.includes(WHATSAPP_TEMP_MEDIA_PATH)) {
    return "expired_whatsapp";
  }

  // Enlaces compartidos de Reels / publicaciones / historias de Instagram
  if (/^https?:\/\/(www\.)?instagram\.com\/(reel|reels|p|tv|stories)\//i.test(url)) {
    return "instagram_link";
  }

  // Notas de voz de Messenger: Meta usa `audioclip-*.ogg` o `audioclip-*.mp4` (solo audio en contenedor mp4).
  if (AUDIO_EXT_RE.test(clean) || lower.includes("/audioclip-")) {
    return "audio";
  }

  if (VIDEO_EXT_RE.test(clean) || /^https?:\/\/video[.-][^/]*fbcdn\.net\//i.test(url)) {
    return "video";
  }

  if (DOCUMENT_EXT_RE.test(clean)) {
    return "file";
  }

  // URLs firmadas sin extensión de Instagram Direct (pueden ser image/*, video/mp4 o audio/mp4).
  if (lower.includes("lookaside.fbsbx.com/ig_messaging_cdn")) {
    return "meta_dynamic";
  }

  if (IMAGE_EXT_RE.test(clean)) {
    return "image";
  }

  // CDN de imágenes de Meta (excluyendo cdn.fbsbx.com que suele servir adjuntos binarios/audio/video)
  if (
    lower.includes("scontent") ||
    lower.includes("fbcdn.net") ||
    lower.includes("cdninstagram.com") ||
    lower.includes("profilepic") ||
    lower.includes("randomuser.me/api/portraits")
  ) {
    return "image";
  }

  if (lower.includes("cdn.fbsbx.com")) {
    return "meta_dynamic";
  }

  return "file";
}

export function isMetaCdnMediaUrl(url: string): boolean {
  const lower = url.toLowerCase();
  return (
    lower.includes("lookaside.fbsbx.com") ||
    lower.includes("cdn.fbsbx.com") ||
    lower.includes("fbcdn.net") ||
    lower.includes("cdninstagram.com")
  );
}

export function getMediaFilenameFromUrl(url: string): string {
  try {
    const pathname = new URL(url).pathname;
    const segments = pathname.split("/").filter(Boolean);
    const last = segments[segments.length - 1];
    return last ? decodeURIComponent(last) : "Archivo adjunto";
  } catch {
    return "Archivo adjunto";
  }
}

export function describeInstagramLink(url: string): string {
  const lower = url.toLowerCase();
  if (lower.includes("/reel/") || lower.includes("/reels/")) return "Reel compartido en Instagram";
  if (lower.includes("/stories/")) return "Historia compartida en Instagram";
  return "Publicación compartida en Instagram";
}

/** Traduce marcadores técnicos guardados en mensajes antiguos a texto claro para el asesor. */
const LEGACY_PLACEHOLDER_LABELS: Record<string, string> = {
  "[TEMPLATE]": "Publicación o tarjeta compartida en Instagram (Meta no envió enlace directo)",
  "[Mensaje multimedia]": "Archivo multimedia (Meta no entregó el enlace directo)",
  "[Mensaje interactivo]": "Mensaje interactivo o reacción",
  "[AUDIO]": "Nota de voz sin enlace disponible",
  "[VIDEO]": "Video sin enlace disponible",
  "[IMAGE]": "Imagen sin enlace disponible",
  "[IG_REEL]": "Reel de Instagram sin enlace disponible",
  "[SHARE]": "Contenido compartido sin enlace disponible",
};

export function describeLegacyPlaceholder(text: string): string | null {
  return LEGACY_PLACEHOLDER_LABELS[text.trim()] ?? null;
}

/**
 * Resume un texto de mensaje para la lista de chats: reemplaza URLs crudas de medios
 * (como `https://lookaside.fbsbx.com/...`) por etiquetas cortas legibles.
 */
export function formatMessagePreview(raw: string): string {
  const trimmed = (raw || "").trim();
  if (!trimmed) return "";

  const prefixMatch = trimmed.match(/^(Tú:\s*)/i);
  const prefix = prefixMatch ? prefixMatch[1] : "";
  const content = prefix ? trimmed.slice(prefix.length).trim() : trimmed;

  const legacy = describeLegacyPlaceholder(content);
  if (legacy) return `${prefix}${legacy}`;

  const urls = content.match(/https?:\/\/[^\s]+/g);
  if (!urls || urls.length === 0) return trimmed;

  const textOnly = content.replace(/https?:\/\/[^\s]+/g, "").replace(/\s+/g, " ").trim();
  if (textOnly) return `${prefix}${textOnly}`;

  const kind = classifyInboxMediaUrl(urls[0]);
  const labelByKind: Record<InboxMediaKind, string> = {
    expired_whatsapp: "Archivo multimedia",
    audio: "Nota de voz",
    video: "Video",
    image: "Foto",
    meta_dynamic: "Archivo multimedia",
    instagram_link: describeInstagramLink(urls[0]),
    file: "Archivo adjunto",
  };
  return `${prefix}${labelByKind[kind]}`;
}
