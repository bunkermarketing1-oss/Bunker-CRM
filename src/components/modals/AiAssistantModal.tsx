"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Mic,
  RotateCcw,
  Send,
  Square,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { useAssistantVoice } from "@/hooks/useAssistantVoice";
import { useBunkerAssistant } from "@/hooks/useBunkerAssistant";
import type { AssistantExecutedAction } from "@/types/bunker-assistant";
import { BunkerVoiceOrb, type BunkerOrbMode } from "@/components/assistant/BunkerVoiceOrb";

interface AiAssistantModalProps {
  isOpen: boolean;
  onClose: () => void;
  activeClientId?: string | null;
  activeClientName?: string | null;
  onMutated?: () => void;
}

const QUICK_ACTIONS = [
  { label: "Resumen de hoy", prompt: "Dame un resumen rápido del CRM hoy" },
  { label: "Tareas y citas", prompt: "¿Qué tareas pendientes y citas próximas tengo?" },
  { label: "Nuevo prospecto", prompt: "Quiero registrar un nuevo cliente potencial" },
  { label: "Mensajes recientes", prompt: "Muéstrame los últimos mensajes entrantes" },
] as const;

/** Renderiza negritas `**...**` y saltos de línea sin HTML inseguro. */
function FormattedAssistantText({ text }: { text: string }) {
  const lines = text.split("\n");
  return (
    <div className="space-y-1 text-xs leading-relaxed text-[#1F2937] dark:text-emerald-50/95">
      {lines.map((line, idx) => {
        if (!line.trim()) return <div key={idx} className="h-1" />;
        const segments = line.split(/(\*\*[^*]+\*\*)/g);
        return (
          <p key={idx} className="whitespace-pre-wrap break-words">
            {segments.map((seg, sIdx) =>
              seg.startsWith("**") && seg.endsWith("**") && seg.length > 4 ? (
                <strong key={sIdx} className="font-bold text-[#101828] dark:text-white">
                  {seg.slice(2, -2)}
                </strong>
              ) : (
                <React.Fragment key={sIdx}>{seg}</React.Fragment>
              )
            )}
          </p>
        );
      })}
    </div>
  );
}

function ActionTicks({ actions }: { actions: AssistantExecutedAction[] }) {
  const mutatedActions = actions.filter((a) => a.mutated && a.ok);
  if (mutatedActions.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-1 mb-1.5">
      {mutatedActions.map((action, idx) => (
        <span
          key={`${action.tool}-${idx}`}
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 dark:bg-emerald-500/20 text-emerald-700 dark:text-emerald-200 border border-emerald-200 dark:border-emerald-400/30"
        >
          <CheckCircle2 className="w-2.5 h-2.5 shrink-0" />
          <span className="truncate max-w-[200px]">{action.label}</span>
        </span>
      ))}
    </div>
  );
}

/**
 * Pop-up flotante compacto estilo Siri en la esquina inferior derecha:
 * deja visible el CRM detrás, permite hablar o escribir con acciones rápidas y ocupa poco espacio.
 */
