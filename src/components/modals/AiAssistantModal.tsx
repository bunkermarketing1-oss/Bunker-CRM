"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Bot,
  Building2,
  CheckCircle2,
  Database,
  Loader2,
  RotateCcw,
  Send,
  Sparkles,
  X,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { useBunkerAssistant } from "@/hooks/useBunkerAssistant";
import { AI_PROVIDER } from "@/lib/constants/ai-assistant";
import type { AssistantExecutedAction } from "@/types/bunker-assistant";

interface AiAssistantModalProps {
  isOpen: boolean;
  onClose: () => void;
  activeClientId?: string | null;
  activeClientName?: string | null;
  onMutated?: () => void;
}

const BASE_SUGGESTIONS = [
  "Dame un resumen general del CRM de los últimos 7 días",
  "¿Qué tareas pendientes y citas tengo próximas?",
  "Regístrame un nuevo cliente potencial",
  "Muéstrame los últimos mensajes entrantes",
  "¿Cómo va mi pipeline de oportunidades?",
];

const MANAGER_EXTRA_SUGGESTION = "Dame un resumen de campañas con inversión y leads";

/** Renderiza texto con negritas `**...**` y saltos de línea sin usar HTML inseguro. */
function FormattedAssistantText({ text }: { text: string }) {
  const lines = text.split("\n");
  return (
    <div className="space-y-1.5 text-xs sm:text-[13px] leading-relaxed">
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

function ActionChips({ actions }: { actions: AssistantExecutedAction[] }) {
  if (actions.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-1.5 mb-2">
      {actions.map((action, idx) => (
        <span
          key={`${action.tool}-${idx}`}
          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
            !action.ok
              ? "bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border-rose-200 dark:border-rose-800/60"
              : action.mutated
              ? "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 border-emerald-200 dark:border-emerald-800/60"
              : "bg-[#F2F4F7] dark:bg-[#1E222B] text-[#475467] dark:text-[#94A3B8] border-[#E2E5EB] dark:border-[#2A2F3A]"
          }`}
        >
          {action.mutated && action.ok ? (
            <CheckCircle2 className="w-3 h-3 text-emerald-600 dark:text-emerald-400 shrink-0" />
          ) : (
            <Database className="w-2.5 h-2.5 shrink-0 opacity-75" />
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

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  useEffect(() => {
    if (isOpen) {
      setTimeout(() => inputRef.current?.focus(), 60);
    }
  }, [isOpen]);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, sending, error]);

  if (!isOpen) return null;

  const suggestions = canViewCampaigns
    ? [...BASE_SUGGESTIONS, MANAGER_EXTRA_SUGGESTION]
    : BASE_SUGGESTIONS;

  const handleSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    const text = draft.trim();
    if (!text || sending) return;
    setDraft("");
    await sendMessage(text);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  const providerLabel = provider === AI_PROVIDER.GEMINI ? "Google Gemini" : "OpenAI";

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/55 backdrop-blur-xs animate-in fade-in duration-150">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Bunker Assistant"
        className="bg-white dark:bg-[#121417] border border-[#E2E5EB] dark:border-[#1F242D] rounded-t-[28px] sm:rounded-[28px] w-full sm:max-w-2xl h-[90dvh] sm:h-[680px] max-h-[92dvh] overflow-hidden shadow-2xl flex flex-col animate-in slide-in-from-bottom-4 sm:zoom-in-95 duration-200"
      >
        {/* Header */}
        <div className="p-4 sm:p-5 bg-gradient-to-r from-[#073B2E] via-[#094737] to-[#04241C] text-white flex items-start justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-white/15 border border-white/20 flex items-center justify-center text-emerald-200 shrink-0 shadow-xs">
              <Bot className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-sm sm:text-base font-black tracking-tight">Bunker Assistant</h2>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-white/15 text-emerald-100 border border-white/15">
                  Asistente CRM
                </span>
              </div>
              <div className="flex items-center gap-2 flex-wrap mt-1 text-[11px] text-emerald-100/85">
                <span className="inline-flex items-center gap-1 truncate max-w-[220px]">
                  <Building2 className="w-3 h-3 shrink-0" />
                  {effectiveBrandName ? `Marca: ${effectiveBrandName}` : "Vista general de agencia"}
                </span>
                {statusLoaded && aiConfigured && (
                  <>
                    <span className="opacity-50">·</span>
                    <span className="truncate opacity-85">
                      {providerLabel} ({model})
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {messages.length > 0 && (
              <button
                type="button"
                onClick={resetChat}
                disabled={sending}
                title="Nueva conversación"
                aria-label="Nueva conversación"
                className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center transition-colors cursor-pointer disabled:opacity-50"
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar Bunker Assistant"
              className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Aviso claro si aún falta configurar clave en Dokploy (Regla 0.1) */}
        {statusLoaded && !aiConfigured && (
          <div className="mx-4 mt-4 p-3 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 text-amber-900 dark:text-amber-200 text-xs flex items-start gap-2.5 shrink-0">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              Falta configurar <code className="font-mono font-semibold">GEMINI_API_KEY</code> en el servidor (Dokploy)
              para que Bunker Assistant pueda responder y ejecutar acciones.
            </p>
          </div>
        )}

        {/* Área de conversación */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 bg-[#F8F9FA]/70 dark:bg-[#0C0D12]/60">
          {messages.length === 0 ? (
            <div className="py-4 sm:py-6 space-y-5">
              <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#161920] border border-[#E2E5EB] dark:border-[#1F242D] shadow-2xs space-y-2">
                <div className="flex items-center gap-2 text-xs font-extrabold text-[#073B2E] dark:text-emerald-400">
                  <Sparkles className="w-4 h-4" />
                  <span>¿Qué puedo hacer por ti en el CRM?</span>
                </div>
                <p className="text-xs text-[#475467] dark:text-[#94A3B8] leading-relaxed">
                  Pídeme en lenguaje natural lo que necesites: <strong>resúmenes del negocio</strong>,{" "}
                  <strong>buscar o registrar clientes potenciales</strong>, <strong>editar datos o estados</strong>,{" "}
                  <strong>crear y completar tareas</strong>, <strong>agendar o reprogramar citas</strong>,{" "}
                  <strong>mover oportunidades en el pipeline</strong> y revisar mensajes o campañas.
                </p>
              </div>

              <div className="space-y-2">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#667085] px-1">
                  Prueba diciendo algo como:
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {suggestions.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      disabled={sending}
                      onClick={() => sendMessage(prompt)}
                      className="text-left p-3 rounded-2xl bg-white dark:bg-[#161920] hover:bg-emerald-50/60 dark:hover:bg-emerald-950/30 border border-[#E2E5EB] dark:border-[#242A35] hover:border-[#073B2E]/40 text-xs font-medium text-[#101828] dark:text-[#E2E8F0] transition-all shadow-2xs cursor-pointer disabled:opacity-50"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            messages.map((msg) =>
              msg.role === "user" ? (
                <div key={msg.id} className="flex justify-end">
                  <div className="max-w-[85%] rounded-2xl rounded-tr-sm px-4 py-2.5 bg-[#073B2E] text-white text-xs sm:text-[13px] leading-relaxed whitespace-pre-wrap shadow-xs">
                    {msg.content}
                  </div>
                </div>
              ) : (
                <div key={msg.id} className="flex items-start gap-2.5">
                  <div className="w-7 h-7 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/60 text-[#073B2E] dark:text-emerald-400 flex items-center justify-center shrink-0 mt-0.5">
                    <Bot className="w-4 h-4" />
                  </div>
                  <div className="flex-1 min-w-0 max-w-[90%] rounded-2xl rounded-tl-sm p-3.5 bg-white dark:bg-[#161920] border border-[#E2E5EB] dark:border-[#242A35] text-[#344054] dark:text-[#CBD5E1] shadow-2xs">
                    {msg.actions && msg.actions.length > 0 && <ActionChips actions={msg.actions} />}
                    <FormattedAssistantText text={msg.content} />
                  </div>
                </div>
              )
            )
          )}

          {sending && (
            <div className="flex items-start gap-2.5 animate-in fade-in duration-150">
              <div className="w-7 h-7 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/60 text-[#073B2E] dark:text-emerald-400 flex items-center justify-center shrink-0">
                <Loader2 className="w-4 h-4 animate-spin" />
              </div>
              <div className="rounded-2xl rounded-tl-sm px-4 py-3 bg-white dark:bg-[#161920] border border-[#E2E5EB] dark:border-[#242A35] text-xs text-[#667085] dark:text-[#94A3B8] shadow-2xs">
                Consultando y ejecutando en el CRM…
              </div>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="p-3.5 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 text-rose-800 dark:text-rose-200 text-xs flex items-start gap-2.5"
            >
              <AlertTriangle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
              <p className="leading-relaxed">{error}</p>
            </div>
          )}

          <div ref={scrollEndRef} />
        </div>

        {/* Barra de entrada */}
        <form
          onSubmit={handleSubmit}
          className="p-3 sm:p-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:pb-4 bg-white dark:bg-[#121417] border-t border-[#E2E5EB] dark:border-[#1F242D] shrink-0"
        >
          <div className="flex items-end gap-2">
            <textarea
              ref={inputRef}
              rows={1}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={handleKeyDown}
              disabled={sending}
              placeholder="Ej: Registra a Carlos Gómez +573001234567 o dame el resumen de hoy..."
              className="flex-1 bg-[#F8F9FA] dark:bg-[#1A1D24] border border-[#E2E5EB] dark:border-[#2A2E37] rounded-2xl px-3.5 py-2.5 text-sm sm:text-xs text-[#101828] dark:text-white placeholder:text-[#8C929D] focus:outline-hidden focus:border-[#073B2E] dark:focus:border-emerald-500 resize-none max-h-32 leading-relaxed"
            />
            <button
              type="submit"
              disabled={sending || !draft.trim()}
              aria-label="Enviar mensaje a Bunker Assistant"
              className="w-10 h-10 rounded-2xl bg-[#073B2E] hover:bg-[#094D3C] text-white flex items-center justify-center shrink-0 shadow-xs transition-all active:scale-95 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
            >
              {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            </button>
          </div>
          <p className="text-[10px] text-[#8C929D] mt-1.5 px-1 hidden sm:block">
            Presiona Enter para enviar · Shift + Enter para salto de línea · Todas las ediciones quedan registradas en auditoría.
          </p>
        </form>
      </div>
    </div>
  );
}
