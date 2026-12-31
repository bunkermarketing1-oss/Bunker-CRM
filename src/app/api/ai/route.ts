import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/auth";
import { createChatCompletion, getAiConfig } from "@/lib/integrations/openai";
import { consumeRateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const AI_RATE_LIMIT = { limit: 25, windowMs: 60 * 1000 };

const aiTaskSchema = z.object({
  task: z.enum(["qualify_lead", "generate_copy", "generate_sms"]),
  data: z.record(z.string(), z.unknown()).optional().default({}),
});

const str = (value: unknown, max = 300): string =>
  typeof value === "string" ? value.trim().slice(0, max) : "";

function parseJsonBlock<T>(raw: string): T | null {
  try {
    const cleaned = raw
      .replace(/^```json\s*/i, "")
      .replace(/^```\s*/, "")
      .replace(/```\s*$/, "")
      .trim();
    return JSON.parse(cleaned) as T;
  } catch {
    return null;
  }
}

export async function POST(req: NextRequest) {
  try {
    const { user, errorResponse } = await requireAuth(req);
    if (errorResponse) return errorResponse;

    const rl = consumeRateLimit(`ai_task:${user!.id}`, AI_RATE_LIMIT.limit, AI_RATE_LIMIT.windowMs);
    if (!rl.allowed) {
      return NextResponse.json(
        { success: false, error: "Demasiadas solicitudes de IA en poco tiempo. Espera unos segundos." },
        { status: 429 }
      );
    }

    const parsed = aiTaskSchema.safeParse(await req.json().catch(() => ({})));
    if (!parsed.success) {
      return NextResponse.json({ success: false, error: "Tarea de IA no especificada o inválida." }, { status: 400 });
    }

    const { task, data } = parsed.data;
    const { apiKey, model, provider } = getAiConfig();

    if (task === "qualify_lead") {
      const name = str(data.name, 120);
      const companyName = str(data.companyName, 120);
      const source = str(data.source, 60);
      const industry = str(data.industry, 80);
      const notes = str(data.notes, 500);
      const val = Number.parseFloat(String(data.estimatedValue ?? "0")) || 0;

      // Puntaje base determinista como respaldo si el proveedor de IA no está disponible
      let score = 60;
      const reasons: string[] = [];
      if (val >= 3000) {
        score += 20;
        reasons.push("Presupuesto alto ($3,000+ USD)");
      } else if (val >= 1500) {
        score += 10;
        reasons.push("Presupuesto viable ($1,500+ USD)");
      }
      if (source === "referral") {
        score += 15;
        reasons.push("Origen por referido directo");
      } else if (source === "google_ads" || source === "meta_ads") {
        score += 10;
        reasons.push("Captado con intención activa desde pauta digital");
      }
      if (companyName) {
        score += 5;
        reasons.push("Empresa identificada");
      }
      score = Math.min(score, 98);

      if (apiKey) {
        const res = await createChatCompletion({
          apiKey,
          model,
          provider,
          maxOutputTokens: 260,
          timeoutMs: 12000,
          messages: [
            {
              role: "system",
              content:
                'Eres un director comercial. Califica este prospecto en español y responde SOLO JSON válido: {"score": number (1-100), "summary": "2 frases claras", "recommendedAction": "acción concreta breve"}',
            },
            {
              role: "user",
              content: `Nombre: ${name || "No indicado"}\nEmpresa: ${companyName || "No indicada"}\nSector: ${industry || "General"}\nOrigen: ${source || "manual"}\nValor estimado USD: ${val}\nNotas: ${notes || "Sin notas"}`,
            },
          ],
        });
        const aiJson = res.text ? parseJsonBlock<{ score?: number; summary?: string; recommendedAction?: string }>(res.text) : null;
        if (aiJson && typeof aiJson.summary === "string" && aiJson.summary.trim()) {
          const aiScore =
            typeof aiJson.score === "number" && Number.isFinite(aiJson.score)
              ? Math.max(1, Math.min(100, Math.round(aiJson.score)))
              : score;
          return NextResponse.json({
            success: true,
            score: aiScore,
            summary: aiJson.summary.trim(),
            recommendedAction:
              typeof aiJson.recommendedAction === "string" && aiJson.recommendedAction.trim()
                ? aiJson.recommendedAction.trim()
                : "Contactar en las próximas 24 horas",
          });
        }
      }

      const summary = `Lead de ${score}/100 de potencial.${reasons.length ? ` ${reasons.join(". ")}.` : ""} Recomendación: contactar en las próximas 24 horas y agendar llamada de calificación.`;
      return NextResponse.json({
        success: true,
        score,
        summary,
        recommendedAction: "Agendar llamada de calificación",
      });
    }

    if (task === "generate_copy") {
      const topic = str(data.topic, 240);
      const platformName = str(data.platform, 60) || "Instagram y Facebook";
      const tone = str(data.tone, 60) || "profesional y cercano";
      const clientName = str(data.clientName, 120) || "nuestra marca";

      if (apiKey) {
        const res = await createChatCompletion({
          apiKey,
          model,
          provider,
          maxOutputTokens: 550,
          timeoutMs: 15000,
          messages: [
            {
              role: "system",
              content:
                'Eres copywriter senior de redes sociales. Genera 3 variaciones distintas en español adaptadas al canal y tono pedidos. Responde SOLO JSON válido: {"copies": ["copy 1", "copy 2", "copy 3"]}',
            },
            {
              role: "user",
              content: `Marca: ${clientName}\nPlataforma: ${platformName}\nTono: ${tone}\nTema / oferta: ${topic || "promoción principal de servicios"}`,
            },
          ],
        });
        const aiJson = res.text ? parseJsonBlock<{ copies?: unknown }>(res.text) : null;
        if (Array.isArray(aiJson?.copies)) {
          const cleanCopies = aiJson.copies
            .filter((item): item is string => typeof item === "string" && item.trim().length > 0)
            .map((item) => item.trim())
            .slice(0, 3);
          if (cleanCopies.length > 0) {
            return NextResponse.json({ success: true, copies: cleanCopies });
          }
        }
      }

      const focus = topic || "nuestros servicios";
      const variations = [
        `En ${clientName} te ayudamos con ${focus}. Escríbenos hoy mismo por ${platformName} y recibe atención personalizada.`,
        `¿Buscas resultados reales en ${focus}? En ${clientName} te acompañamos paso a paso con un tono ${tone}. Envíanos un mensaje para más detalles.`,
        `Da el siguiente paso con ${clientName}. Pregunta hoy por ${focus} y agenda tu asesoría directa desde ${platformName}.`,
      ];
      return NextResponse.json({ success: true, copies: variations });
    }

    // task === "generate_sms"
    const leadName = str(data.leadName, 80);
    const purpose = str(data.purpose, 180) || "seguimiento comercial";
    const date = str(data.date, 80);
    const brandName = str(data.clientName, 80) || "nuestro equipo";

    if (apiKey) {
      const res = await createChatCompletion({
        apiKey,
        model,
        provider,
        maxOutputTokens: 320,
        timeoutMs: 12000,
        messages: [
          {
            role: "system",
            content:
              'Eres redactor de SMS comerciales. Genera 3 plantillas cortas en español (máximo 155 caracteres cada una, sin emojis excesivos, directas). Responde SOLO JSON válido: {"templates": ["sms 1", "sms 2", "sms 3"]}',
          },
          {
            role: "user",
            content: `Marca: ${brandName}\nNombre del prospecto: ${leadName || "{{nombre}}"}\nObjetivo: ${purpose}\nFecha/hora: ${date || "por definir"}`,
          },
        ],
      });
      const aiJson = res.text ? parseJsonBlock<{ templates?: unknown }>(res.text) : null;
      if (Array.isArray(aiJson?.templates)) {
        const cleanTemplates = aiJson.templates
          .filter((item): item is string => typeof item === "string" && item.trim().length > 0)
          .map((item) => item.trim())
          .slice(0, 3);
        if (cleanTemplates.length > 0) {
          return NextResponse.json({ success: true, templates: cleanTemplates });
        }
      }
    }

    const greeting = leadName ? `Hola ${leadName}` : "Hola";
    const templates = [
      `${greeting}, te escribimos de ${brandName} sobre ${purpose}${date ? ` (${date})` : ""}. ¿Te viene bien que lo revisemos hoy?`,
      `${greeting}, seguimos pendientes con ${purpose} desde ${brandName}. Responde este mensaje si deseas agendar una llamada breve.`,
      `Recordatorio de ${brandName}: ${purpose}${date ? ` programado para ${date}` : ""}. Responde STOP para cancelar.`,
    ];
    return NextResponse.json({ success: true, templates });
  } catch (error) {
    console.error("POST /api/ai error:", error);
    return NextResponse.json({ success: false, error: "Error al procesar solicitud de IA." }, { status: 500 });
  }
}
