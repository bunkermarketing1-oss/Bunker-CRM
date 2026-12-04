import { SESSION_MARKER_COOKIE_NAME } from "@/lib/constants/auth";

const REFRESH_ENDPOINT = "/api/auth/refresh";
const AUTH_PREFIX = "/api/auth/";
const PROACTIVE_REFRESH_MS = 40 * 60 * 1000;
const RELOAD_GUARD_KEY = "bunker:session-reload";

function hasRenewableSession(): boolean {
  return document.cookie.split("; ").some((cookie) => cookie.startsWith(`${SESSION_MARKER_COOKIE_NAME}=`));
}

function apiPathOf(input: RequestInfo | URL): string | null {
  const raw = typeof input === "string" ? input : input instanceof URL ? input.href : null;
  if (!raw) return null; // un Request ya trae su cuerpo consumido: no se reintenta
  const url = new URL(raw, window.location.origin);
  return url.origin === window.location.origin && url.pathname.startsWith("/api/") ? url.pathname : null;
}

/**
 * El acceso dura una hora. Esto lo renueva sin que la persona lo note: si una petición a la API vuelve con 401 y el
 * navegador tiene una sesión renovable, pide un acceso nuevo una sola vez (aunque fallen varias a la vez) y repite la
 * petición. También lo renueva por su cuenta cada 40 minutos y al volver a la pestaña. Si la renovación ya no es
 * posible (30 días, o se cerró sesión en otro lado), recarga una vez para que el servidor la mande a iniciar sesión.
 */
export function installSessionRefresh(): () => void {
  const originalFetch = window.fetch.bind(window);
  let inFlight: Promise<boolean> | null = null;
  let lastRefreshAt = Date.now();

  const refresh = (): Promise<boolean> => {
    if (!inFlight) {
      inFlight = originalFetch(REFRESH_ENDPOINT, { method: "POST", credentials: "include" })
        .then((res) => {
          if (res.ok) lastRefreshAt = Date.now();
          return res.ok;
        })
        .catch(() => false)
        .finally(() => {
          inFlight = null;
        });
    }
    return inFlight;
  };

  const reloadOnce = () => {
    try {
      if (sessionStorage.getItem(RELOAD_GUARD_KEY)) return;
      sessionStorage.setItem(RELOAD_GUARD_KEY, "1");
    } catch {
      return;
    }
    window.location.reload();
  };

  window.fetch = async (input, init) => {
    const res = await originalFetch(input, init);
    if (res.status !== 401 || !hasRenewableSession()) return res;
    const path = apiPathOf(input);
    if (!path || path.startsWith(AUTH_PREFIX)) return res;

    if (await refresh()) return originalFetch(input, init);
    reloadOnce();
    return res;
  };

  const proactive = setInterval(() => {
    if (hasRenewableSession()) void refresh();
  }, PROACTIVE_REFRESH_MS);

  const onVisible = () => {
    if (document.visibilityState === "visible" && hasRenewableSession() && Date.now() - lastRefreshAt > PROACTIVE_REFRESH_MS / 2) {
      void refresh();
    }
  };
  document.addEventListener("visibilitychange", onVisible);

  // Una sesión que se mantuvo bien un rato permite otra recarga de rescate más adelante.
  const clearGuard = setTimeout(() => {
    try {
      sessionStorage.removeItem(RELOAD_GUARD_KEY);
    } catch {
      // Sin almacenamiento no hay nada que limpiar.
    }
  }, 60_000);

  return () => {
    window.fetch = originalFetch;
    clearInterval(proactive);
    clearTimeout(clearGuard);
    document.removeEventListener("visibilitychange", onVisible);
  };
}
