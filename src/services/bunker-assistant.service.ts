/**
 * Orquestador de Bunker Assistant: conecta el chat del usuario con Gemini / OpenAI Function Calling
 * y ejecuta herramientas reales del CRM aisladas por organización y marca activa.
 */

import type { AuthenticatedUser } from "@/lib/auth";
import {
  BUNKER_ASSISTANT_MAX_OUTPUT_TOKENS,
  BUNKER_ASSISTANT_TIMEOUT_MS,
  MAX_ASSISTANT_TOOL_STEPS,
  type BunkerAssistantToolName,
} from "@/lib/constants/bunker-assistant";
import { DEFAULT_AI_TIMEZONE } from "@/lib/constants/ai-assistant";
import {
  buildBunkerAssistantSystemPrompt,
  getBunkerAssistantTools,
  resolveEffectiveBrandScope,
} from "@/lib/bunker-assistant/tool-declarations";
import { runToolChatTurn, type AiAgentTurn } from "@/lib/integrations/ai-tools";
import { getAiConfig } from "@/lib/integrations/openai";
import { prisma } from "@/lib/prisma";
import { executeBunkerAssistantTool } from "@/services/bunker-assistant-tools.service";
import type { AssistantChatResponse, AssistantExecutedAction } from "@/types/bunker-assistant";

export interface RunBunkerAssistantInput {
  user: AuthenticatedUser;
  messages: Array<{ role: "user" | "assistant"; content: string }>;
  requestedClientId?: string | null;
  timezone?: string;
}

export async function runBunkerAssistantChat(
  input: RunBunkerAssistantInput
): Promise<{ status: number; body: AssistantChatResponse }> {
  const ai = getAiConfig();
  if (!ai.apiKey) {
    return {
      status: 503,
      body: {
        success: false,
        error:
          "Falta configurar GEMINI_API_KEY (o AI_API_KEY) en el servidor para activar Bunker Assistant.",
        provider: ai.provider,
        model: ai.model,
      },
    };
  }

  // Aislamiento multi-tenant estricto (Regla 0 y Regla 3)
  let validatedActiveClientId: string | null = null;
  let activeBrandName: string | null = null;

  if (input.user.isClientUser) {
    validatedActiveClientId = input.user.clientId;
  } else if (input.requestedClientId && input.requestedClientId !== "all") {
    const client = await prisma.client.findFirst({
      where: {
        id: input.requestedClientId,
        organizationId: input.user.organizationId,
        isDeleted: false,
      },
      select: { id: true, name: true },
    });
    if (!client) {
      return {
        status: 404,
        body: { success: false, error: "La marca seleccionada no pertenece a tu organización." },
      };
    }
    validatedActiveClientId = client.id;
    activeBrandName = client.name;
  }

  if (validatedActiveClientId && !activeBrandName) {
    const client = await prisma.client.findFirst({
      where: { id: validatedActiveClientId, organizationId: input.user.organizationId, isDeleted: false },
      select: { name: true },
    });
    activeBrandName = client?.name ?? null;
  }

  const { lockedClientId } = resolveEffectiveBrandScope({
    isClientUser: input.user.isClientUser,
    userClientId: input.user.clientId,
    activeClientId: validatedActiveClientId,
  });

  const canAccessCampaigns = !input.user.isClientUser || Boolean(input.user.isClientOwner);
  const allowClientDirectory = !input.user.isClientUser && !lockedClientId;
  const timezone = input.timezone || DEFAULT_AI_TIMEZONE;

  const roleLabel = input.user.isClientUser
    ? input.user.isClientOwner
      ? "Dueño de empresa (Portal Cliente)"
      : "Asesor comercial (Portal Cliente)"
    : "Administrador Bunker";

  const systemPrompt = buildBunkerAssistantSystemPrompt({
    userName: input.user.name,
    roleLabel,
    activeBrandName,
    nowIso: new Date().toISOString(),
    timezone,
    canAccessCampaigns,
  });

  const tools = getBunkerAssistantTools({ canAccessCampaigns, allowClientDirectory });
  const turns: AiAgentTurn[] = input.messages.map((m) =>
    m.role === "user" ? { role: "user", text: m.content } : { role: "assistant", text: m.content }
  );

  const actions: AssistantExecutedAction[] = [];
  let mutated = false;

  for (let step = 0; step < MAX_ASSISTANT_TOOL_STEPS; step++) {
    const turnResult = await runToolChatTurn({
      apiKey: ai.apiKey,
      model: ai.model,
      provider: ai.provider,
      systemPrompt,
      turns,
      tools,
      maxOutputTokens: BUNKER_ASSISTANT_MAX_OUTPUT_TOKENS,
      timeoutMs: BUNKER_ASSISTANT_TIMEOUT_MS,
    });

    if (turnResult.error) {
      return {
        status: 502,
        body: {
          success: false,
          error: turnResult.error,
          actions: actions.length > 0 ? actions : undefined,
          mutated,
          provider: ai.provider,
          model: ai.model,
        },
      };
    }

    if (turnResult.toolCalls.length === 0) {
      return {
        status: 200,
        body: {
          success: true,
          reply: turnResult.text || "Listo, completé tu solicitud.",
          actions,
          mutated,
          provider: ai.provider,
          model: ai.model,
        },
      };
    }

    turns.push({
      role: "assistant_tool_calls",
      text: turnResult.text ?? undefined,
      calls: turnResult.toolCalls,
    });

    for (const call of turnResult.toolCalls) {
      const exec = await executeBunkerAssistantTool(call.name, call.args, {
        user: input.user,
        activeClientId: validatedActiveClientId,
        timezone,
      });
      actions.push({
        tool: call.name as BunkerAssistantToolName,
        label: exec.actionLabel,
        mutated: exec.mutated,
        ok: exec.ok,
      });
      if (exec.mutated) mutated = true;

      turns.push({
        role: "tool_result",
        callId: call.id,
        name: call.name,
        result: exec.data,
      });
    }
  }

  return {
    status: 200,
    body: {
      success: true,
      reply:
        "Completé las acciones solicitadas en el CRM. Si necesitas ajustar algún detalle adicional, indícame qué quieres cambiar.",
      actions,
      mutated,
      provider: ai.provider,
      model: ai.model,
    },
  };
}
