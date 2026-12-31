"use client";

import { useEffect, useState, useMemo } from "react";
import { useActiveClientId } from "@/hooks/useActiveClientId";

export interface ClientOption {
  id: string;
  name: string;
  logoUrl?: string | null;
}

export const CLIENTS_UPDATED_EVENT = "bunker:clients-updated";

// Caché compartida en memoria (60 s) y deduplicación de peticiones en vuelo:
// Sidebar, MobileMoreSheet y la página activa montan este hook a la vez; así hacen 1 sola
// llamada ligera (`/api/clients?summary=1`) en vez de 3–5 consultas con 7 joins cada una.
const CACHE_TTL_MS = 60_000;
let cachedClients: ClientOption[] | null = null;
let cachedAt = 0;
let inflightRequest: Promise<ClientOption[]> | null = null;

function loadClientsSummary(force = false): Promise<ClientOption[]> {
  const now = Date.now();
  if (!force && cachedClients && now - cachedAt < CACHE_TTL_MS) {
    return Promise.resolve(cachedClients);
  }
  if (!force && inflightRequest) {
    return inflightRequest;
  }

  const req = fetch("/api/clients?summary=1")
    .then((res) => res.json())
    .then((json: { success: boolean; clients?: Array<{ id: string; name: string; logoUrl?: string | null }> }) => {
      if (json.success && Array.isArray(json.clients)) {
        cachedClients = json.clients.map((c) => ({
          id: c.id,
          name: c.name,
          logoUrl: c.logoUrl || null,
        }));
        cachedAt = Date.now();
        return cachedClients;
      }
      return cachedClients ?? [];
    })
    .catch(() => cachedClients ?? [])
    .finally(() => {
      if (inflightRequest === req) inflightRequest = null;
    });

  inflightRequest = req;
  return req;
}

/** Notifica a los componentes que la lista de clientes o sus datos cambiaron. */
export function emitClientsUpdated() {
  cachedClients = null;
  cachedAt = 0;
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(CLIENTS_UPDATED_EVENT));
  }
}

interface UseClientOptionsConfig {
  /** Solo para el selector de marcas de la barra lateral: es lo único que debe listar todas las marcas siempre. */
  includeAll?: boolean;
}

/**
 * Lista de clientes (id, nombre y logo) para selectores y formularios.
 * Regla de la app: dentro de una marca NO aparece ninguna otra (ni en filtros, ni en formularios, ni en listas);
 * para ver otra marca se cambia de marca en la barra lateral. Por eso, con una marca activa, la lista tiene solo esa marca.
 */
export function useClientOptions({ includeAll = false }: UseClientOptionsConfig = {}) {
  const [allClients, setClients] = useState<ClientOption[]>(() => cachedClients ?? []);
  const activeClientId = useActiveClientId();

  useEffect(() => {
    let cancelled = false;

    const sync = (force = false) => {
      loadClientsSummary(force).then((list) => {
        if (!cancelled) setClients(list);
      });
    };

    sync(false);

    const handleUpdate = () => sync(true);

    if (typeof window !== "undefined") {
      window.addEventListener(CLIENTS_UPDATED_EVENT, handleUpdate);
    }

    return () => {
      cancelled = true;
      if (typeof window !== "undefined") {
        window.removeEventListener(CLIENTS_UPDATED_EVENT, handleUpdate);
      }
    };
  }, []);

  return useMemo(
    () => (includeAll || !activeClientId ? allClients : allClients.filter((client) => client.id === activeClientId)),
    [allClients, includeAll, activeClientId]
  );
}
