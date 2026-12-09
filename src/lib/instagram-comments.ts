/**
 * Comentarios de Instagram que Meta avisa por webhook (objeto `instagram`, campo `comments`).
 * Funciones puras: leen el aviso sin tocar la base de datos, para poder probarlas directo.
 */
export type CommentNetwork = "instagram" | "facebook";

export interface InstagramCommentEvent {
  network: CommentNetwork;
  /** Cuenta de Instagram o Página de Facebook a la que le comentaron (`entry.id`). */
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
        network: "instagram",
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

interface RawFacebookChange {
  field?: string;
  value?: {
    item?: string;
    verb?: string;
    comment_id?: string;
    parent_id?: string;
    message?: string;
    from?: { id?: string; name?: string };
  };
}

/** Comentarios en publicaciones de una Página de Facebook (objeto `page`, campo `feed`, elemento `comment`). */
export function parseFacebookCommentEvents(payload: {
  object?: string;
  entry?: { id?: string; changes?: RawFacebookChange[] }[];
}): InstagramCommentEvent[] {
  if (payload.object !== "page") return [];
  const events: InstagramCommentEvent[] = [];
  for (const entry of payload.entry ?? []) {
    if (!entry.id) continue;
    for (const change of entry.changes ?? []) {
      const value = change.value;
      // Solo comentarios nuevos: editar, borrar o reaccionar también llegan por `feed`.
      if (change.field !== "feed" || value?.item !== "comment" || value.verb !== "add") continue;
      if (!value.comment_id || !value.from?.id) continue;
      // Un comentario de la propia Página (p. ej. una respuesta enviada desde el CRM) no es un cliente escribiendo.
      if (value.from.id === entry.id) continue;
      events.push({
        network: "facebook",
        accountExternalId: entry.id,
        commentId: value.comment_id,
        text: (value.message ?? "").trim() || "[Comentario sin texto]",
        authorId: value.from.id,
        authorUsername: value.from.name ?? null,
        parentId: value.parent_id && value.parent_id !== value.comment_id ? value.parent_id : null,
      });
    }
  }
  return events;
}
