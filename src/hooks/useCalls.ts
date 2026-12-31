"use client";

import { useCallback, useRef, useState } from "react";
import { usePolling } from "@/hooks/usePolling";
import type { CallSummary } from "@/types/voice";

const REFRESH_IDLE_MS = 8_000;
const REFRESH_LIVE_MS = 2_500;

export function useCalls(clientId?: string | null, hasActiveCall = false) {
  const [calls, setCalls] = useState<CallSummary[]>([]);
  const [liveCalls, setLiveCalls] = useState<CallSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const requestRef = useRef(0);

  const refresh = useCallback(async () => {
    const requestId = ++requestRef.current;
    try {
      const clientQuery = clientId && clientId !== "all" ? `?clientId=${encodeURIComponent(clientId)}` : "";
      const res = await fetch(`/api/voice/calls${clientQuery}`, { cache: "no-store" });
      const json = await res.json();
      if (requestId !== requestRef.current) return;
      if (json.success) {
        setCalls(json.calls);
        setLiveCalls(json.liveCalls);
        setError(null);
      } else {
        setError(json.error);
      }
    } catch (err) {
      if (requestId === requestRef.current) {
        setError(err instanceof Error ? err.message : "Error de red");
      }
    } finally {
      if (requestId === requestRef.current) setLoading(false);
    }
  }, [clientId]);

  const interval = hasActiveCall || liveCalls.length > 0 ? REFRESH_LIVE_MS : REFRESH_IDLE_MS;
  // Usa usePolling para pausar el sondeo automáticamente cuando la pestaña está en segundo plano.
  usePolling(refresh, interval, true);

  return { calls, liveCalls, loading, error, refresh };
}
