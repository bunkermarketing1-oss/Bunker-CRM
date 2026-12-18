"use client";

import { useCallback, useState } from "react";
import type { WhatsAppLinesResult } from "@/types/integrations";

/** Busca en Meta los números de WhatsApp que un token puede usar (POST /api/integrations/whatsapp/lines). */
export function useWhatsAppLines() {
  const [searching, setSearching] = useState(false);
  const [result, setResult] = useState<WhatsAppLinesResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const search = useCallback(async (accessToken?: string) => {
    setSearching(true);
    setError(null);
    setResult(null);
    try {
      const res = await fetch("/api/integrations/whatsapp/lines", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ accessToken: accessToken?.trim() || undefined }),
      });
      const json = await res.json();
      if (json.success) {
        setResult({ lines: json.lines, tokenError: json.tokenError, tokenIsPermanent: json.tokenIsPermanent });
      } else {
        setError(json.error || "No se pudieron buscar los números.");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error de red al buscar los números.");
    } finally {
      setSearching(false);
    }
  }, []);

  return { search, searching, result, error };
}
