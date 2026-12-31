"use client";

import React from "react";
import { BunkerVoiceOrb } from "./BunkerVoiceOrb";

interface BunkerAssistantFabProps {
  visible: boolean;
  hideOnMobile?: boolean;
  liftAboveBanner?: boolean;
  onClick: () => void;
}

/**
 * Botón flotante estilo Siri con orbe luminoso animado para abrir Bunker Assistant
 * con un toque desde cualquier pantalla del CRM.
 */
export function BunkerAssistantFab({
  visible,
  hideOnMobile = false,
  liftAboveBanner = false,
  onClick,
}: BunkerAssistantFabProps) {
  if (!visible) return null;

  return (
    <div
      className={`${
        hideOnMobile ? "hidden lg:flex" : "flex"
      } fixed right-4 ${
        liftAboveBanner
          ? "bottom-[calc(9.75rem+env(safe-area-inset-bottom))]"
          : "bottom-[calc(4.9rem+env(safe-area-inset-bottom))]"
      } lg:right-6 lg:bottom-6 z-40 transition-all duration-200`}
    >
      <button
        type="button"
        onClick={onClick}
        aria-label="Abrir Bunker Assistant"
        title="Bunker Assistant (voz y texto)"
        className="group relative rounded-full focus:outline-hidden focus-visible:ring-4 focus-visible:ring-emerald-400/50 transition-transform duration-200 hover:scale-108 active:scale-95 cursor-pointer"
      >
        {/* Etiqueta flotante arriba del orbe para que jamás se monte sobre el aviso de instalación PWA */}
        <span className="hidden lg:inline-flex items-center whitespace-nowrap px-3 py-1.5 rounded-full bg-[#061813]/95 backdrop-blur-md text-white text-xs font-bold border border-emerald-400/35 shadow-xl absolute bottom-full right-0 mb-2.5 opacity-0 translate-y-1 group-hover:opacity-100 group-hover:translate-y-0 transition-all duration-200 pointer-events-none">
          Hablar con Bunker Assistant
        </span>

        <BunkerVoiceOrb mode="idle" size="sm" centerIcon="waves" />
      </button>
    </div>
  );
}
