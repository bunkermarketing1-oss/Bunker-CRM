"use client";

import { useEffect } from "react";

const SW_PATH = "/sw.js";

/** Registra el service worker de la PWA para habilitar la instalación en móvil sin alterar la red. */
export function useRegisterPwa() {
  useEffect(() => {
    if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;
    if (window.location.protocol !== "https:" && window.location.hostname !== "localhost") return;

    navigator.serviceWorker.register(SW_PATH).catch(() => {
      // No crítico: si el navegador bloquea el SW, la app web sigue operando igual.
    });
  }, []);
}
