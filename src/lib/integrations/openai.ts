/**
 * Cliente mínimo de IA por REST (fetch, sin SDK) compatible con OpenAI y Google Gemini.
 * - OpenAI: `AI_API_KEY` o `OPENAI_API_KEY`
 * - Gemini: `GEMINI_API_KEY` (o `AI_API_KEY` que empiece por `AIza` / `AQ.` o `AI_PROVIDER=gemini`)
 */

function isGeminiApiKey(key: string): boolean {
  return key.startsWith("AIza") || key.startsWith("AQ.");
}

/**
 * Google retiró los modelos Gemini 2.0/2.5 para proyectos nuevos (devuelven HTTP 404).
 * Si en Dokploy quedó configurado uno de esos nombres anteriores, se actualiza automáticamente
 * al modelo activo por defecto (`gemini-3.5-flash-lite`) para evitar fallos en producción.
 */
const DEPRECATED_GEMINI_MODELS = new Set([
  "gemini-2.0-flash",
  "gemini-2.0-flash-lite",
  "gemini-2.5-flash",
  "gemini-2.5-flash-lite",
]);

function normalizeGeminiModel(raw?: string): string {
  const candidate = raw?.trim();
  if (!candidate) return DEFAULT_GEMINI_MODEL;
  if (DEPRECATED_GEMINI_MODELS.has(candidate.toLowerCase())) {
    return DEFAULT_GEMINI_MODEL;
  }
  return candidate;
}

import {
  AI_PROVIDER,
  DEFAULT_AI_MODEL,
  DEFAULT_GEMINI_MODEL,
  GEMINI_API_BASE_URL,
  OPENAI_CHAT_COMPLETIONS_URL,
  type AiProvider,
} from "@/lib/constants/ai-assistant";
import type { ChatMessage } from "@/lib/ai-assistant/prompt";

export interface AiConfig {
  apiKey: string | null;
  model: string;
  provider: AiProvider;
}

export function getAiConfig(): AiConfig {
  const explicitProvider = process.env.AI_PROVIDER?.trim().toLowerCase();
  const aiKey = process.env.AI_API_KEY?.trim();
  const openAiKey = process.env.OPENAI_API_KEY?.trim();
  const geminiKey = process.env.GEMINI_API_KEY?.trim();
  const explicitModel = process.env.AI_MODEL?.trim();
  const geminiModel = process.env.GEMINI_MODEL?.trim();

  if (aiKey) {
    const isGemini = explicitProvider === AI_PROVIDER.GEMINI || isGeminiApiKey(aiKey);
    return {
      apiKey: aiKey,
      provider: isGemini ? AI_PROVIDER.GEMINI : AI_PROVIDER.OPENAI,
      model: isGemini
        ? normalizeGeminiModel(explicitModel || geminiModel)
        : explicitModel || DEFAULT_AI_MODEL,
    };
  }

  if (openAiKey && explicitProvider !== AI_PROVIDER.GEMINI) {
    return {
      apiKey: openAiKey,
      provider: AI_PROVIDER.OPENAI,
      model: explicitModel || DEFAULT_AI_MODEL,
    };
  }

  if (geminiKey) {
    return {
      apiKey: geminiKey,
      provider: AI_PROVIDER.GEMINI,
      model: normalizeGeminiModel(explicitModel || geminiModel),
    };
  }

  return {
    apiKey: null,
    provider: explicitProvider === AI_PROVIDER.GEMINI ? AI_PROVIDER.GEMINI : AI_PROVIDER.OPENAI,
    model:
      explicitProvider === AI_PROVIDER.GEMINI
        ? normalizeGeminiModel(explicitModel || geminiModel)
        : explicitModel || DEFAULT_AI_MODEL,
  };
}

export interface ChatCompletionInput {
  apiKey: string;
  model: string;
  messages: ChatMessage[];
  maxOutputTokens: number;
  timeoutMs: number;
  provider?: AiProvider;
}

/** Solo uno de los dos viene definido. */
export interface ChatCompletionResult {
  text: string | null;
  error: string | null;
}