export default function AiAssistantModal({
  isOpen,
  onClose,
  activeClientId = null,
  activeClientName = null,
  onMutated,
}: AiAssistantModalProps) {
  const { user } = useAuth();
  const [draft, setDraft] = useState("");
  const scrollEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const lastSpokenMessageIdRef = useRef<string | null>(null);

  const effectiveClientId = user?.isClientUser ? user.clientId : activeClientId;
  const effectiveBrandName = user?.isClientUser ? user.clientName || "Mi Empresa" : activeClientName;

  const {
    messages,
    sending,
    error,
    statusLoaded,
    aiConfigured,
    sendMessage,
    resetChat,
  } = useBunkerAssistant({
    isOpen,
    activeClientId: effectiveClientId,
    onMutated,
  });

  const handleVoiceTranscript = useCallback(
    (spokenText: string) => {
      void sendMessage(spokenText);
    },
    [sendMessage]
  );

  const voice = useAssistantVoice({ onTranscriptReady: handleVoiceTranscript });
  const { stopAllVoice, handleAssistantReplyForVoice, speechOutputEnabled } = voice;

  // En modo voz continuo: lee la respuesta y al terminar reabre el micrófono automáticamente
  useEffect(() => {
    if (!isOpen || messages.length === 0) return;
    const latest = messages[messages.length - 1];
    if (latest.role !== "assistant" || latest.id === lastSpokenMessageIdRef.current) return;
    lastSpokenMessageIdRef.current = latest.id;
    handleAssistantReplyForVoice(latest.content);
  }, [isOpen, messages, handleAssistantReplyForVoice]);

  // Si falla una petición en modo continuo (ej. error de red), pausar el modo continuo para no ciclar
  useEffect(() => {
    if (error && voice.continuousMode) {
      stopAllVoice();
    }
  }, [error, voice.continuousMode, stopAllVoice]);

  useEffect(() => {
    if (!isOpen) {
      stopAllVoice();
    }
  }, [isOpen, stopAllVoice]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, sending, error, voice.interimTranscript]);

  if (!isOpen) return null;

  const orbMode: BunkerOrbMode = voice.isListening
    ? "listening"
    : sending || voice.isTranscribing
    ? "thinking"
    : voice.isSpeaking
    ? "speaking"
    : "idle";

  const subtitle = voice.isListening
    ? voice.continuousMode
      ? "Conversación en vivo · Escuchando…"
      : "Escuchando…"
    : voice.isTranscribing
    ? "Transcribiendo…"
    : sending
    ? "Procesando…"
    : voice.isSpeaking
    ? "Respondiendo… (toca el orbe para hablar)"
    : voice.continuousMode
    ? "Conversación en vivo activa"
    : effectiveBrandName || "Asistente CRM";

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const text = draft.trim();
    if (!text || sending) return;
    stopAllVoice();
    setDraft("");
    await sendMessage(text);
  };

  const handleOrbClick = () => {
    if (voice.isSpeaking) {
      voice.interruptAndListen();
      return;
    }
    if (voice.voiceSupported) {
      voice.toggleContinuousVoice();
    } else {
      inputRef.current?.focus();
    }
  };

  return (
    <aside
      role="dialog"
      aria-label="Bunker Assistant"
      className="fixed inset-x-3 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] sm:inset-x-auto sm:right-5 sm:bottom-5 z-50 sm:w-[360px] max-w-[calc(100vw-1.5rem)] rounded-[26px] overflow-hidden bg-white/95 dark:bg-[#0B1C17]/95 backdrop-blur-2xl border border-[#E2E5EB] dark:border-emerald-400/25 shadow-[0_18px_50px_rgba(0,0,0,0.22)] dark:shadow-[0_18px_55px_rgba(0,0,0,0.65)] flex flex-col animate-in fade-in slide-in-from-bottom-3 duration-150"
    >
      {/* Cabecera compacta (1 sola fila limpia) */}
      <div className="px-3.5 py-2.5 flex items-center justify-between gap-2 border-b border-[#EAECF0] dark:border-white/10 bg-gradient-to-r from-[#F8FAF9] to-white dark:from-[#07261E] dark:to-[#0B1C17]">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={handleOrbClick}
            title={voice.isListening ? "Detener voz" : "Toca para hablar"}
            aria-label={voice.isListening ? "Detener micrófono" : "Hablar con Bunker Assistant"}
            className="shrink-0 rounded-full transition-transform hover:scale-105 active:scale-95 cursor-pointer"
          >
            <BunkerVoiceOrb
              mode={orbMode}
              size="xs"
              centerIcon={voice.isListening ? "waves" : "mic"}
            />
          </button>
          <div className="min-w-0 leading-tight">
            <p className="text-xs font-extrabold text-[#101828] dark:text-white truncate">
              Bunker Assistant
            </p>
            <p className="text-[11px] text-[#667085] dark:text-emerald-200/75 truncate">
              {subtitle}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => {
              if (speechOutputEnabled && voice.isSpeaking) {
                if (typeof window !== "undefined" && "speechSynthesis" in window) {
                  window.speechSynthesis.cancel();
                }
              }
              voice.setSpeechOutputEnabled(!speechOutputEnabled);
            }}
            title={speechOutputEnabled ? "Silenciar voz" : "Activar voz"}
            aria-label="Alternar respuesta hablada"
            className="w-7 h-7 rounded-full text-[#667085] dark:text-emerald-100/75 hover:bg-[#F2F4F7] dark:hover:bg-white/10 flex items-center justify-center transition-colors cursor-pointer"
          >
            {speechOutputEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
          </button>

          {messages.length > 0 && (
            <button
              type="button"
              onClick={() => {
                stopAllVoice();
                resetChat();
              }}
              disabled={sending}
              title="Limpiar chat"
              aria-label="Limpiar chat"
              className="w-7 h-7 rounded-full text-[#667085] dark:text-emerald-100/75 hover:bg-[#F2F4F7] dark:hover:bg-white/10 flex items-center justify-center transition-colors cursor-pointer disabled:opacity-40"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          )}

          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar asistente"
            className="w-7 h-7 rounded-full text-[#667085] dark:text-emerald-100/75 hover:bg-[#F2F4F7] dark:hover:bg-white/10 flex items-center justify-center transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Indicador de conversación continua en vivo (estilo ChatGPT Voice) */}
      {voice.continuousMode && (
        <div className="px-3.5 py-1.5 bg-emerald-50 dark:bg-emerald-500/15 border-b border-emerald-200/80 dark:border-emerald-400/25 flex items-center justify-between gap-2 text-[11px]">
          <span className="flex items-center gap-1.5 font-semibold text-emerald-800 dark:text-emerald-200 truncate">
            <span className="relative flex h-2 w-2 shrink-0">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-500 opacity-75" />
              <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-600" />
            </span>
            <span>
              {voice.isSpeaking
                ? "Respondiendo… al terminar vuelvo a escuchar"
                : voice.isListening
                ? "Escuchando en vivo…"
                : "Conversación continua activa"}
            </span>
          </span>
          <button
            type="button"
            onClick={stopAllVoice}
            className="px-2 py-0.5 rounded-full bg-rose-500 hover:bg-rose-600 text-white text-[10px] font-bold shrink-0 cursor-pointer transition-colors"
          >
            Detener
          </button>
        </div>
      )}

      {/* Cuerpo compacto: crece solo lo necesario (sin huecos vacíos gigantes) */}
      <div className="px-3.5 py-3 overflow-y-auto max-h-[340px] space-y-2.5">
        {statusLoaded && !aiConfigured && (
          <div className="p-2.5 rounded-xl bg-amber-50 dark:bg-amber-500/15 border border-amber-200 dark:border-amber-400/30 text-amber-900 dark:text-amber-100 text-[11px] flex items-start gap-2">
            <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0 mt-0.5" />
            <span>Falta configurar GEMINI_API_KEY en Dokploy.</span>
          </div>
        )}

        {messages.length === 0 ? (
          <div className="space-y-2.5">
            <p className="text-xs text-[#475467] dark:text-emerald-100/80">
              {voice.isListening
                ? "Te escucho, dime qué necesitas hacer…"
                : "¿Qué quieres consultar o hacer?"}
            </p>

            {voice.interimTranscript && (
              <p className="px-3 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-400/30 text-xs text-[#073B2E] dark:text-emerald-100 italic">
                «{voice.interimTranscript}»
              </p>
            )}

            <div className="flex flex-wrap gap-1.5">
              {QUICK_ACTIONS.map((item) => (
                <button
                  key={item.label}
                  type="button"
                  disabled={sending}
                  onClick={() => {
                    stopAllVoice();
                    void sendMessage(item.prompt);
                  }}
                  className="px-3 py-1.5 rounded-full bg-[#F2F4F7] dark:bg-white/10 hover:bg-[#073B2E] hover:text-white dark:hover:bg-emerald-500/30 text-[#101828] dark:text-emerald-50 text-[11px] font-semibold transition-colors cursor-pointer disabled:opacity-50"
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="space-y-2.5">
            {messages.map((msg) =>
              msg.role === "user" ? (
                <div key={msg.id} className="flex justify-end">
                  <div className="max-w-[85%] rounded-2xl rounded-br-sm px-3 py-2 bg-[#073B2E] text-white text-xs leading-relaxed whitespace-pre-wrap">
                    {msg.content}
                  </div>
                </div>
              ) : (
                <div key={msg.id} className="flex justify-start">
                  <div className="max-w-[92%] rounded-2xl rounded-bl-sm px-3 py-2 bg-[#F8F9FA] dark:bg-white/[0.08] border border-[#EAECF0] dark:border-white/10">
                    {msg.actions && msg.actions.length > 0 && <ActionTicks actions={msg.actions} />}
                    <FormattedAssistantText text={msg.content} />
                  </div>
                </div>
              )
            )}

            {voice.interimTranscript && (
              <div className="flex justify-end">
                <div className="max-w-[85%] rounded-2xl px-3 py-1.5 bg-emerald-50 dark:bg-emerald-500/20 border border-emerald-200 dark:border-emerald-400/30 text-xs text-[#073B2E] dark:text-emerald-100 italic">
                  «{voice.interimTranscript}»
                </div>
              </div>
            )}

            {(sending || voice.isTranscribing) && (
              <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#F2F4F7] dark:bg-white/10 text-[11px] text-[#475467] dark:text-emerald-100/80">
                <Loader2 className="w-3 h-3 animate-spin text-emerald-600 dark:text-amber-300" />
                <span>{voice.isTranscribing ? "Transcribiendo…" : "Ejecutando…"}</span>
              </div>
            )}
          </div>
        )}

        {(error || voice.voiceError) && (
          <div
            role="alert"
            className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-500/15 border border-rose-200 dark:border-rose-400/30 text-rose-700 dark:text-rose-100 text-[11px] flex items-start gap-2 leading-snug"
          >
            <AlertTriangle className="w-3.5 h-3.5 text-rose-500 shrink-0 mt-0.5" />
            <span>{error || voice.voiceError}</span>
          </div>
        )}

        <div ref={scrollEndRef} />
      </div>

      {/* Barra inferior minimalista: hablar o escribir */}
      <form
        onSubmit={handleSubmit}
        className="p-2.5 border-t border-[#EAECF0] dark:border-white/10 bg-[#F8F9FA]/80 dark:bg-[#061410]/90 flex items-center gap-1.5"
      >
        {voice.voiceSupported && (
          <button
            type="button"
            onClick={voice.toggleContinuousVoice}
            disabled={voice.isTranscribing}
            aria-label={voice.continuousMode ? "Finalizar conversación por voz" : "Iniciar conversación por voz"}
            title={voice.continuousMode ? "Detener conversación por voz" : "Conversación continua por voz"}
            className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 transition-all active:scale-95 cursor-pointer disabled:opacity-45 ${
              voice.continuousMode || voice.isListening
                ? "bg-rose-500 hover:bg-rose-600 text-white shadow-[0_0_16px_rgba(244,63,94,0.55)] animate-pulse"
                : "bg-gradient-to-br from-[#073B2E] via-emerald-600 to-amber-500 text-white shadow-xs hover:brightness-110"
            }`}
          >
            {voice.continuousMode || voice.isListening ? (
              <Square className="w-3.5 h-3.5 fill-current" />
            ) : (
              <Mic className="w-4 h-4" />
            )}
          </button>
        )}

        <input
          ref={inputRef}
          type="text"
          value={draft}
          onChange={(e) => {
            if (voice.continuousMode) stopAllVoice();
            setDraft(e.target.value);
          }}
          disabled={sending}
          placeholder={
            voice.continuousMode
              ? voice.isListening
                ? "Escuchando… habla libremente"
                : "Conversación en vivo activa…"
              : "Habla o escribe…"
          }
          className="flex-1 min-w-0 bg-white dark:bg-white/[0.08] border border-[#E2E5EB] dark:border-white/15 rounded-full px-3.5 py-2 text-xs text-[#101828] dark:text-white placeholder:text-[#8C929D] dark:placeholder:text-emerald-100/45 focus:outline-hidden focus:border-[#073B2E] dark:focus:border-emerald-400"
        />

        <button
          type="submit"
          disabled={sending || !draft.trim()}
          aria-label="Enviar"
          className="w-9 h-9 rounded-full bg-[#073B2E] hover:bg-[#094D3C] dark:bg-white dark:hover:bg-emerald-50 text-white dark:text-[#061813] flex items-center justify-center shrink-0 transition-all active:scale-95 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
        >
          {sending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
        </button>
      </form>
    </aside>
  );
}
