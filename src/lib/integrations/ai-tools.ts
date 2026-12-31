/**
 * Cliente REST multi-proveedor (Google Gemini y OpenAI) con soporte de Function Calling / Tools.
 * Permite ejecutar un bucle de agente: el modelo pide herramientas del CRM, el servidor las ejecuta
 * aplicando aislamiento multi-tenant y devuelve los resultados para formular la respuesta final.
 */

import {
  AI_PROVIDER,
  GEMINI_API_BASE_URL,
  OPENAI_CHAT_COMPLETIONS_URL,
  type AiProvider,
} from "@/lib/constants/ai-assistant";

export interface AiToolPropertySchema {
  type: "string" | "number" | "integer" | "boolean" | "array" | "object";
  description: string;
  enum?: readonly string[];
  items?: AiToolPropertySchema;
}

export interface AiToolDeclaration {
  name: string;
  description: string;
  parameters: {
    type: "object";
    properties: Record<string, AiToolPropertySchema>;
    required?: readonly string[];
  };
}

export interface AiToolCall {
  id: string;
  name: string;
  args: Record<string, unknown>;
  /** Firma obligatoria en modelos Gemini 3.x que debe reenviarse en el turno siguiente tras functionCall. */
  thoughtSignature?: string;
}

export type AiAgentTurn =
  | { role: "user"; text: string }
  | { role: "assistant"; text: string }
  | { role: "assistant_tool_calls"; text?: string; calls: AiToolCall[] }
  | { role: "tool_result"; callId: string; name: string; result: unknown };

export interface RunToolTurnInput {
  apiKey: string;
  model: string;
  provider: AiProvider;
  systemPrompt: string;
  turns: AiAgentTurn[];
  tools: readonly AiToolDeclaration[];
  maxOutputTokens: number;
  timeoutMs: number;
}

export interface RunToolTurnResult {
  text: string | null;
  toolCalls: AiToolCall[];
  error: string | null;
}

function humanizeProviderError(provider: AiProvider, status: number, rawMessage?: string): string {
  const lower = (rawMessage ?? "").toLowerCase();
  if (provider === AI_PROVIDER.GEMINI) {
    if (status === 402 || lower.includes("prepayment") || lower.includes("billing")) {
      return "Falta activar o confirmar la facturación prepago de Google Gemini en aistudio.google.com/billing para que el asistente pueda responder.";
    }
    if (status === 401 || status === 403) {
      return "La clave de Google Gemini no tiene permiso o tiene una verificación pendiente en Google AI Studio.";
    }
    if (status === 429) {
      return "Se alcanzó temporalmente el límite de solicitudes de Google Gemini. Intenta de nuevo en unos segundos.";
    }
  } else {
    if (status === 401) {
      return "La clave de OpenAI configurada en el servidor no es válida o venció.";
    }
    if (status === 429) {
      return "Se alcanzó el límite o cuota de OpenAI. Revisa el saldo en platform.openai.com o intenta en unos segundos.";
    }
  }
  return `${provider === AI_PROVIDER.GEMINI ? "Gemini" : "OpenAI"} respondió con error (${status}). Intenta de nuevo.`;
}

function toGeminiSchema(schema: AiToolPropertySchema): Record<string, unknown> {
  const out: Record<string, unknown> = {
    type: schema.type.toUpperCase(),
    description: schema.description,
  };
  if (schema.enum && schema.enum.length > 0) {
    out.enum = [...schema.enum];
  }
  if (schema.items) {
    out.items = toGeminiSchema(schema.items);
  }
  return out;
}

interface GeminiFunctionCallPart {
  text?: string;
  thoughtSignature?: string;
  functionCall?: {
    id?: string;
    name?: string;
    args?: Record<string, unknown>;
  };
}

interface GeminiToolResponse {
  candidates?: Array<{
    content?: { parts?: GeminiFunctionCallPart[] };
    finishReason?: string;
  }>;
  error?: { message?: string };
}

