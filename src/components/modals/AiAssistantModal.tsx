"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Database,
  Loader2,
  Mic,
  MicOff,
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
import { AI_PROVIDER } from "@/lib/constants/ai-assistant";
import type { AssistantExecutedAction } from "@/types/bunker-assistant";
import { BunkerVoiceOrb, type BunkerOrbMode } from "@/components/assistant/BunkerVoiceOrb";

interface AiAssistantModalProps {
  isOpen: boolean;
  onClose: () => void;
  activeClientId?: string | null;
  activeClientName?: string | null;
  onMutated?: () => void;
}

const BASE_SUGGESTIONS = [
  "Dame un resumen del CRM hoy",
  "¿Qué tareas y citas tengo pendientes?",
  "Regístrame un nuevo cliente potencial",
  "Últimos mensajes sin responder",
  "¿Cómo va mi pipeline?",
];

const MANAGER_EXTRA_SUGGESTION = "Resumen de campañas con inversión y leads";

/** Renderiza texto con negritas `**...**` y saltos de línea sin HTML inseguro. */
function FormattedAssistantText({ text }: { text: string }) {
  const lines = text.split("\n");
  return (
    <div className="space-y-1.5 text-xs sm:text-[13px] leading-relaxed text-emerald-50/95">
      {lines.map((line, idx) => {
        if (!line.trim()) return <div key={idx} className="h-1" />;
        const segments = line.split(/(\*\*[^*]+\*\*)/g);
        return (
          <p key={idx} className="whitespace-pre-wrap break-words">
            {segments.map((seg, sIdx) =>
              seg.startsWith("**") && seg.endsWith("**") && seg.length > 4 ? (
                <strong key={sIdx} className="font-bold text-white">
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

function ActionChips({ actions }: { actions: AssistantExecutedAction[] }) {
  if (actions.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-1.5 mb-2.5">
      {actions.map((action, idx) => (
        <span
          key={`${action.tool}-${idx}`}
          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-semibold border ${
            !action.ok
              ? "bg-rose-500/15 text-rose-200 border-rose-400/30"
              : action.mutated
              ? "bg-emerald-500/20 text-emerald-200 border-emerald-400/35"
              : "bg-white/10 text-emerald-100/80 border-white/15"
          }`}
        >
          {action.mutated && action.ok ? (
            <CheckCircle2 className="w-3 h-3 text-emerald-300 shrink-0" />
          ) : (
            <Database className="w-2.5 h-2.5 shrink-0 opacity-80" />
          )}
          <span className="truncate max-w-[240px]">{action.label}</span>
        </span>
      ))}
    </div>
  );
}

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
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const lastSpokenMessageIdRef = useRef<string | null>(null);
  const triggeredByVoiceRef = useRef(false);

  const effectiveClientId = user?.isClientUser ? user.clientId : activeClientId;
  const effectiveBrandName = user?.isClientUser ? user.clientName || "Mi Empresa" : activeClientName;
  const canViewCampaigns = !user?.isClientUser || Boolean(user?.isClientOwner);

  const {
    messages,
    sending,
    error,
    statusLoaded,
    aiConfigured,
    provider,
    model,
    sendMessage,
    resetChat,
  } = useBunkerAssistant({
    isOpen,
    activeClientId: effectiveClientId,
    onMutated,
  });

  const handleVoiceTranscript = useCallback(
    (spokenText: string) => {
      triggeredByVoiceRef.current = true;
      void sendMessage(spokenText);
    },
    [sendMessage]
  );

  const voice = useAssistantVoice({ onTranscriptReady: handleVoiceTranscript });
  const { stopListening, stopSpeaking, speakReply, speechOutputEnabled } = voice;

  // Leer en voz alta la nueva respuesta cuando el usuario habló o dejó la voz activada
  useEffect(() => {
    if (!isOpen || messages.length === 0) return;
    const latest = messages[messages.length - 1];
    if (latest.role !== "assistant" || latest.id === lastSpokenMessageIdRef.current) return;
    lastSpokenMessageIdRef.current = latest.id;
    if (triggeredByVoiceRef.current && speechOutputEnabled) {
      speakReply(latest.content);
    }
    triggeredByVoiceRef.current = false;
  }, [isOpen, messages, speakReply, speechOutputEnabled]);

  // Detener micrófono y lectura al cerrar el modal
  useEffect(() => {
    if (!isOpen) {
      stopListening();
      stopSpeaking();
    }
  }, [isOpen, stopListening, stopSpeaking]);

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

  const statusText = voice.isListening
    ? "Escuchando… habla ahora"
    : voice.isTranscribing
    ? "Transcribiendo tu voz…"
    : sending
    ? "Consultando y ejecutando en el CRM…"
    : voice.isSpeaking
    ? "Respondiendo…"
    : "Toca el orbe para hablar o escribe abajo";

  const suggestions = canViewCampaigns
    ? [...BASE_SUGGESTIONS, MANAGER_EXTRA_SUGGESTION]
    : BASE_SUGGESTIONS;

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const text = draft.trim();
    if (!text || sending) return;
    voice.stopSpeaking();
    triggeredByVoiceRef.current = false;
    setDraft("");
    await sendMessage(text);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void handleSubmit();
    }
  };

  const handleOrbClick = () => {
    if (voice.isSpeaking) {
      voice.stopSpeaking();
      return;
    }
    if (voice.voiceSupported) {
      voice.toggleListening();
    } else {
      inputRef.current?.focus();
    }
  };

  const providerLabel = provider === AI_PROVIDER.GEMINI ? "Gemini" : "OpenAI";

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/65 backdrop-blur-md animate-in fade-in duration-150">
      {/* Fondo clickeable para cerrar */}
      <button
        type="button"
        aria-label="Cerrar fondo de Bunker Assistant"
        onClick={onClose}
        className="fixed inset-0 cursor-default"
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-label="Bunker Assistant"
        className="relative z-10 w-full sm:max-w-xl h-[92dvh] sm:h-[710px] max-h-[94dvh] rounded-t-[32px] sm:rounded-[32px] overflow-hidden border border-emerald-400/25 shadow-[0_24px_80px_rgba(0,0,0,0.65)] bg-[#061813]/95 backdrop-blur-2xl text-white flex flex-col animate-in slide-in-from-bottom-5 sm:zoom-in-95 duration-200"
      >
        {/* Resplandor ambiental estilo Siri */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 left-1/2 -translate-x-1/2 w-[380px] h-[220px] rounded-full blur-3xl opacity-45"
          style={{
            background:
              "radial-gradient(circle, rgba(16,185,129,0.55) 0%, rgba(245,158,11,0.28) 45%, transparent 72%)",
          }}
        />

        {/* Barra superior minimalista */}
        <div className="relative z-10 px-4 sm:px-5 pt-4 pb-3 flex items-center justify-between gap-2 border-b border-white/10 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-xs sm:text-sm font-black tracking-tight text-white truncate">
              Bunker Assistant
            </span>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/10 border border-white/15 text-[10px] font-semibold text-emerald-100/90 truncate max-w-[170px]">
              <Building2 className="w-2.5 h-2.5 text-amber-300 shrink-0" />
              <span className="truncate">{effectiveBrandName || "Vista general"}</span>
            </span>
            {statusLoaded && aiConfigured && (
              <span className="hidden sm:inline-flex px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-400/25 text-[10px] font-semibold text-emerald-200">
                {providerLabel} · {model}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                if (voice.speechOutputEnabled) voice.stopSpeaking();
                voice.setSpeechOutputEnabled(!voice.speechOutputEnabled);
              }}
              title={
                voice.speechOutputEnabled
                  ? "Respuesta con voz activada (clic para silenciar)"
                  : "Respuesta hablada silenciada (clic para activar)"
              }
              aria-label="Alternar respuesta hablada"
              className={`w-8 h-8 rounded-full border flex items-center justify-center transition-colors cursor-pointer ${
                voice.speechOutputEnabled
                  ? "bg-emerald-500/20 border-emerald-400/35 text-emerald-200 hover:bg-emerald-500/30"
                  : "bg-white/10 border-white/15 text-white/60 hover:text-white"
              }`}
            >
              {voice.speechOutputEnabled ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
            </button>

            {messages.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  voice.stopSpeaking();
                  resetChat();
                }}
                disabled={sending}
                title="Nueva conversación"
                aria-label="Nueva conversación"
                className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 text-white/80 hover:text-white flex items-center justify-center transition-colors cursor-pointer disabled:opacity-40"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar Bunker Assistant"
              className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 text-white/85 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Aviso claro si falta configurar la clave en servidor */}
        {statusLoaded && !aiConfigured && (
          <div className="relative z-10 mx-4 mt-3 p-3 rounded-2xl bg-amber-500/15 border border-amber-400/35 text-amber-100 text-xs flex items-start gap-2.5 shrink-0">
            <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              Falta configurar <code className="font-mono font-semibold text-white">GEMINI_API_KEY</code> en Dokploy
              para que Bunker Assistant responda y ejecute acciones.
            </p>
          </div>
        )}

        {/* Escenario interactivo: Orbe Siri + Conversación */}
        <div className="relative z-10 flex-1 overflow-y-auto px-4 sm:px-5 py-4 space-y-4">
          {messages.length === 0 ? (
            /* Modo Siri de bienvenida centrado */
            <div className="min-h-full flex flex-col items-center justify-center text-center py-4 space-y-6">
              <button
                type="button"
                onClick={handleOrbClick}
                aria-label={voice.isListening ? "Detener micrófono" : "Hablar con Bunker Assistant"}
                className="relative rounded-full focus:outline-hidden focus-visible:ring-4 focus-visible:ring-emerald-400/50 transition-transform duration-200 hover:scale-105 active:scale-95 cursor-pointer"
              >
                <BunkerVoiceOrb
                  mode={orbMode}
                  size="lg"
                  centerIcon={voice.isListening ? "waves" : "mic"}
                />
              </button>

              <div className="space-y-1.5 max-w-md">
                <h2 className="text-xl sm:text-2xl font-black tracking-tight bg-gradient-to-r from-white via-emerald-100 to-amber-200 bg-clip-text text-transparent">
                  {voice.isListening ? "Te escucho…" : "¿En qué te ayudo hoy?"}
                </h2>
                <p className="text-xs text-emerald-100/75 font-medium">{statusText}</p>
                {voice.interimTranscript && (
                  <p className="mt-2 px-4 py-2 rounded-2xl bg-white/10 border border-emerald-400/30 text-sm text-white font-medium italic animate-in fade-in">
                    «{voice.interimTranscript}»
                  </p>
                )}
              </div>

              {/* Comandos rápidos */}
              <div className="w-full max-w-md space-y-2 pt-1">
                <p className="text-[10px] font-bold uppercase tracking-widest text-emerald-200/60">
                  Prueba decir o tocar
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  {suggestions.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      disabled={sending}
                      onClick={() => {
                        triggeredByVoiceRef.current = false;
                        void sendMessage(prompt);
                      }}
                      className="px-3.5 py-2 rounded-full bg-white/[0.08] hover:bg-emerald-500/20 border border-white/15 hover:border-emerald-400/40 text-xs font-medium text-emerald-50 transition-all cursor-pointer disabled:opacity-50"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            /* Conversación activa con mini-orbe Siri reactivo en cabecera */
            <>
              <div className="sticky top-0 z-10 -mx-1 px-3 py-2 rounded-2xl bg-[#061813]/85 backdrop-blur-md border border-white/10 flex items-center gap-3">
                <button
                  type="button"
                  onClick={handleOrbClick}
                  aria-label={voice.isListening ? "Detener micrófono" : "Hablar con Bunker Assistant"}
                  className="shrink-0 rounded-full transition-transform hover:scale-105 active:scale-95 cursor-pointer"
                >
                  <BunkerVoiceOrb
                    mode={orbMode}
                    size="sm"
                    centerIcon={voice.isListening ? "waves" : "mic"}
                  />
                </button>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-bold text-white truncate">{statusText}</p>
                  {voice.interimTranscript ? (
                    <p className="text-xs text-emerald-200 italic truncate">«{voice.interimTranscript}»</p>
                  ) : (
                    <p className="text-[11px] text-emerald-100/65 truncate">
                      Puedo buscar, resumir, crear y editar todo en tu CRM.
                    </p>
                  )}
                </div>
              </div>

              <div className="space-y-3.5 pt-1">
                {messages.map((msg) =>
                  msg.role === "user" ? (
                    <div key={msg.id} className="flex justify-end">
                      <div className="max-w-[84%] rounded-2xl rounded-tr-sm px-4 py-2.5 bg-gradient-to-br from-emerald-600 to-[#0B5C47] text-white text-xs sm:text-[13px] leading-relaxed whitespace-pre-wrap shadow-md border border-emerald-400/25">
                        {msg.content}
                      </div>
                    </div>
                  ) : (
                    <div key={msg.id} className="flex justify-start">
                      <div className="max-w-[92%] rounded-2xl rounded-tl-sm p-3.5 bg-white/[0.08] border border-white/12 shadow-sm">
                        {msg.actions && msg.actions.length > 0 && <ActionChips actions={msg.actions} />}
                        <FormattedAssistantText text={msg.content} />
                      </div>
                    </div>
                  )
                )}

                {(sending || voice.isTranscribing) && (
                  <div className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-2xl bg-white/[0.06] border border-white/10 w-fit text-xs text-emerald-100/85 animate-in fade-in">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-300" />
                    <span>{voice.isTranscribing ? "Transcribiendo voz…" : "Trabajando en el CRM…"}</span>
                  </div>
                )}
              </div>
            </>
          )}

          {(error || voice.voiceError) && (
            <div
              role="alert"
              className="p-3.5 rounded-2xl bg-rose-500/15 border border-rose-400/35 text-rose-100 text-xs flex items-start gap-2.5"
            >
              <AlertTriangle className="w-4 h-4 text-rose-300 shrink-0 mt-0.5" />
              <p className="leading-relaxed">{error || voice.voiceError}</p>
            </div>
          )}

          <div ref={scrollEndRef} />
        </div>

        {/* Barra inferior de voz + escritura */}
        <form
          onSubmit={handleSubmit}
          className="relative z-10 p-3 sm:p-4 pb-[calc(0.85rem+env(safe-area-inset-bottom))] sm:pb-4 bg-[#04120E]/90 border-t border-white/10 shrink-0"
        >
          <div className="flex items-end gap-2">
            {voice.voiceSupported && (
              <button
                type="button"
                onClick={voice.toggleListening}
                disabled={sending || voice.isTranscribing}
                aria-label={voice.isListening ? "Detener dictado" : "Hablar por micrófono"}
                title={voice.isListening ? "Detener y enviar" : "Hablar con Bunker Assistant"}
                className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 transition-all active:scale-95 cursor-pointer disabled:opacity-45 ${
                  voice.isListening
                    ? "bg-rose-500 hover:bg-rose-600 text-white shadow-[0_0_24px_rgba(244,63,94,0.6)] animate-pulse"
                    : "bg-gradient-to-br from-emerald-500 to-amber-500 hover:brightness-110 text-[#04120E] shadow-[0_0_20px_rgba(16,185,129,0.35)]"
                }`}
              >
                {voice.isListening ? (
                  <Square className="w-4 h-4 fill-current" />
                ) : (
                  <Mic className="w-5 h-5 stroke-[2.2]" />
                )}
              </button>
            )}

            <textarea
              ref={inputRef}
              rows={1}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={handleKeyDown}
              disabled={sending}
              placeholder={
                voice.isListening
                  ? "Escuchando… toca el cuadrado rojo para enviar"
                  : "Habla o escribe: ej. Registra a Carlos Gómez +57300..."
              }
              className="flex-1 bg-white/[0.08] border border-white/15 rounded-2xl px-3.5 py-2.5 text-sm sm:text-xs text-white placeholder:text-emerald-100/45 focus:outline-hidden focus:border-emerald-400/70 focus:bg-white/[0.11] resize-none max-h-28 leading-relaxed transition-colors"
            />

            <button
              type="submit"
              disabled={sending || !draft.trim()}
              aria-label="Enviar mensaje"
              className="w-11 h-11 rounded-2xl bg-white hover:bg-emerald-50 text-[#061813] flex items-center justify-center shrink-0 shadow-xs transition-all active:scale-95 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer"
            >
              {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            </button>
          </div>

          <div className="flex items-center justify-between text-[10px] text-emerald-100/50 mt-2 px-1">
            <span>
              {voice.voiceSupported
                ? "Toca el micrófono o el orbe para hablar, o escribe tu instrucción."
                : "Escribe tu instrucción; todas las acciones quedan auditadas."}
            </span>
            {!voice.voiceSupported && <MicOff className="w-3 h-3 opacity-60" />}
          </div>
        </form>
      </div>
    </div>
  );
}
