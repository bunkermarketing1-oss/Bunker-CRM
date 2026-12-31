"use client";

import React, { useMemo, useState } from "react";
import {
  ChevronDown,
  Grid3X3,
  Mic,
  MicOff,
  Minimize2,
  Phone,
  PhoneOff,
  UserPlus,
  Users,
  Volume2,
  X,
} from "lucide-react";
import { useElapsed } from "@/hooks/useElapsed";
import { playDtmfTone } from "@/lib/dtmf";
import { CALL_DIRECTION, CALL_STATUS, MONITOR_MODE, type CallStatus } from "@/lib/constants/voice";
import type { ActiveCallInfo, IncomingCallInfo, VoicePhase } from "@/hooks/useVoiceDevice";
import type { InvitedParticipant } from "@/hooks/useCallInviteOptions";
import { CallInviteSheet, type InviteSheetTab } from "./CallInviteSheet";

interface NativeCallScreenProps {
  phase: VoicePhase;
  active: ActiveCallInfo | null;
  incoming: IncomingCallInfo | null;
  activeCallStatus: CallStatus | null;
  canInvite: boolean;
  speakerOn: boolean;
  invitedParticipants: InvitedParticipant[];
  onMinimize: () => void;
  onToggleMute: () => void;
  onToggleSpeaker: () => void;
  onSendDigits: (digits: string) => void;
  onHangup: () => void;
  onAcceptIncoming: () => void;
  onRejectIncoming: () => void;
  onInvited: (participant: InvitedParticipant) => void;
}

const DTMF_KEYS = [
  { digit: "1", sub: "" },
  { digit: "2", sub: "ABC" },
  { digit: "3", sub: "DEF" },
  { digit: "4", sub: "GHI" },
  { digit: "5", sub: "JKL" },
  { digit: "6", sub: "MNO" },
  { digit: "7", sub: "PQRS" },
  { digit: "8", sub: "TUV" },
  { digit: "9", sub: "WXYZ" },
  { digit: "*", sub: "" },
  { digit: "0", sub: "+" },
  { digit: "#", sub: "" },
];

const WAVE_BARS = [
  { height: "h-4", delay: "0ms" },
  { height: "h-7", delay: "120ms" },
  { height: "h-10", delay: "240ms" },
  { height: "h-6", delay: "360ms" },
  { height: "h-9", delay: "180ms" },
  { height: "h-5", delay: "300ms" },
  { height: "h-3.5", delay: "420ms" },
];

/** Separa "Darwin Cuartas (+57304...)" en nombre principal y subtítulo telefónico. */
function splitLabel(raw: string): { title: string; subtitle: string | null } {
  const match = raw.match(/^(.*?)\s*\(([^)]+)\)\s*$/);
  if (match && match[1].trim()) {
    return { title: match[1].trim(), subtitle: match[2].trim() };
  }
  return { title: raw.trim() || "Llamada VoIP", subtitle: null };
}

function initialsOf(name: string): string {
  const clean = name.replace(/[^a-zA-ZáéíóúñÁÉÍÓÚÑ\s]/g, "").trim();
  if (!clean) return "BK";
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return clean.slice(0, 2).toUpperCase();
}

/**
 * Pantalla completa nativa de llamada estilo iOS/Android:
 * - Animación de ondas sonar al marcar/timbrar y ecualizador de voz en vivo al conectar.
 * - Botón grande de colgar, minimizar al CRM (cápsula flotante), teclado DTMF, altavoz,
 *   e invitación real en 3 vías a otro administrador o contacto.
 */
