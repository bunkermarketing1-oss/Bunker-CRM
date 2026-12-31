import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { transcribeAudio } from "@/lib/integrations/openai";
import { publicErrorMessage } from "@/lib/public-error";
import { consumeRateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const MAX_AUDIO_BYTES = 10 * 1024 * 1024; // 10 MB
const AI_TRANSCRIBE_WINDOW_MS = 5 * 60 * 1000;
const AI_TRANSCRIBE_MAX_PER_USER = 20;

/**
 * Transcribe una nota de voz dictada a Bunker Assistant (respaldo para navegadores sin Web Speech API).
 */
export async function POST(req: NextRequest) {
  try {
    const { user, errorResponse } = await requireAuth(req);
    if (errorResponse) return errorResponse;

    const rl = consumeRateLimit(
      `ai:transcribe:${user!.id}`,
      AI_TRANSCRIBE_MAX_PER_USER,
      AI_TRANSCRIBE_WINDOW_MS
    );
    if (!rl.allowed) {
      return NextResponse.json(
        { success: false, error: "Demasiadas notas de voz en poco tiempo. Espera un minuto." },
        { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
      );
    }

    const formData = await req.formData().catch(() => null);
    const file = formData?.get("audio");
    if (!(file instanceof File)) {
      return NextResponse.json({ success: false, error: "No se recibió archivo de audio." }, { status: 400 });
    }
    if (file.size === 0 || file.size > MAX_AUDIO_BYTES) {
      return NextResponse.json(
        { success: false, error: "El audio está vacío o supera el tamaño máximo permitido (10 MB)." },
        { status: 400 }
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const mimeType = file.type || "audio/webm";
    const filename = file.name || (mimeType.includes("mp4") ? "voice.m4a" : "voice.webm");

    const { text, error } = await transcribeAudio(buffer, filename, mimeType);
    if (error || !text) {
      return NextResponse.json(
        { success: false, error: error || "No se pudo entender el audio. Intenta hablar un poco más cerca del micrófono." },
        { status: 502 }
      );
    }

    return NextResponse.json({ success: true, text: text.trim() });
  } catch (error) {
    console.error("POST /api/ai/transcribe error:", error);
    return NextResponse.json(
      { success: false, error: publicErrorMessage(error, "No se pudo transcribir tu voz.") },
      { status: 500 }
    );
  }
}
