"use client";

import { useCallback, useState } from "react";

export interface AvatarBackfillSummary {
  checked: number;
  updated: number;
  withoutPhoto: number;
  failed: number;
  firstError: string | null;
  remaining: number;
}

const MAX_ROUNDS = 150;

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
      for (let round = 0; round < MAX_ROUNDS; round++) {
        const res = await fetch("/api/integrations/meta/avatars", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ clientId }),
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
        // Si la tanda no guardó ninguna foto y todo falló, repetir no ayuda: se avisa el motivo.
        if (batch.remaining === 0 || batch.checked === 0 || (batch.updated === 0 && batch.failed === batch.checked)) break;
      }
    } catch {
      setError("No se pudieron actualizar las fotos. Revisa tu conexión.");
    } finally {
      setLoading(false);
    }
  }, [clientId]);

  return { summary, loading, error, run };
}