export function NativeCallScreen({
  phase,
  active,
  incoming,
  activeCallStatus,
  canInvite,
  speakerOn,
  invitedParticipants,
  onMinimize,
  onToggleMute,
  onToggleSpeaker,
  onSendDigits,
  onHangup,
  onAcceptIncoming,
  onRejectIncoming,
  onInvited,
}: NativeCallScreenProps) {
  const [showKeypad, setShowKeypad] = useState(false);
  const [dtmfDigits, setDtmfDigits] = useState("");
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteTab, setInviteTab] = useState<InviteSheetTab>("team");

  const elapsed = useElapsed(active?.startedAt ?? null);

  const isIncoming = Boolean(incoming && phase === "incoming");
  const isRingingOutbound = Boolean(
    active &&
      !active.monitorMode &&
      active.direction === CALL_DIRECTION.OUTBOUND &&
      activeCallStatus !== CALL_STATUS.IN_PROGRESS
  );
  const isConnecting = phase === "connecting";
  const isConnected = Boolean(active && !isConnecting && !isRingingOutbound);

  const display = useMemo(() => {
    if (isIncoming) {
      return splitLabel(incoming?.from || "Llamada entrante");
    }
    return splitLabel(active?.label || "Llamada telefónica");
  }, [isIncoming, incoming?.from, active?.label]);

  const statusText = useMemo(() => {
    if (isIncoming) return "Llamada entrante";
    if (active?.monitorMode === MONITOR_MODE.WHISPER) return "Susurrando al asesor";
    if (active?.monitorMode === MONITOR_MODE.LISTEN) return "Escuchando en silencio";
    if (isConnecting) return "Conectando…";
    if (isRingingOutbound) return "Timbrando…";
    return active?.muted ? "En llamada · Silenciado" : "En llamada";
  }, [isIncoming, active?.monitorMode, active?.muted, isConnecting, isRingingOutbound]);

  if (!active && !incoming) return null;

  const handleDigit = (digit: string) => {
    playDtmfTone(digit);
    setDtmfDigits((prev) => (prev + digit).slice(-24));
    onSendDigits(digit);
  };

  const openInvite = (tab: InviteSheetTab) => {
    setInviteTab(tab);
    setInviteOpen(true);
  };

  const totalParticipants = 2 + invitedParticipants.length;

  return (
    <div
      className="fixed inset-0 z-[120] flex flex-col justify-between overflow-hidden bg-[#04130F] text-white select-none animate-in fade-in zoom-in-[0.98] duration-200"
      style={{
        paddingTop: "max(1rem, env(safe-area-inset-top))",
        paddingBottom: "max(1.75rem, env(safe-area-inset-bottom))",
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Llamada telefónica activa"
    >
      {/* Fondo atmosférico animado esmeralda + oro (estilo iOS/Android premium) */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
        <div
          className="absolute -top-24 left-1/2 -translate-x-1/2 w-[520px] h-[520px] rounded-full blur-[110px] call-aurora"
          style={{
            background: isIncoming
              ? "radial-gradient(circle, rgba(16,185,129,0.42) 0%, rgba(7,59,46,0.18) 55%, transparent 75%)"
              : isRingingOutbound || isConnecting
              ? "radial-gradient(circle, rgba(229,193,88,0.28) 0%, rgba(16,185,129,0.24) 48%, transparent 74%)"
              : "radial-gradient(circle, rgba(16,185,129,0.34) 0%, rgba(229,193,88,0.16) 52%, transparent 75%)",
          }}
        />
        <div
          className="absolute -bottom-32 -right-24 w-[380px] h-[380px] rounded-full blur-[100px] opacity-40"
          style={{
            background: "radial-gradient(circle, rgba(229,193,88,0.22) 0%, transparent 70%)",
          }}
        />
      </div>

      {/* Barra superior: Minimizar · Estado · Participantes */}
      <header className="relative z-10 w-full max-w-md mx-auto px-5 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onMinimize}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-white/10 hover:bg-white/18 active:scale-95 border border-white/15 backdrop-blur-md text-xs font-semibold text-white transition-all cursor-pointer"
          title="Minimizar y ver el CRM sin colgar"
        >
          <ChevronDown className="w-4 h-4" />
          <span>Minimizar</span>
        </button>

        <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/[0.08] border border-white/12 backdrop-blur-md">
          <span
            className={`w-2 h-2 rounded-full ${
              isIncoming || isConnected
                ? "bg-emerald-400 animate-pulse"
                : "bg-[#E5C158] animate-pulse"
            }`}
          />
          <span className="text-[11px] font-semibold tracking-wide text-white/90">{statusText}</span>
        </div>

        {invitedParticipants.length > 0 ? (
          <button
            type="button"
            onClick={() => openInvite("team")}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-emerald-500/20 border border-emerald-400/35 text-[11px] font-bold text-emerald-200 cursor-pointer"
            title="Participantes en la llamada"
          >
            <Users className="w-3.5 h-3.5" />
            <span className="tabular-nums">{totalParticipants}</span>
          </button>
        ) : (
          <div className="w-[88px]" aria-hidden="true" />
        )}
      </header>

      {/* Zona central: Animación de avatar + Nombre + Teléfono + Temporizador / Ondas */}
      <div className="relative z-10 flex-1 flex flex-col items-center justify-center px-6 text-center max-w-md mx-auto w-full">
        {showKeypad && !isIncoming ? (
          /* Teclado DTMF de cristal integrado */
          <div className="w-full max-w-[300px] space-y-4 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between px-2">
              <span className="text-xs font-semibold text-white/60">Teclado DTMF</span>
              <button
                type="button"
                onClick={() => setShowKeypad(false)}
                className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-300 hover:text-emerald-200 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                Ocultar
              </button>
            </div>
            <div className="h-10 flex items-center justify-center rounded-2xl bg-white/[0.06] border border-white/10 px-4">
              <span className="text-xl font-bold tracking-[0.2em] tabular-nums text-[#E5C158] truncate">
                {dtmfDigits || "—"}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-3">
              {DTMF_KEYS.map((k) => (
                <button
                  key={k.digit}
                  type="button"
                  onClick={() => handleDigit(k.digit)}
                  className="h-16 rounded-full bg-white/10 hover:bg-white/20 active:scale-90 border border-white/12 backdrop-blur-md flex flex-col items-center justify-center transition-all cursor-pointer"
                >
                  <span className="text-2xl font-semibold text-white leading-none">{k.digit}</span>
                  {k.sub && (
                    <span className="text-[9px] font-semibold tracking-[0.18em] text-white/50 mt-1">
                      {k.sub}
                    </span>
                  )}
                </button>
              ))}
            </div>
          </div>
        ) : (
          /* Avatar animado + ondas sonar / ecualizador de voz */
          <div className="flex flex-col items-center space-y-6 w-full">
            <div className="relative flex items-center justify-center w-44 h-44">
              {/* Ondas sonar concéntricas al marcar, timbrar o recibir llamada */}
              {(isRingingOutbound || isConnecting || isIncoming) && (
                <>
                  <span className="absolute inset-4 rounded-full border border-emerald-400/45 call-sonar-1" />
                  <span className="absolute inset-4 rounded-full border border-[#E5C158]/40 call-sonar-2" />
                  <span className="absolute inset-4 rounded-full border border-emerald-300/35 call-sonar-3" />
                </>
              )}

              {/* Halo suave al estar conectado */}
              {isConnected && (
                <span className="absolute inset-5 rounded-full bg-emerald-400/15 blur-xl animate-pulse" />
              )}

              {/* Medallón de avatar */}
              <div className="relative w-28 h-28 sm:w-32 sm:h-32 rounded-full bg-gradient-to-br from-[#0F513E] via-[#093226] to-[#061A14] border-2 border-[#E5C158]/50 shadow-[0_18px_45px_-12px_rgba(0,0,0,0.75)] flex items-center justify-center">
                <div className="w-full h-full rounded-full bg-gradient-to-tr from-white/[0.06] to-transparent flex items-center justify-center">
                  <span className="text-3xl sm:text-4xl font-extrabold tracking-tight text-white">
                    {initialsOf(display.title)}
                  </span>
                </div>
              </div>
            </div>

            {/* Nombre, teléfono y tiempo */}
            <div className="space-y-1.5 max-w-full px-2">
              <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-white truncate">
                {display.title}
              </h2>
              {display.subtitle && (
                <p className="text-sm font-medium tabular-nums text-emerald-200/75 tracking-wide">
                  {display.subtitle}
                </p>
              )}

              <div className="pt-1 flex flex-col items-center gap-2.5">
                {!isIncoming && (
                  <p className="text-lg font-bold tabular-nums tracking-wider text-[#E5C158]">
                    {isConnecting ? "Estableciendo conexión…" : isRingingOutbound ? `Timbrando · ${elapsed}` : elapsed}
                  </p>
                )}

                {/* Ecualizador de voz animado cuando la llamada está conectada */}
                {isConnected && (
                  <div
                    className="flex items-center justify-center gap-1.5 h-10"
                    aria-label={active?.muted ? "Micrófono silenciado" : "Audio en vivo"}
                  >
                    {WAVE_BARS.map((bar, idx) => (
                      <span
                        key={idx}
                        className={`w-1 rounded-full transition-all ${
                          active?.muted
                            ? "h-1.5 bg-white/25"
                            : `${bar.height} ${
                                idx % 2 === 0 ? "bg-emerald-400" : "bg-[#E5C158]"
                              } call-wave-bar`
                        }`}
                        style={active?.muted ? undefined : { animationDelay: bar.delay }}
                      />
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Participantes agregados a la llamada en 3 vías */}
            {invitedParticipants.length > 0 && (
              <div className="flex flex-wrap items-center justify-center gap-1.5 max-w-xs">
                {invitedParticipants.map((p) => (
                  <span
                    key={p.participantCallSid}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white/10 border border-emerald-400/30 text-[11px] font-semibold text-emerald-100"
                  >
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                    <span className="truncate max-w-[160px]">{p.label}</span>
                  </span>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Zona inferior: Botones nativos de control + Gran botón de colgar / contestar */}
      <div className="relative z-10 w-full max-w-sm mx-auto px-6 space-y-7">
        {isIncoming ? (
          /* Controles grandes de llamada entrante (Rechazar / Contestar) */
          <div className="flex items-center justify-around pt-2 pb-4">
            <div className="flex flex-col items-center gap-2.5">
              <button
                type="button"
                onClick={onRejectIncoming}
                aria-label="Rechazar llamada"
                className="w-[72px] h-[72px] rounded-full bg-red-600 hover:bg-red-500 active:scale-90 text-white flex items-center justify-center shadow-[0_12px_30px_-6px_rgba(220,38,38,0.6)] transition-all cursor-pointer"
              >
                <PhoneOff className="w-8 h-8" />
              </button>
              <span className="text-xs font-semibold text-white/85">Rechazar</span>
            </div>

            <div className="flex flex-col items-center gap-2.5">
              <button
                type="button"
                onClick={onAcceptIncoming}
                aria-label="Contestar llamada"
                className="w-[72px] h-[72px] rounded-full bg-emerald-500 hover:bg-emerald-400 active:scale-90 text-[#04130F] flex items-center justify-center call-answer-glow transition-all cursor-pointer"
              >
                <Phone className="w-8 h-8 fill-current" />
              </button>
              <span className="text-xs font-semibold text-white/85">Contestar</span>
            </div>
          </div>
        ) : (
          <>
            {/* Rejilla 3x2 estilo iPhone/Android */}
            <div className="grid grid-cols-3 gap-y-5 gap-x-4 justify-items-center">
              {/* 1. Silenciar */}
              <div className="flex flex-col items-center gap-2">
                <button
                  type="button"
                  onClick={onToggleMute}
                  aria-label={active?.muted ? "Activar micrófono" : "Silenciar micrófono"}
                  className={`w-16 h-16 rounded-full flex items-center justify-center border backdrop-blur-md transition-all active:scale-90 cursor-pointer ${
                    active?.muted
                      ? "bg-white text-[#04130F] border-white shadow-lg"
                      : "bg-white/10 hover:bg-white/18 text-white border-white/15"
                  }`}
                >
                  {active?.muted ? <MicOff className="w-6 h-6" /> : <Mic className="w-6 h-6" />}
                </button>
                <span className="text-[11px] font-medium text-white/80">
                  {active?.muted ? "Silenciado" : "Silenciar"}
                </span>
              </div>

              {/* 2. Teclado */}
              <div className="flex flex-col items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowKeypad((prev) => !prev)}
                  aria-label="Mostrar teclado numérico"
                  className={`w-16 h-16 rounded-full flex items-center justify-center border backdrop-blur-md transition-all active:scale-90 cursor-pointer ${
                    showKeypad
                      ? "bg-white text-[#04130F] border-white shadow-lg"
                      : "bg-white/10 hover:bg-white/18 text-white border-white/15"
                  }`}
                >
                  <Grid3X3 className="w-6 h-6" />
                </button>
                <span className="text-[11px] font-medium text-white/80">Teclado</span>
              </div>

              {/* 3. Altavoz */}
              <div className="flex flex-col items-center gap-2">
                <button
                  type="button"
                  onClick={onToggleSpeaker}
                  aria-label={speakerOn ? "Desactivar altavoz" : "Activar altavoz"}
                  className={`w-16 h-16 rounded-full flex items-center justify-center border backdrop-blur-md transition-all active:scale-90 cursor-pointer ${
                    speakerOn
                      ? "bg-white text-[#04130F] border-white shadow-lg"
                      : "bg-white/10 hover:bg-white/18 text-white border-white/15"
                  }`}
                >
                  <Volume2 className="w-6 h-6" />
                </button>
                <span className="text-[11px] font-medium text-white/80">Altavoz</span>
              </div>

              {/* 4. Invitar otro administrador / asesor */}
              <div className="flex flex-col items-center gap-2">
                <button
                  type="button"
                  onClick={() => openInvite("team")}
                  disabled={!active?.callId}
                  aria-label="Invitar administrador a la llamada"
                  className="w-16 h-16 rounded-full flex items-center justify-center bg-white/10 hover:bg-white/18 disabled:opacity-35 text-white border border-white/15 backdrop-blur-md transition-all active:scale-90 cursor-pointer"
                >
                  <UserPlus className="w-6 h-6" />
                </button>
                <span className="text-[11px] font-medium text-white/80 text-center leading-tight">
                  Invitar admin
                </span>
              </div>

              {/* 5. Compartir / Agregar otro contacto */}
              <div className="flex flex-col items-center gap-2">
                <button
                  type="button"
                  onClick={() => openInvite("contact")}
                  disabled={!active?.callId}
                  aria-label="Agregar otro contacto a la llamada"
                  className="w-16 h-16 rounded-full flex items-center justify-center bg-white/10 hover:bg-white/18 disabled:opacity-35 text-white border border-white/15 backdrop-blur-md transition-all active:scale-90 cursor-pointer"
                >
                  <Users className="w-6 h-6" />
                </button>
                <span className="text-[11px] font-medium text-white/80 text-center leading-tight">
                  Agregar contacto
                </span>
              </div>

              {/* 6. Minimizar al CRM */}
              <div className="flex flex-col items-center gap-2">
                <button
                  type="button"
                  onClick={onMinimize}
                  aria-label="Minimizar llamada y volver al CRM"
                  className="w-16 h-16 rounded-full flex items-center justify-center bg-white/10 hover:bg-white/18 text-white border border-white/15 backdrop-blur-md transition-all active:scale-90 cursor-pointer"
                >
                  <Minimize2 className="w-6 h-6" />
                </button>
                <span className="text-[11px] font-medium text-white/80">Ir al CRM</span>
              </div>
            </div>

            {/* Gran botón rojo icónico de colgar */}
            <div className="flex justify-center pt-1">
              <button
                type="button"
                onClick={() => {
                  setShowKeypad(false);
                  setDtmfDigits("");
                  setInviteOpen(false);
                  onHangup();
                }}
                aria-label="Colgar llamada"
                className="w-[74px] h-[74px] rounded-full bg-red-600 hover:bg-red-500 active:scale-90 text-white flex items-center justify-center shadow-[0_14px_34px_-6px_rgba(220,38,38,0.65)] transition-all cursor-pointer"
              >
                <PhoneOff className="w-8 h-8" />
              </button>
            </div>
          </>
        )}
      </div>

      {/* Hoja de invitación en 3 vías (Admin / Contacto) */}
      <CallInviteSheet
        isOpen={inviteOpen}
        initialTab={inviteTab}
        callId={active?.callId ?? null}
        canInvite={canInvite}
        invitedParticipants={invitedParticipants}
        onClose={() => setInviteOpen(false)}
        onInvited={onInvited}
      />
    </div>
  );
}
