"use client";

import { useEffect } from "react";

const RELOADED_FLAG = "bunker_reloaded_after_stale_build";
const CHUNK_ERROR_PATTERN = /ChunkLoadError|Loading chunk [\w-]+ failed|Loading CSS chunk/i;

/**
 * Tras publicar una versión nueva, una pestaña que quedó abierta sigue pidiendo archivos de la versión anterior, que ya
 * no existen: la pantalla se queda en blanco o no responde ("ChunkLoadError"). Aquí se detecta ese fallo y se recarga
 * la página una sola vez para traer la versión actual.
 */
export function useReloadOnStaleBuild() {
  useEffect(() => {
    const reloadOnce = (message: string) => {
      if (!CHUNK_ERROR_PATTERN.test(message)) return;
      try {
        if (sessionStorage.getItem(RELOADED_FLAG)) return;
        sessionStorage.setItem(RELOADED_FLAG, String(Date.now()));
      } catch {
        return; // Sin sessionStorage no se puede garantizar una sola recarga: mejor no entrar en bucle.
      }
      window.location.reload();
    };

    const onError = (event: ErrorEvent) => reloadOnce(`${event.error?.name ?? ""} ${event.message ?? ""}`);
    const onRejection = (event: PromiseRejectionEvent) =>
      reloadOnce(`${event.reason?.name ?? ""} ${event.reason?.message ?? ""}`);

    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onRejection);
    // Si la página cargó bien durante un rato, se permite una recarga futura (para el siguiente despliegue).
    const clearFlag = setTimeout(() => {
      try {
        sessionStorage.removeItem(RELOADED_FLAG);
      } catch {
        // Sin almacenamiento no hay nada que limpiar.
      }
    }, 30_000);

    return () => {
      window.removeEventListener("error", onError);
      window.removeEventListener("unhandledrejection", onRejection);
      clearTimeout(clearFlag);
    };
  }, []);
}
