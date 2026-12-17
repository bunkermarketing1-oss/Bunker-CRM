"use client";

import { useCallback, useState } from "react";

export interface AvatarBackfillSummary {
  checked: number;
  updated: number;
  withoutPhoto: number;
  failed: number;
  firstError: string | null;
  remaining: number;
  nextBefore?: string | null;
}

const MAX_ROUNDS = 150;
/** Tandas seguidas sin ninguna foto nueva tras las cuales se deja de insistir. */
const MAX_EMPTY_ROUNDS = 4;

/** Pide al servidor traer de Meta las fotos de perfil que faltan de una marca (por tandas). */
export function useLeadAvatars(clientId: string) {
  const [summary, setSummary] = useState<AvatarBackfillSummary | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = useCallback(async () => {
    setLoading(true);
    setError(null);
    const total: AvatarBackfillSummary = { checked: 0, updated: 0, withoutPhoto: 0, failed: 0, firstError: null, remaining: 0 };
    try {
      // Sigue por tandas hasta que no queden pendientes, o hasta que una tanda no avance (todo falla o sin foto).
      let before: string | undefined;
      let emptyRounds = 0;
      for (let round = 0; round < MAX_ROUNDS; round++) {
        const res = await fetch("/api/integrations/meta/avatars", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ clientId, before }),
        });
        const json = await res.json();
        if (!json.success) {
          setError(json.error || "No se pudieron actualizar las fotos.");
          break;
        }
        const batch = json as AvatarBackfillSummary;
        total.checked += batch.checked;
        total.updated += batch.updated;
        total.withoutPhoto += batch.withoutPhoto;
        total.failed += batch.failed;
        total.firstError ??= batch.firstError;
        total.remaining = batch.remaining;
        setSummary({ ...total });
        // Las tandas siguen desde el último contacto revisado; se para si no queda nada o varias seguidas no traen fotos.
        before = batch.nextBefore ?? undefined;
        emptyRounds = batch.updated === 0 ? emptyRounds + 1 : 0;
        if (batch.remaining === 0 || batch.checked === 0 || !before || emptyRounds >= MAX_EMPTY_ROUNDS) break;
      }
    } catch {
      setError("No se pudieron actualizar las fotos. Revisa tu conexión.");
    } finally {
      setLoading(false);
    }
  }, [clientId]);

  return { summary, loading, error, run };
}
