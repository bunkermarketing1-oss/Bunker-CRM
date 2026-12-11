"use client";

import { usePolling } from "@/hooks/usePolling";
import { useCallback, useEffect, useRef, useState } from "react";
import type { DashboardData, DashboardResponse } from "@/types/dashboard";

const DASHBOARD_REFRESH_MS = 60_000;

export function useDashboard(clientId?: string | null) {
  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async (isSilent = false) => {
    if (!isSilent) setLoading(true);
    setError(null);
    try {
      const query = clientId && clientId !== "all" ? `?clientId=${encodeURIComponent(clientId)}` : "";
      const res = await fetch(`/api/dashboard${query}`);
      const json = await res.json();
      if (json.success) setDashboard(json as DashboardResponse);
      else setError(json.error);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Error de red");
    } finally {
      if (!isSilent) setLoading(false);
    }
  }, [clientId]);

  // Cada 60 s y solo con la pestaña a la vista: a 15 s y siempre, el Inicio consultaba la base sin parar.
  // `usePolling` ejecuta la tarea al montar: la primera carga la hace `refresh()` con su indicador de "cargando", y
  // el sondeo se salta esa primera ejecución para no pedir los datos dos veces.
  const skipFirstPoll = useRef(true);
  const silentRefresh = useCallback(() => {
    if (skipFirstPoll.current) {
      skipFirstPoll.current = false;
      return;
    }
    return refresh(true);
  }, [refresh]);
  useEffect(() => {
    skipFirstPoll.current = true;
    refresh();
  }, [refresh]);
  usePolling(silentRefresh, DASHBOARD_REFRESH_MS);

  return { dashboard, loading, error, refresh };
}
