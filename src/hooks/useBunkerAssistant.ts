"use client";

import { useCallback, useEffect, useState } from "react";
import { AI_PROVIDER, DEFAULT_GEMINI_MODEL, type AiProvider } from "@/lib/constants/ai-assistant";
import { MAX_ASSISTANT_HISTORY_MESSAGES } from "@/lib/constants/bunker-assistant";
import type {
  AssistantChatMessage,
  AssistantChatResponse,
  AssistantStatusResponse,
} from "@/types/bunker-assistant";

export interface UseBunkerAssistantOptions {
  isOpen: boolean;
  activeClientId: string | null;
  onMutated?: () => void;
}

export interface UseBunkerAssistantResult {
  messages: AssistantChatMessage[];
  sending: boolean;
  error: string | null;
  statusLoaded: boolean;
  aiConfigured: boolean;
  provider: AiProvider;
  model: string;
  sendMessage: (text: string) => Promise<void>;
  resetChat: () => void;
}

function makeMessageId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Estado y comunicación de Bunker Assistant contra `/api/ai/chat`.
 * Reinicia el hilo automáticamente al cambiar de marca para mantener aislamiento estricto (Regla 0).
 */
export function useBunkerAssistant({
  isOpen,
  activeClientId,
  onMutated,
}: UseBunkerAssistantOptions): UseBunkerAssistantResult {
  const [messages, setMessages] = useState<AssistantChatMessage[]>([]);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [statusLoaded, setStatusLoaded] = useState(false);
  const [aiConfigured, setAiConfigured] = useState(true);
  const [provider, setProvider] = useState<AiProvider>(AI_PROVIDER.GEMINI);
  const [model, setModel] = useState<string>(DEFAULT_GEMINI_MODEL);

  // Al cambiar de marca, limpiamos la conversación para no arrastrar contexto de otra empresa.
  useEffect(() => {
    setMessages([]);
    setError(null);
  }, [activeClientId]);

  useEffect(() => {
    if (!isOpen || statusLoaded) return;
    let cancelled = false;

    fetch("/api/ai/chat", { cache: "no-store" })
      .then((res) => res.json())
      .then((json: AssistantStatusResponse) => {
        if (cancelled || !json.success) return;
        setAiConfigured(json.aiConfigured);
        setProvider(json.provider);
        setModel(json.model);
        setStatusLoaded(true);
      })
      .catch(() => {
        if (!cancelled) setStatusLoaded(true);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, statusLoaded]);

  const resetChat = useCallback(() => {
    setMessages([]);
    setError(null);
  }, []);

  const sendMessage = useCallback(
    async (rawText: string) => {
      const trimmed = rawText.trim();
      if (!trimmed || sending) return;

      const userMsg: AssistantChatMessage = {
        id: makeMessageId("user"),
        role: "user",
        content: trimmed,
        createdAt: new Date().toISOString(),
      };

      const nextHistory = [...messages, userMsg];
      setMessages(nextHistory);
      setSending(true);
      setError(null);

      try {
        const timezone =
          typeof Intl !== "undefined" ? Intl.DateTimeFormat().resolvedOptions().timeZone : undefined;

        const payloadMessages = nextHistory
          .slice(-MAX_ASSISTANT_HISTORY_MESSAGES)
          .map((m) => ({ role: m.role, content: m.content }));

        const res = await fetch("/api/ai/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            messages: payloadMessages,
            clientId: activeClientId,
            timezone,
          }),
        });

        const data: AssistantChatResponse = await res.json().catch(() => ({
          success: false,
          error: "No se pudo leer la respuesta del servidor.",
        }));

        if (data.provider) setProvider(data.provider);
        if (data.model) setModel(data.model);

        if (!res.ok || !data.success) {
          setError(data.error || "No fue posible procesar tu solicitud en este momento.");
          if (data.mutated) onMutated?.();
          return;
        }

        const assistantMsg: AssistantChatMessage = {
          id: makeMessageId("assistant"),
          role: "assistant",
          content: data.reply || "Listo.",
          actions: data.actions,
          createdAt: new Date().toISOString(),
        };

        setMessages((prev) => [...prev, assistantMsg]);
        if (data.mutated) {
          onMutated?.();
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : "Error de conexión con Bunker Assistant.");
      } finally {
        setSending(false);
      }
    },
    [messages, sending, activeClientId, onMutated]
  );

  return {
    messages,
    sending,
    error,
    statusLoaded,
    aiConfigured,
    provider,
    model,
    sendMessage,
    resetChat,
  };
}
