/**
 * Comentarios de Instagram que Meta avisa por webhook (objeto `instagram`, campo `comments`).
 * Funciones puras: leen el aviso sin tocar la base de datos, para poder probarlas directo.
 */
export interface InstagramCommentEvent {
  /** Cuenta de Instagram a la que le comentaron (`entry.id`). */
  accountExternalId: string;
  commentId: string;
  text: string;
  authorId: string;
  authorUsername: string | null;
  /** Si es una respuesta a otro comentario. */
  parentId: string | null;
}

interface RawCommentChange {
  field?: string;
  value?: {
    id?: string;
    text?: string;
    parent_id?: string;
    from?: { id?: string; username?: string };
  };
}

interface RawEntry {
  id?: string;
  changes?: RawCommentChange[];
}

export function parseInstagramCommentEvents(payload: { object?: string; entry?: RawEntry[] }): InstagramCommentEvent[] {
  if (payload.object !== "instagram") return [];
  const events: InstagramCommentEvent[] = [];
  for (const entry of payload.entry ?? []) {
    if (!entry.id) continue;
    for (const change of entry.changes ?? []) {
      if (change.field !== "comments") continue;
      const value = change.value;
      const authorId = value?.from?.id;
      if (!value?.id || !authorId) continue;
      // Un comentario de la propia cuenta (p. ej. una respuesta enviada desde el CRM) no es un cliente escribiendo.
      if (authorId === entry.id) continue;
      events.push({
        accountExternalId: entry.id,
        commentId: value.id,
        text: (value.text ?? "").trim() || "[Comentario sin texto]",
        authorId,
        authorUsername: value.from?.username ?? null,
        parentId: value.parent_id ?? null,
      });
    }
  }
  return events;
}
