"use client";

import { useCallback, useEffect, useState } from "react";
import {
  PWA_DISMISS_TTL_MS,
  PWA_PLATFORM,
  PWA_STORAGE_KEY,
  type PwaPlatform,
} from "@/lib/constants/pwa";

interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
  prompt(): Promise<void>;
}

interface NavigatorWithStandalone extends Navigator {
  standalone?: boolean;
}

export interface UsePwaInstallResult {
  /** `false` hasta montar en el navegador para evitar diferencias de hidratación SSR/CSR. */
  ready: boolean;
  /** `true` si la app ya está abierta como PWA instalada (pantalla completa). */
  isStandalone: boolean;
  platform: PwaPlatform;
  /** `true` si el usuario está en iPhone/iPad pero dentro de Chrome, WhatsApp, Instagram, etc. (no Safari). */
  isIosNonSafari: boolean;
  /** `true` si el navegador (Android Chrome/Edge o escritorio) permite instalar en 1 toque. */
  canPromptNative: boolean;
  /** `true` si el usuario cerró el aviso flotante en los últimos 7 días. */
  isDismissed: boolean;
  /** `true` cuando el aviso flotante debe mostrarse automáticamente. */
  shouldShowBanner: boolean;
  /** `true` justo después de aceptar la instalación nativa en esta sesión. */
  justInstalled: boolean;
  dismiss: () => void;
  promptNativeInstall: () => Promise<"accepted" | "dismissed" | "unavailable">;
}

function detectPlatform(): { platform: PwaPlatform; isIosNonSafari: boolean } {
  if (typeof navigator === "undefined") {
    return { platform: PWA_PLATFORM.DESKTOP, isIosNonSafari: false };
  }

  const ua = navigator.userAgent || "";
  const isIpadOsDesktopUa =
    navigator.platform === "MacIntel" && typeof navigator.maxTouchPoints === "number" && navigator.maxTouchPoints > 1;
  const isIos = /iPhone|iPad|iPod/i.test(ua) || isIpadOsDesktopUa;

  if (isIos) {
    // En iOS solo Safari permite "Agregar a pantalla de inicio"; Chrome/Firefox/Edge/in-app browsers no.
    const isNonSafari = /CriOS|FxiOS|EdgiOS|OPiOS|FBAN|FBAV|Instagram|WhatsApp|Line\//i.test(ua);
    return { platform: PWA_PLATFORM.IOS, isIosNonSafari: isNonSafari };
  }

  if (/Android/i.test(ua)) {
    return { platform: PWA_PLATFORM.ANDROID, isIosNonSafari: false };
  }

  return { platform: PWA_PLATFORM.DESKTOP, isIosNonSafari: false };
}

function checkIsStandalone(): boolean {
  if (typeof window === "undefined") return false;
  const nav = navigator as NavigatorWithStandalone;
  if (nav.standalone === true) return true;
  if (typeof window.matchMedia === "function" && window.matchMedia("(display-mode: standalone)").matches) {
    return true;
  }
  return false;
}

function checkIsDismissed(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const raw = window.localStorage.getItem(PWA_STORAGE_KEY.DISMISSED_AT);
    if (!raw) return false;
    const ts = Number(raw);
    if (!Number.isFinite(ts)) return false;
    return Date.now() - ts < PWA_DISMISS_TTL_MS;
  } catch {
    return false;
  }
}

/**
 * Detecta si la app ya está instalada, captura el evento nativo de instalación en Android/Chrome
 * y gestiona el descarte temporal del aviso flotante.
 */
export function usePwaInstall(): UsePwaInstallResult {
  const [ready, setReady] = useState(false);
  const [isStandalone, setIsStandalone] = useState(false);
  const [platform, setPlatform] = useState<PwaPlatform>(PWA_PLATFORM.DESKTOP);
  const [isIosNonSafari, setIsIosNonSafari] = useState(false);
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isDismissed, setIsDismissed] = useState(false);
  const [justInstalled, setJustInstalled] = useState(false);

  useEffect(() => {
    const detected = detectPlatform();
    setPlatform(detected.platform);
    setIsIosNonSafari(detected.isIosNonSafari);
    setIsStandalone(checkIsStandalone());
    setIsDismissed(checkIsDismissed());
    setReady(true);

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setDeferredPrompt(null);
      setIsStandalone(true);
      setJustInstalled(true);
    };

    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    window.addEventListener("appinstalled", handleAppInstalled);

    return () => {
      window.removeEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
      window.removeEventListener("appinstalled", handleAppInstalled);
    };
  }, []);

  const dismiss = useCallback(() => {
    setIsDismissed(true);
    try {
      window.localStorage.setItem(PWA_STORAGE_KEY.DISMISSED_AT, String(Date.now()));
    } catch {
      // Ignorar si el navegador restringe localStorage (modo privado estricto).
    }
  }, []);

  const promptNativeInstall = useCallback(async (): Promise<"accepted" | "dismissed" | "unavailable"> => {
    if (!deferredPrompt) return "unavailable";
    try {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      setDeferredPrompt(null);
      if (choice.outcome === "accepted") {
        setJustInstalled(true);
        return "accepted";
      }
      return "dismissed";
    } catch {
      setDeferredPrompt(null);
      return "unavailable";
    }
  }, [deferredPrompt]);

  const canPromptNative = Boolean(deferredPrompt);
  const shouldShowBanner = ready && !isStandalone && !isDismissed;

  return {
    ready,
    isStandalone,
    platform,
    isIosNonSafari,
    canPromptNative,
    isDismissed,
    shouldShowBanner,
    justInstalled,
    dismiss,
    promptNativeInstall,
  };
}
