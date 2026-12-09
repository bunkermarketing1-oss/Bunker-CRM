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

/** Pide al servidor traer de Meta las fotos de perfil que faltan de una marca (por tandas). */
export function useLeadAvatars(clientId: string) {
  const [summary, setSummary] = useState<AvatarBackfillSummary | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/integrations/meta/avatars", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clientId }),
      });
      const json = await res.json();
      if (!json.success) {
        setError(json.error || "No se pudieron actualizar las fotos.");
        return;
      }
      setSummary(json as AvatarBackfillSummary);
    } catch {
      setError("No se pudieron actualizar las fotos. Revisa tu conexión.");
    } finally {
      setLoading(false);
    }
  }, [clientId]);

  return { summary, loading, error, run };
}
