import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { getAiConfig } from "@/lib/integrations/openai";
import { publicErrorMessage } from "@/lib/public-error";
import { bunkerAssistantChatSchema } from "@/lib/validations/bunker-assistant";
import { runBunkerAssistantChat } from "@/services/bunker-assistant.service";

export const dynamic = "force-dynamic";

/** Estado del motor de IA configurado en el servidor (sin exponer llaves). */
export async function GET(req: NextRequest) {
  const { errorResponse } = await requireAuth(req);
  if (errorResponse) return errorResponse;

  const ai = getAiConfig();
  return NextResponse.json({
    success: true,
    aiConfigured: Boolean(ai.apiKey),
    provider: ai.provider,
    model: ai.model,
  });
}

/** Turno conversacional de Bunker Assistant con ejecución real de acciones en el CRM. */
export async function POST(req: NextRequest) {
  try {
    const { user, errorResponse } = await requireAuth(req);
    if (errorResponse) return errorResponse;

    const rawBody = await req.json().catch(() => null);
    const parsed = bunkerAssistantChatSchema.safeParse(rawBody);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0]?.message || "Solicitud inválida para Bunker Assistant.";
      return NextResponse.json({ success: false, error: firstIssue }, { status: 400 });
    }

    const result = await runBunkerAssistantChat({
      user: user!,
      messages: parsed.data.messages,
      requestedClientId: parsed.data.clientId,
      timezone: parsed.data.timezone,
    });

    return NextResponse.json(result.body, { status: result.status });
  } catch (error) {
    console.error("POST /api/ai/chat error:", error);
    return NextResponse.json(
      { success: false, error: publicErrorMessage(error, "No fue posible procesar tu solicitud en Bunker Assistant.") },
      { status: 500 }
    );
  }
}