const failure = (error: string): ChatCompletionResult => ({ text: null, error });

interface OpenAiChatResponse {
  choices?: Array<{ message?: { content?: string | null; refusal?: string | null } }>;
  error?: { message?: string };
}

interface GeminiGenerateResponse {
  candidates?: Array<{
    content?: { parts?: Array<{ text?: string }> };
    finishReason?: string;
  }>;
  error?: { message?: string };
}

function detectProvider(input: ChatCompletionInput): AiProvider {
  if (input.provider) return input.provider;
  if (isGeminiApiKey(input.apiKey) || input.model.toLowerCase().startsWith("gemini")) {
    return AI_PROVIDER.GEMINI;
  }
  return AI_PROVIDER.OPENAI;
}

async function createGeminiCompletion(input: ChatCompletionInput): Promise<ChatCompletionResult> {
  const systemParts: string[] = [];
  const contents: Array<{ role: "user" | "model"; parts: Array<{ text: string }> }> = [];

  for (const msg of input.messages) {
    const content = msg.content.trim();
    if (!content) continue;
    if (msg.role === "system") {
      systemParts.push(content);
      continue;
    }
    const role: "user" | "model" = msg.role === "assistant" ? "model" : "user";
    const last = contents[contents.length - 1];
    // Gemini exige turnos válidos y agrupa mejor mensajes consecutivos del mismo rol.
    if (last && last.role === role) {
      last.parts.push({ text: content });
    } else {
      contents.push({ role, parts: [{ text: content }] });
    }
  }

  if (contents.length === 0) {
    return failure("No hay mensajes del usuario para responder.");
  }

  const generationConfig: {
    maxOutputTokens: number;
    thinkingConfig?: { thinkingBudget?: number; thinkingLevel?: string };
  } = { maxOutputTokens: input.maxOutputTokens };

  // Minimiza el pensamiento interno en respuestas cortas de webhook (8 s máx.) para evitar respuestas vacías o lentas.
  if (/^gemini-3/i.test(input.model)) {
    generationConfig.thinkingConfig = { thinkingLevel: "minimal" };
  } else if (/^gemini-2\.5-flash/i.test(input.model)) {
    generationConfig.thinkingConfig = { thinkingBudget: 0 };
  }

  const endpoint = `${GEMINI_API_BASE_URL}/${encodeURIComponent(input.model)}:generateContent?key=${encodeURIComponent(input.apiKey)}`;
  try {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...(systemParts.length > 0 ? { systemInstruction: { parts: [{ text: systemParts.join("\n\n") }] } } : {}),
        contents,
        generationConfig,
      }),
      signal: AbortSignal.timeout(input.timeoutMs),
    });
    const data: GeminiGenerateResponse = await res.json().catch(() => ({}));
    if (!res.ok) return failure(`Gemini respondió ${res.status}: ${data.error?.message ?? "sin detalle"}`);

    const parts = data.candidates?.[0]?.content?.parts ?? [];
    const text = parts.map((p) => p.text ?? "").join("").trim();
    return text ? { text, error: null } : failure("Gemini devolvió una respuesta vacía.");
  } catch (error) {
    const timedOut = error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
    if (timedOut) return failure(`Gemini no respondió en ${input.timeoutMs} ms.`);
    return failure(error instanceof Error ? error.message : "Fallo de conexión con Gemini");
  }
}

