/**
 * Cuando alguien comenta una publicación y se le responde por privado, Meta abre un chat de Messenger/Instagram con
 * un aviso automático ("Facebook creó este chat porque … comentó tu publicación"). Ese chat nace de un comentario y
 * debe verse en la pestaña de comentarios, no mezclado con las conversaciones directas.
 */
const COMMENT_ORIGIN_PATTERNS = [
  /creó este chat porque .* comentó/i,
  /estás respondiendo el comentario/i,
  /created this chat because .* commented/i,
  /you(?:'|’)re replying to a comment/i,
];

export function isCommentOriginText(body: string): boolean {
  return COMMENT_ORIGIN_PATTERNS.some((pattern) => pattern.test(body));
}
