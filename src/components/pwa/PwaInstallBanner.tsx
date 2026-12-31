/* eslint-disable @next/next/no-img-element */
"use client";

import React, { useState } from "react";
import { Download, Smartphone, X } from "lucide-react";
import { usePwaInstall } from "@/hooks/usePwaInstall";
import { PWA_APP_NAME, PWA_ICON_SRC, PWA_PLATFORM, type PwaPlatform } from "@/lib/constants/pwa";
import { PwaInstallGuideModal } from "./PwaInstallGuideModal";

export interface PwaInstallBannerProps {
  visible: boolean;
  platform: PwaPlatform;
  canPromptNative: boolean;
  /** Oculta el banner automático en móvil en pantallas como Inbox donde hay barra de escritura fija abajo. */
  hideOnMobile?: boolean;
  onDismiss: () => void;
  onOpenGuide: () => void;
  onPromptNativeInstall: () => Promise<"accepted" | "dismissed" | "unavailable">;
}

/**
 * Aviso flotante compacto para invitar a instalar Bunker App en Android o iPhone sin estorbar la navegación.
 */
export function PwaInstallBanner({
  visible,
  platform,
  canPromptNative,
  hideOnMobile = false,
  onDismiss,
  onOpenGuide,
  onPromptNativeInstall,
}: PwaInstallBannerProps) {
  const [installing, setInstalling] = useState(false);

  if (!visible) return null;

  const subtitle =
    canPromptNative
      ? "Instálala en tu celular en 1 toque, sin tienda."
      : platform === PWA_PLATFORM.IOS
      ? "Agrégala a tu iPhone en 3 pasos desde Safari o Chrome."
      : "Descárgala en Android o iPhone en segundos.";

  const handlePrimaryClick = async () => {
    if (canPromptNative) {
      setInstalling(true);
      const outcome = await onPromptNativeInstall();
      setInstalling(false);
      if (outcome === "unavailable") {
        onOpenGuide();
      }
      return;
    }
    onOpenGuide();
  };

  return (
    <aside
      aria-label="Instalar Bunker App"
      className={`${
        hideOnMobile ? "hidden lg:flex" : "flex"
      } fixed inset-x-3 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] lg:inset-x-auto lg:right-24 lg:bottom-6 z-30 max-w-md lg:max-w-sm mx-auto lg:mx-0 items-center gap-3 p-3 pr-2.5 rounded-2xl bg-[#073B2E] text-white border border-emerald-400/25 shadow-2xl animate-in fade-in slide-in-from-bottom-3 duration-200`}
    >
      <img
        src={PWA_ICON_SRC}
        alt={PWA_APP_NAME}
        className="w-11 h-11 rounded-xl shadow-md ring-1 ring-white/20 shrink-0"
      />

      <div className="min-w-0 flex-1">
        <p className="text-xs font-extrabold leading-tight truncate">
          Instala {PWA_APP_NAME}
        </p>
        <p className="text-[11px] text-emerald-100/85 leading-snug mt-0.5 line-clamp-2">
          {subtitle}
        </p>
      </div>

      <div className="flex items-center gap-1 shrink-0">
        <button
          type="button"
          disabled={installing}
          onClick={handlePrimaryClick}
          className="px-3 py-1.5 rounded-xl bg-white hover:bg-emerald-50 text-[#073B2E] text-[11px] font-extrabold shadow-xs transition-colors flex items-center gap-1 cursor-pointer disabled:opacity-60"
        >
          <Download className="w-3.5 h-3.5" />
          <span>{canPromptNative ? (installing ? "..." : "Instalar") : "Cómo instalar"}</span>
        </button>

        <button
          type="button"
          onClick={onDismiss}
          aria-label="Cerrar aviso de instalación"
          className="w-7 h-7 rounded-lg text-emerald-100/75 hover:text-white hover:bg-white/10 flex items-center justify-center transition-colors cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </aside>
  );
}

/**
 * Tarjeta compacta para la pantalla de inicio de sesión: permite instalar la app o ver los pasos
 * para Android e iPhone incluso antes de iniciar sesión. Se oculta automáticamente si ya está instalada.
 */
export function LoginPwaInstallCard() {
  const pwa = usePwaInstall();
  const [guideOpen, setGuideOpen] = useState(false);

  if (!pwa.ready || pwa.isStandalone) return null;

  return (
    <>
      <button
        type="button"
        onClick={() => setGuideOpen(true)}
        className="w-full p-3.5 rounded-[22px] bg-white dark:bg-[#121417] border border-[#E2E5EB] dark:border-[#1F242D] hover:border-[#073B2E] dark:hover:border-emerald-500/60 shadow-2xs flex items-center justify-between gap-3 text-left transition-all group cursor-pointer"
      >
        <div className="flex items-center gap-3 min-w-0">
          <img
            src={PWA_ICON_SRC}
            alt={PWA_APP_NAME}
            className="w-10 h-10 rounded-xl shadow-xs shrink-0"
          />
          <div className="min-w-0">
            <p className="text-xs font-extrabold text-[#121417] dark:text-white flex items-center gap-1.5">
              <span>Descarga {PWA_APP_NAME} en tu celular</span>
            </p>
            <p className="text-[11px] text-[#667085] dark:text-[#94A3B8] truncate">
              Guía rápida para Android y iPhone (sin tienda)
            </p>
          </div>
        </div>
        <span className="px-3 py-1.5 rounded-xl bg-[#073B2E] group-hover:bg-[#094D3C] text-white text-[11px] font-bold flex items-center gap-1 shrink-0 transition-colors">
          <Smartphone className="w-3.5 h-3.5" />
          <span>Instalar</span>
        </span>
      </button>

      <PwaInstallGuideModal
        isOpen={guideOpen}
        onClose={() => setGuideOpen(false)}
        platform={pwa.platform}
        isIosInAppBrowser={pwa.isIosInAppBrowser}
        canPromptNative={pwa.canPromptNative}
        onPromptNativeInstall={pwa.promptNativeInstall}
      />
    </>
  );
}
