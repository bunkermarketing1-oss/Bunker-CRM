"use client";

import { useCallback, useState } from "react";
import type { InstagramDiagnosis } from "@/types/integrations";

type DiagnosisResponse = Partial<InstagramDiagnosis> & { success: boolean; error?: string };

/** Pide al servidor el diagnóstico de mensajes de Instagram de una marca; con `fix` además vuelve a suscribir la Página. */
export function useInstagramDiagnosis(clientId: string) {
  const [diagnosis, setDiagnosis] = useState<InstagramDiagnosis | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = useCallback(
    async (fix = false) => {
      setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams({ clientId, ...(fix ? { fix: "1" } : {}) });
        const res = await fetch(`/api/integrations/meta/diagnose?${params.toString()}`);
        const json = (await res.json()) as DiagnosisResponse;
        if (!json.success) {
          setError(json.error || "No se pudo completar el diagnóstico.");
          return;
        }
        setDiagnosis({
          appConfigured: Boolean(json.appConfigured),
          instagramMessagesInCrm: json.instagramMessagesInCrm ?? 0,
          lastInstagramMessageAt: json.lastInstagramMessageAt ?? null,
          accounts: json.accounts ?? [],
          notes: json.notes ?? [],
          recentInstagramWebhooks: json.recentInstagramWebhooks ?? [],
        });
      } catch {
        setError("No se pudo completar el diagnóstico.");
      } finally {
        setLoading(false);
      }
    },
    [clientId]
  );

  return { diagnosis, loading, error, run };
}
