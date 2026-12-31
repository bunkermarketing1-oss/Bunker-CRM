import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { transcribeAudio } from "@/lib/integrations/openai";
import { publicErrorMessage } from "@/lib/public-error";

export const dynamic = "force-dynamic";

const MAX_AUDIO_BYTES = 10 * 1024 * 1024; // 10 MB

/**
 * Transcribe una nota de voz dictada a Bunker Assistant (respaldo para navegadores sin Web Speech API).
 */
export async function POST(req: NextRequest) {
  try {
    const { errorResponse } = await requireAuth(req);
    if (errorResponse) return errorResponse;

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
