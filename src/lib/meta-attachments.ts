import type { MetaConversationMessageItem, MetaMessagingItem } from "@/lib/integrations/meta";

export interface ExtractedMetaMessage {
  textLines: string[];
  mediaUrls: string[];
  fallbackLabel: string;
}

function pushUnique(target: string[], value?: string | null) {
  const trimmed = value?.trim();
  if (trimmed && !target.includes(trimmed)) {
    target.push(trimmed);
  }
}

function isUrl(value?: string | null): value is string {
  return Boolean(value && /^https?:\/\/[^\s]+$/i.test(value.trim()));
}

/**
 * Extrae texto, enlaces de medios y tarjetas de un evento entrante de webhook de Meta
 * (Instagram Direct y Facebook Messenger), cubriendo adjuntos múltiples, plantillas,
 * Reels compartidos y respuestas/menciones a historias.
 */
export function extractMetaWebhookContent(item: MetaMessagingItem): ExtractedMetaMessage {
  const textLines: string[] = [];
  const mediaUrls: string[] = [];

  pushUnique(textLines, item.message?.text);
  pushUnique(textLines, item.postback?.title);
  if (!item.postback?.title) {
    pushUnique(textLines, item.postback?.payload);
  }

  // Respuesta o mención a una historia de Instagram
  const replyStoryUrl = item.message?.reply_to?.story?.url;
  if (isUrl(replyStoryUrl)) {
    pushUnique(textLines, "Respondió a una historia:");
    pushUnique(mediaUrls, replyStoryUrl);
  }

  const attachments = item.message?.attachments || [];
  let firstType: string | null = null;

  for (const att of attachments) {
    if (!firstType && att.type) firstType = att.type;
    const payload = att.payload;
    if (!payload) continue;

    if (payload.title) {
      pushUnique(textLines, payload.title);
    }
    if (isUrl(payload.url)) {
      pushUnique(mediaUrls, payload.url);
    }

    // Plantillas genéricas (posts, productos o tarjetas compartidas en Instagram/Messenger)
    const elements = payload.generic?.elements || payload.elements || [];
    for (const el of elements) {
      if (el.title) pushUnique(textLines, el.title);
      if (el.subtitle) pushUnique(textLines, el.subtitle);
      if (isUrl(el.image_url)) pushUnique(mediaUrls, el.image_url);
      if (isUrl(el.default_action?.url)) pushUnique(mediaUrls, el.default_action.url);
    }
  }

  const fallbackLabel = firstType ? `[${firstType.toUpperCase()}]` : "[Mensaje interactivo]";
  return { textLines, mediaUrls, fallbackLabel };
}

/**
 * Extrae texto y medios de un mensaje sincronizado por Graph API (`/{page}/conversations`),
 * cubriendo imágenes, videos (`video_data`), archivos (`file_url`), stickers, historias y shares.
 */
export function extractMetaGraphMessageContent(msg: MetaConversationMessageItem): ExtractedMetaMessage {
  const textLines: string[] = [];
  const mediaUrls: string[] = [];

  pushUnique(textLines, msg.message);

  // Adjuntos directos (imágenes, videos, audios, documentos y plantillas genéricas)
  const attachments = msg.attachments?.data || [];
  for (const att of attachments) {
    if (isUrl(att.video_data?.url)) {
      pushUnique(mediaUrls, att.video_data.url);
    } else if (isUrl(att.image_data?.url)) {
      pushUnique(mediaUrls, att.image_data.url);
    } else if (isUrl(att.file_url)) {
      pushUnique(mediaUrls, att.file_url);
    }

    if (att.generic_template) {
      const tpl = att.generic_template;
      if (tpl.title) pushUnique(textLines, tpl.title);
      if (tpl.subtitle && tpl.subtitle !== tpl.title) pushUnique(textLines, tpl.subtitle);
      if (isUrl(tpl.media_url)) pushUnique(mediaUrls, tpl.media_url);
      if (isUrl(tpl.image_url)) pushUnique(mediaUrls, tpl.image_url);
      for (const cta of tpl.cta || []) {
        if (isUrl(cta.url)) pushUnique(mediaUrls, cta.url);
      }
    }
  }

  // Stickers de Messenger
  if (isUrl(msg.sticker)) {
    pushUnique(mediaUrls, msg.sticker);
  }

  // Historias de Instagram (respuesta o mención)
  const storyLink = msg.story?.reply_to?.link || msg.story?.mention?.link;
  if (isUrl(storyLink)) {
    if (textLines.length === 0) {
      pushUnique(textLines, msg.story?.mention?.link ? "Mencionó tu historia:" : "Respondió a una historia:");
    }
    pushUnique(mediaUrls, storyLink);
  }

  // Contenido compartido (Reels, enlaces, tarjetas de anuncios Click-to-Messenger)
  const shares = msg.shares?.data || [];
  for (const share of shares) {
    if (share.name) pushUnique(textLines, share.name);
    if (share.description && share.description !== share.name) {
      pushUnique(textLines, share.description);
    }
    if (isUrl(share.link)) {
      pushUnique(mediaUrls, share.link);
    }
  }

  return { textLines, mediaUrls, fallbackLabel: "[Mensaje multimedia]" };
}

const REPAIRABLE_PLACEHOLDERS = new Set([
  "[Mensaje multimedia]",
  "[TEMPLATE]",
  "[Mensaje interactivo]",
  "[IMAGE]",
  "[VIDEO]",
  "[AUDIO]",
  "[IG_REEL]",
  "[SHARE]",
]);

export function isMetaPlaceholderBody(body?: string | null): boolean {
  return Boolean(body && REPAIRABLE_PLACEHOLDERS.has(body.trim()));
}

/** Une líneas de texto y URLs finales en el cuerpo que se guarda en `Message.body`. */
export function composeMetaMessageBody(extracted: ExtractedMetaMessage, resolvedUrls: string[]): string {
  const parts = [...extracted.textLines, ...resolvedUrls].filter(Boolean);
  if (parts.length > 0) return parts.join("\n");
  return extracted.fallbackLabel;
}
