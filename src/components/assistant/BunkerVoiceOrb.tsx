"use client";

import React from "react";
import { Mic, Sparkles } from "lucide-react";

export type BunkerOrbMode = "idle" | "listening" | "thinking" | "speaking";

interface BunkerVoiceOrbProps {
  mode?: BunkerOrbMode;
  size?: "xs" | "sm" | "md" | "lg";
  /** Muestra ícono de micrófono o destello en el centro según el contexto. */
  centerIcon?: "mic" | "sparkles" | "waves";
  className?: string;
}

const SIZE_MAP = {
  xs: "w-9 h-9",
  sm: "w-14 h-14",
  md: "w-20 h-20",
  lg: "w-28 h-28",
} as const;

const BAR_HEIGHTS = ["h-3", "h-5", "h-7", "h-5", "h-3"] as const;
const BAR_DELAYS = ["0ms", "120ms", "240ms", "160ms", "80ms"] as const;

/**
 * Orbe animado estilo Siri con paleta Bunker (verde esmeralda, turquesa luminoso y oro),
 * que reacciona visualmente al estado del asistente: reposo, escuchando, pensando o hablando.
 */
export function BunkerVoiceOrb({
  mode = "idle",
  size = "md",
  centerIcon = "waves",
  className = "",
}: BunkerVoiceOrbProps) {
  const isActive = mode === "listening" || mode === "thinking" || mode === "speaking";
  const showRipples = mode === "listening" || mode === "speaking";

  return (
    <div
      className={`relative inline-flex items-center justify-center select-none ${SIZE_MAP[size]} ${
        isActive ? "bunker-orb-fast" : ""
      } ${className}`}
      aria-hidden="true"
    >
      {/* Ondas expansivas al escuchar o hablar */}
      {showRipples && (
        <>
          <span className="bunker-orb-ripple-1 absolute inset-0 rounded-full border-2 border-emerald-400/70 pointer-events-none" />
          <span className="bunker-orb-ripple-2 absolute inset-0 rounded-full border-2 border-amber-400/60 pointer-events-none" />
        </>
      )}

      {/* Halo difuso exterior */}
      <span
        className={`bunker-orb-glow absolute -inset-2 rounded-full blur-xl pointer-events-none transition-opacity duration-300 ${
          mode === "listening"
            ? "bg-gradient-to-tr from-emerald-400/60 via-teal-300/50 to-amber-400/60 opacity-100"
            : mode === "thinking"
            ? "bg-gradient-to-tr from-amber-400/55 via-emerald-400/55 to-cyan-300/55 opacity-100"
            : "bg-gradient-to-tr from-[#073B2E]/70 via-emerald-500/45 to-amber-400/45 opacity-85"
        }`}
      />

      {/* Esfera principal con capas de plasma rotando */}
      <span className="relative w-full h-full rounded-full overflow-hidden shadow-[0_10px_30px_rgba(7,59,46,0.45)] ring-2 ring-white/30 bg-[#04241C] flex items-center justify-center">
        {/* Capa aurora A */}
        <span
          className="bunker-orb-layer-a absolute -inset-3 rounded-full opacity-90 blur-[6px]"
          style={{
            background:
              "conic-gradient(from 0deg, #073B2E 0%, #10B981 26%, #2DD4BF 48%, #F59E0B 72%, #064E3B 100%)",
          }}
        />

        {/* Capa aurora B en contra-rotación */}
        <span
          className="bunker-orb-layer-b absolute -inset-2 rounded-full opacity-75 blur-[8px] mix-blend-screen"
          style={{
            background:
              "radial-gradient(circle at 30% 25%, rgba(251,191,36,0.9), transparent 52%), radial-gradient(circle at 75% 75%, rgba(45,212,191,0.95), transparent 55%)",
          }}
        />

        {/* Reflejo cristalino superior */}
        <span
          className="absolute inset-0 rounded-full pointer-events-none"
          style={{
            background:
              "radial-gradient(circle at 32% 22%, rgba(255,255,255,0.45) 0%, rgba(255,255,255,0.08) 38%, transparent 65%)",
          }}
        />

        {/* Centro reactivo (ondas de voz / micrófono / destello) */}
        <span className="relative z-10 flex items-center justify-center text-white drop-shadow-[0_1px_6px_rgba(0,0,0,0.45)]">
          {mode === "listening" || mode === "speaking" || centerIcon === "waves" ? (
            <span className="flex items-center gap-[3px]">
              {BAR_HEIGHTS.map((h, i) => (
                <span
                  key={i}
                  style={{ animationDelay: BAR_DELAYS[i] }}
                  className={`w-[2.5px] rounded-full bg-white/95 transition-all ${
                    size === "xs"
                      ? i === 2
                        ? "h-3"
                        : i === 1 || i === 3
                        ? "h-2"
                        : "h-1.5"
                      : size === "sm"
                      ? i === 2
                        ? "h-4"
                        : i === 1 || i === 3
                        ? "h-3"
                        : "h-2"
                      : h
                  } ${mode === "listening" || mode === "speaking" || mode === "thinking" ? "bunker-eq-bar" : "opacity-90"}`}
                />
              ))}
            </span>
          ) : centerIcon === "mic" ? (
            <Mic className={size === "xs" ? "w-4 h-4" : size === "sm" ? "w-5 h-5" : "w-7 h-7"} />
          ) : (
            <Sparkles className={size === "xs" ? "w-4 h-4" : size === "sm" ? "w-5 h-5" : "w-7 h-7"} />
          )}
        </span>
      </span>
    </div>
  );
}
