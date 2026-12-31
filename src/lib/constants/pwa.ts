/**
 * Constantes de instalación PWA (aviso flotante y guía paso a paso para Android e iPhone).
 */

export const PWA_PLATFORM = {
  IOS: "ios",
  ANDROID: "android",
  DESKTOP: "desktop",
} as const;

export type PwaPlatform = (typeof PWA_PLATFORM)[keyof typeof PWA_PLATFORM];

export const PWA_STORAGE_KEY = {
  DISMISSED_AT: "bunker_pwa_install_dismissed_at",
} as const;

/** Días que se oculta el aviso flotante tras cerrarlo (el botón en el menú siempre sigue disponible). */
export const PWA_DISMISS_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export const PWA_ICON_SRC = "/icons/icon-192.png?v=2";
export const PWA_APP_NAME = "Bunker App";
export const PWA_PUBLIC_URL = "https://bunkervip.com";
