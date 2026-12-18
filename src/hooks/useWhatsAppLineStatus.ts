"use client";

import { useEffect, useState } from "react";
import type { WhatsAppLineStatus } from "@/types/integrations";

export type WhatsAppLineCheck = { state: "checking" } | { state: "done"; status: WhatsAppLineStatus } | { state: "failed"; error: string };

/** Verifica contra Meta cada línea de WhatsApp vinculada (una consulta por línea al abrir la pantalla). */
export function useWhatsAppLineStatus(accountIds: string[]) {
  const [checks, setChecks] = useState<Record<string, WhatsAppLineCheck>>({});
  const key = accountIds.join(",");

  useEffect(() => {
    let cancelled = false;
    const ids = key ? key.split(",") : [];
    setChecks(Object.fromEntries(ids.map((id) => [id, { state: "checking" } as WhatsAppLineCheck])));
    ids.forEach(async (accountId) => {
      let next: WhatsAppLineCheck;
      try {
        const res = await fetch("/api/integrations/whatsapp/check", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ accountId }),
        });
        const json = await res.json();
        next = json.success ? { state: "done", status: json.status } : { state: "failed", error: json.error || "No se pudo verificar." };
      } catch {
        next = { state: "failed", error: "No se pudo contactar al servidor para verificar la línea." };
      }
      if (!cancelled) setChecks((prev) => ({ ...prev, [accountId]: next }));
    });
    return () => {
      cancelled = true;
    };
  }, [key]);

  return checks;
}
