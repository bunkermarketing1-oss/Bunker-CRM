"use client";

import React from "react";
import { Maximize2, Mic, MicOff, PhoneIncoming, PhoneOff } from "lucide-react";
import { useElapsed } from "@/hooks/useElapsed";
import type { ActiveCallInfo, IncomingCallInfo, VoicePhase } from "@/hooks/useVoiceDevice";
import { CALL_DIRECTION, CALL_STATUS, type CallStatus } from "@/lib/constants/voice";

interface MinimizedCallPillProps {
  phase: VoicePhase;
  active: ActiveCallInfo | null;
  incoming: IncomingCallInfo | null;
  activeCallStatus: CallStatus | null;
  onExpand: () => void;
  onToggleMute: () => void;
  onHangup: () => void;
  onAcceptIncoming: () => void;
}

/**
 * Cápsula flotante estilo Dynamic Island / barra de llamada activa cuando el usuario
 * minimiza la llamada para seguir usando el CRM sin colgar.
 */
export function MinimizedCallPill({
  phase,
  active,
  incoming,
  activeCallStatus,
  onExpand,
  onToggleMute,
  onHangup,
  onAcceptIncoming,
}: MinimizedCallPillProps) {
  const elapsed = useElapsed(active?.startedAt ?? null);

  if (!active && !incoming) return null;

  const isIncoming = Boolean(incoming && phase === "incoming");
  const isRingingOutbound = Boolean(
    active &&
      !active.monitorMode &&
      active.direction === CALL_DIRECTION.OUTBOUND &&
      activeCallStatus !== CALL_STATUS.IN_PROGRESS
  );

  const primaryLabel = isIncoming
    ? incoming?.from || "Llamada entrante"
    : (active?.label || "En llamada").replace(/\s*\([^)]+\)\s*$/, "");

  return (
    <div
      className="fixed top-2.5 left-1/2 -translate-x-1/2 z-[115] w-[calc(100%-1.5rem)] max-w-sm animate-in slide-in-from-top-4 fade-in duration-200"
      role="region"
      aria-label="Llamada en curso minimizada"
    >
      <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-full bg-[#061A14]/95 backdrop-blur-xl border border-emerald-400/30 text-white shadow-[0_12px_36px_-8px_rgba(0,0,0,0.65)]">
        {/* Área principal clicable para volver a pantalla completa */}
        <button
          type="button"
          onClick={onExpand}
          className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer group"
          title="Volver a pantalla completa de llamada"
        >
          <span
            className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${
              isIncoming
                ? "bg-emerald-500 text-[#04130F] animate-pulse"
                : isRingingOutbound
                ? "bg-amber-400/20 text-amber-300 border border-amber-400/35"
                : "bg-emerald-500/20 text-emerald-300 border border-emerald-400/35"
            }`}
          >
            {isIncoming ? (
              <PhoneIncoming className="w-4 h-4" />
            ) : (
              <span className="flex items-center gap-0.5 h-3.5" aria-hidden="true">
                <span className="w-0.5 h-2 rounded-full bg-emerald-300 call-wave-bar" style={{ animationDelay: "0ms" }} />
                <span className="w-0.5 h-3.5 rounded-full bg-[#E5C158] call-wave-bar" style={{ animationDelay: "180ms" }} />
                <span className="w-0.5 h-2.5 rounded-full bg-emerald-300 call-wave-bar" style={{ animationDelay: "360ms" }} />
              </span>
            )}
          </span>

          <div className="min-w-0 flex-1">
            <p className="text-xs font-bold text-white truncate leading-tight">{primaryLabel}</p>
            <p className="text-[11px] tabular-nums text-emerald-200/80 flex items-center gap-1.5 leading-tight mt-0.5">
              <span>
                {isIncoming ? "Llamada entrante" : isRingingOutbound ? "Timbrando…" : elapsed}
              </span>
              <span className="text-white/40">·</span>
              <span className="text-[#E5C158] group-hover:underline inline-flex items-center gap-0.5">
                <Maximize2 className="w-2.5 h-2.5" />
                Abrir
              </span>
            </p>
          </div>
        </button>

        {/* Controles rápidos */}
        <div className="flex items-center gap-1.5 shrink-0">
          {isIncoming ? (
            <button
              type="button"
              onClick={onAcceptIncoming}
              aria-label="Contestar llamada"
              className="w-9 h-9 rounded-full bg-emerald-500 hover:bg-emerald-400 active:scale-90 text-[#04130F] flex items-center justify-center transition-all cursor-pointer shadow-md shadow-emerald-500/30"
            >
              <PhoneIncoming className="w-4 h-4" />
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={onToggleMute}
                aria-label={active?.muted ? "Activar micrófono" : "Silenciar micrófono"}
                className={`w-8 h-8 rounded-full flex items-center justify-center transition-all active:scale-90 cursor-pointer ${
                  active?.muted
                    ? "bg-white text-[#04130F]"
                    : "bg-white/10 hover:bg-white/20 text-white"
                }`}
              >
                {active?.muted ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
              </button>
              <button
                type="button"
                onClick={onHangup}
                aria-label="Colgar llamada"
                className="w-9 h-9 rounded-full bg-red-600 hover:bg-red-500 active:scale-90 text-white flex items-center justify-center transition-all cursor-pointer shadow-md shadow-red-600/35"
              >
                <PhoneOff className="w-4 h-4" />
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