async function runGeminiToolTurn(input: RunToolTurnInput): Promise<RunToolTurnResult> {
  const contents: Array<{ role: "user" | "model"; parts: Array<Record<string, unknown>> }> = [];

  for (const turn of input.turns) {
    if (turn.role === "user") {
      contents.push({ role: "user", parts: [{ text: turn.text }] });
    } else if (turn.role === "assistant") {
      contents.push({ role: "model", parts: [{ text: turn.text }] });
    } else if (turn.role === "assistant_tool_calls") {
      const parts: Array<Record<string, unknown>> = [];
      if (turn.text) parts.push({ text: turn.text });
      for (const call of turn.calls) {
        parts.push({
          functionCall: {
            ...(call.id ? { id: call.id } : {}),
            name: call.name,
            args: call.args,
          },
          ...(call.thoughtSignature ? { thoughtSignature: call.thoughtSignature } : {}),
        });
      }
      contents.push({ role: "model", parts });
    } else if (turn.role === "tool_result") {
      const responsePart = {
        functionResponse: {
          ...(turn.callId ? { id: turn.callId } : {}),
          name: turn.name,
          response:
            typeof turn.result === "object" && turn.result !== null && !Array.isArray(turn.result)
              ? turn.result
              : { result: turn.result },
        },
      };
      // Gemini exige agrupar respuestas de herramientas paralelas en un mismo turno "user".
      const prev = contents[contents.length - 1];
      if (prev && prev.role === "user" && prev.parts.every((p) => "functionResponse" in p)) {
        prev.parts.push(responsePart);
      } else {
        contents.push({ role: "user", parts: [responsePart] });
      }
    }
  }

  const functionDeclarations = input.tools.map((tool) => {
    const properties: Record<string, unknown> = {};
    for (const [key, prop] of Object.entries(tool.parameters.properties)) {
      properties[key] = toGeminiSchema(prop);
    }
    return {
      name: tool.name,
      description: tool.description,
      parameters: {
        type: "OBJECT",
        properties,
        ...(tool.parameters.required?.length ? { required: [...tool.parameters.required] } : {}),
      },
    };
  });

  const generationConfig: {
    maxOutputTokens: number;
    thinkingConfig?: { thinkingBudget?: number; thinkingLevel?: string };
  } = { maxOutputTokens: input.maxOutputTokens };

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
        systemInstruction: { parts: [{ text: input.systemPrompt }] },
        contents,
        tools: [{ functionDeclarations }],
        generationConfig,
      }),
      signal: AbortSignal.timeout(input.timeoutMs),
    });

    const data: GeminiToolResponse = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { text: null, toolCalls: [], error: humanizeProviderError(AI_PROVIDER.GEMINI, res.status, data.error?.message) };
    }

    const parts = data.candidates?.[0]?.content?.parts ?? [];
    const textChunks: string[] = [];
    const toolCalls: AiToolCall[] = [];

    for (let i = 0; i < parts.length; i++) {
      const part = parts[i];
      if (part.text) textChunks.push(part.text);
      if (part.functionCall?.name) {
        toolCalls.push({
          id: part.functionCall.id || `gemini_call_${Date.now()}_${i}`,
          name: part.functionCall.name,
          args: part.functionCall.args ?? {},
          ...(part.thoughtSignature ? { thoughtSignature: part.thoughtSignature } : {}),
        });
      }
    }

    const text = textChunks.join("").trim() || null;
    if (!text && toolCalls.length === 0) {
      return { text: null, toolCalls: [], error: "Google Gemini devolvió una respuesta vacía." };
    }

    return { text, toolCalls, error: null };
  } catch (error) {
    const timedOut = error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
    if (timedOut) {
      return { text: null, toolCalls: [], error: "Google Gemini tardó demasiado en responder. Intenta de nuevo." };
    }
    return {
      text: null,
      toolCalls: [],
      error: error instanceof Error ? error.message : "Error de conexión con Google Gemini.",
    };
  }
}

interface OpenAiToolResponse {
  choices?: Array<{
    message?: {
      content?: string | null;
      refusal?: string | null;
      tool_calls?: Array<{
        id: string;
        type: "function";
        function: { name: string; arguments: string };
      }>;
    };
  }>;
  error?: { message?: string };
}

async function runOpenAiToolTurn(input: RunToolTurnInput): Promise<RunToolTurnResult> {
  const messages: Array<Record<string, unknown>> = [{ role: "system", content: input.systemPrompt }];

  for (const turn of input.turns) {
    if (turn.role === "user") {
      messages.push({ role: "user", content: turn.text });
    } else if (turn.role === "assistant") {
      messages.push({ role: "assistant", content: turn.text });
    } else if (turn.role === "assistant_tool_calls") {
      messages.push({
        role: "assistant",
        content: turn.text ?? null,
        tool_calls: turn.calls.map((c) => ({
          id: c.id,
          type: "function",
          function: { name: c.name, arguments: JSON.stringify(c.args) },
        })),
      });
    } else if (turn.role === "tool_result") {
      messages.push({
        role: "tool",
        tool_call_id: turn.callId,
        content: JSON.stringify(turn.result),
      });
    }
  }

  const tools = input.tools.map((tool) => ({
    type: "function",
    function: {
      name: tool.name,
      description: tool.description,
      parameters: {
        type: "object",
        properties: tool.parameters.properties,
        ...(tool.parameters.required?.length ? { required: [...tool.parameters.required] } : {}),
      },
    },
  }));

  try {
    const res = await fetch(OPENAI_CHAT_COMPLETIONS_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${input.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: input.model,
        messages,
        tools,
        max_completion_tokens: input.maxOutputTokens,
      }),
      signal: AbortSignal.timeout(input.timeoutMs),
    });

    const data: OpenAiToolResponse = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { text: null, toolCalls: [], error: humanizeProviderError(AI_PROVIDER.OPENAI, res.status, data.error?.message) };
    }

    const msg = data.choices?.[0]?.message;
    if (msg?.refusal) {
      return { text: null, toolCalls: [], error: "El modelo rechazó la solicitud." };
    }

    const toolCalls: AiToolCall[] = (msg?.tool_calls ?? []).map((tc) => {
      let parsedArgs: Record<string, unknown> = {};
      try {
        const parsed = JSON.parse(tc.function.arguments || "{}");
        if (typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)) {
          parsedArgs = parsed as Record<string, unknown>;
        }
      } catch {
        parsedArgs = {};
      }
      return { id: tc.id, name: tc.function.name, args: parsedArgs };
    });

    const text = msg?.content?.trim() || null;
    if (!text && toolCalls.length === 0) {
      return { text: null, toolCalls: [], error: "OpenAI devolvió una respuesta vacía." };
    }

    return { text, toolCalls, error: null };
  } catch (error) {
    const timedOut = error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
    if (timedOut) {
      return { text: null, toolCalls: [], error: "OpenAI tardó demasiado en responder. Intenta de nuevo." };
    }
    return {
      text: null,
      toolCalls: [],
      error: error instanceof Error ? error.message : "Error de conexión con OpenAI.",
    };
  }
}

/** Ejecuta un turno del agente con herramientas usando Google Gemini u OpenAI según la configuración activa. */
export async function runToolChatTurn(input: RunToolTurnInput): Promise<RunToolTurnResult> {
  if (input.provider === AI_PROVIDER.GEMINI) {
    return runGeminiToolTurn(input);
  }
  return runOpenAiToolTurn(input);
}
