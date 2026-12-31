import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/auth";
import { AI_CHAT_REPLY_MAX_OUTPUT_TOKENS, AI_REPLY_TIMEOUT_MS } from "@/lib/constants/ai-assistant";
import { createChatCompletion, getAiConfig } from "@/lib/integrations/openai";
import { prisma } from "@/lib/prisma";
import { publicErrorMessage } from "@/lib/public-error";
import { consumeRateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const SUGGEST_WINDOW_MS = 5 * 60 * 1000;
const SUGGEST_MAX_PER_USER = 30;

const suggestReplySchema = z.object({
  clientId: z.string().trim().optional().nullable(),
  senderName: z.string().trim().min(1).max(120),
  channel: z.string().trim().min(1).max(30),
  messages: z
    .array(
      z.object({
        direction: z.enum(["inbound", "outbound"]),
        body: z.string().trim().max(1000),
      })
    )
    .min(1)
    .max(12),
});

/**
 * Genera una sugerencia de respuesta comercial breve en español para que el asesor la revise
 * y envíe en 1 clic desde la Bandeja de Entrada (nunca envía nada automáticamente al cliente).
 */
export async function POST(req: NextRequest) {
  try {
    const { user, errorResponse } = await requireAuth(req);
    if (errorResponse) return errorResponse;

    const rl = consumeRateLimit(`inbox:suggest:${user!.id}`, SUGGEST_MAX_PER_USER, SUGGEST_WINDOW_MS);
    if (!rl.allowed) {
      return NextResponse.json(
        { success: false, error: "Has pedido muchas sugerencias seguidas. Espera un momento." },
        { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
      );
    }

    const ai = getAiConfig();
    if (!ai.apiKey) {
      return NextResponse.json(
        { success: false, error: "Falta configurar GEMINI_API_KEY en el servidor para sugerir respuestas." },
        { status: 503 }
      );
    }

    const rawBody = await req.json().catch(() => null);
    const parsed = suggestReplySchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json({ success: false, error: "Faltan mensajes para redactar la sugerencia." }, { status: 400 });
    }

    // Aislamiento multi-tenant estricto: CLIENT solo usa la base de conocimiento de su propia marca.
    const effectiveClientId = user!.isClientUser ? user!.clientId : parsed.data.clientId || null;
    let brandName = "la empresa";
    let knowledgeBase = "";
    let instructions = "";

    if (effectiveClientId) {
      const client = await prisma.client.findFirst({
        where: { id: effectiveClientId, organizationId: user!.organizationId, isDeleted: false },
        select: {
          name: true,
          aiAssistant: { select: { knowledgeBase: true, instructions: true } },
        },
      });
      if (client) {
        brandName = client.name;
        knowledgeBase = client.aiAssistant?.knowledgeBase?.trim() || "";
        instructions = client.aiAssistant?.instructions?.trim() || "";
      }
    }

    const systemParts = [
      `Eres un asesor comercial experto de ${brandName} respondiendo un chat de ${parsed.data.channel} al cliente ${parsed.data.senderName}.`,
      "Redacta UNA sola respuesta lista para enviar: cálida, natural, clara, breve (máximo 2-3 frases) y enfocada en ayudar o avanzar a agendar/cerrar.",
      "Devuelve únicamente el texto del mensaje, sin comillas, sin encabezados y sin inventar precios ni políticas que no estén en el contexto.",
    ];
    if (knowledgeBase) {
      systemParts.push(`Información oficial del negocio:\n${knowledgeBase.slice(0, 3500)}`);
    }
    if (instructions) {
      systemParts.push(`Tono e indicaciones:\n${instructions}`);
    }

    const chatMessages = [
      { role: "system" as const, content: systemParts.join("\n\n") },
      ...parsed.data.messages
        .filter((m) => m.body.length > 0)
        .map((m) => ({
          role: (m.direction === "inbound" ? "user" : "assistant") as "user" | "assistant",
          content: m.body,
        })),
    ];

    const completion = await createChatCompletion({
      apiKey: ai.apiKey,
      model: ai.model,
      provider: ai.provider,
      messages: chatMessages,
      maxOutputTokens: AI_CHAT_REPLY_MAX_OUTPUT_TOKENS,
      timeoutMs: AI_REPLY_TIMEOUT_MS,
    });

    if (completion.error || !completion.text) {
      return NextResponse.json(
        { success: false, error: completion.error || "No se pudo redactar una sugerencia en este momento." },
        { status: 502 }
      );
    }

    const suggestion = completion.text.replace(/^["«]|["»]$/g, "").trim();
    return NextResponse.json({ success: true, suggestion });
  } catch (error) {
    console.error("POST /api/inbox/suggest-reply error:", error);
    return NextResponse.json(
      { success: false, error: publicErrorMessage(error, "Error al generar sugerencia de respuesta.") },
      { status: 500 }
    );
  }
}