/** Pide una respuesta al modelo configurado (OpenAI o Gemini). Nunca lanza: un error o timeout vuelve en `error`. */
export async function createChatCompletion(input: ChatCompletionInput): Promise<ChatCompletionResult> {
  if (detectProvider(input) === AI_PROVIDER.GEMINI) {
    return createGeminiCompletion(input);
  }

  try {
    const res = await fetch(OPENAI_CHAT_COMPLETIONS_URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${input.apiKey}`, "Content-Type": "application/json" },
      // Sin `temperature`: los modelos de razonamiento la rechazan y AI_MODEL es configurable.
      // `max_completion_tokens` reemplaza a `max_tokens` (obsoleto) y lo aceptan todos.
      body: JSON.stringify({ model: input.model, messages: input.messages, max_completion_tokens: input.maxOutputTokens }),
      signal: AbortSignal.timeout(input.timeoutMs),
    });
    const data: OpenAiChatResponse = await res.json().catch(() => ({}));
    if (!res.ok) return failure(`OpenAI respondió ${res.status}: ${data.error?.message ?? "sin detalle"}`);

    const message = data.choices?.[0]?.message;
    if (message?.refusal) return failure("El modelo se negó a responder.");
    const text = message?.content?.trim();
    return text ? { text, error: null } : failure("El modelo devolvió una respuesta vacía.");
  } catch (error) {
    const timedOut = error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
    if (timedOut) return failure(`OpenAI no respondió en ${input.timeoutMs} ms.`);
    return failure(error instanceof Error ? error.message : "Fallo de conexión con OpenAI");
  }
}

/**
 * Transcribe un archivo de audio (MP3, WAV, etc.) a texto en español utilizando Whisper (OpenAI)
 * o comprensión de audio nativa de Gemini si se usa `GEMINI_API_KEY`.
 */
export async function transcribeAudio(
  audioBuffer: Buffer,
  filename = "call.mp3",
  mimeType = "audio/mpeg"
): Promise<{ text: string | null; error: string | null }> {
  const { apiKey, provider, model } = getAiConfig();
  if (!apiKey) {
    return { text: null, error: "Falta configurar AI_API_KEY (OpenAI) o GEMINI_API_KEY en el servidor." };
  }

  if (provider === AI_PROVIDER.GEMINI) {
    try {
      const endpoint = `${GEMINI_API_BASE_URL}/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const generationConfig = /^gemini-3/i.test(model)
        ? { thinkingConfig: { thinkingLevel: "minimal" } }
        : /^gemini-2\.5-flash/i.test(model)
          ? { thinkingConfig: { thinkingBudget: 0 } }
          : undefined;
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [
            {
              role: "user",
              parts: [
                {
                  text: "Transcribe literalmente en español el siguiente audio sin agregar comentarios ni encabezados.",
                },
                {
                  inlineData: {
                    mimeType,
                    data: audioBuffer.toString("base64"),
                  },
                },
              ],
            },
          ],
          ...(generationConfig ? { generationConfig } : {}),
        }),
        signal: AbortSignal.timeout(60000),
      });
      const data: GeminiGenerateResponse = await res.json().catch(() => ({}));
      if (!res.ok) {
        return { text: null, error: `Gemini respondió ${res.status}: ${data.error?.message ?? "Error en transcripción"}` };
      }
      const text = (data.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? "").join("").trim();
      return { text, error: null };
    } catch (error) {
      const timedOut = error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
      if (timedOut) return { text: null, error: "Gemini excedió el tiempo límite de 60 segundos al transcribir." };
      return { text: null, error: error instanceof Error ? error.message : "Error inesperado al transcribir con Gemini" };
    }
  }

  try {
    const formData = new FormData();
    const blob = new Blob([new Uint8Array(audioBuffer)], { type: mimeType });
    formData.append("file", blob, filename);
    formData.append("model", "whisper-1");
    formData.append("language", "es");

    const res = await fetch("https://api.openai.com/v1/audio/transcriptions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
      },
      body: formData,
      signal: AbortSignal.timeout(60000), // 60 segundos timeout para audio
    });

    const data = (await res.json().catch(() => ({}))) as { text?: string; error?: { message?: string } };
    if (!res.ok) {
      return { text: null, error: `Whisper respondió ${res.status}: ${data.error?.message ?? "Error en transcripción"}` };
    }

    return { text: data.text?.trim() ?? "", error: null };
  } catch (error) {
    const timedOut = error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
    if (timedOut) return { text: null, error: "OpenAI Whisper excedió el tiempo límite de 60 segundos." };
    return { text: null, error: error instanceof Error ? error.message : "Error inesperado al transcribir audio" };
  }
}
