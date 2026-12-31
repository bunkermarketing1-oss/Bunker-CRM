import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { getSupabaseAdmin } from "@/lib/supabase";
import { randomUUID } from "crypto";
import { INBOX_MEDIA_BUCKET } from "@/lib/constants/storage";
import { publicErrorMessage } from "@/lib/public-error";
import { consumeRateLimit } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

/**
 * Lista blanca estricta de formatos permitidos (bloquea ejecutables y tipos con XSS almacenado como SVG/HTML/XML/JS).
 */
const SAFE_MIME_BY_EXT: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
  heic: "image/heic",
  mp4: "video/mp4",
  mov: "video/quicktime",
  webm: "audio/webm",
  mp3: "audio/mpeg",
  wav: "audio/wav",
  ogg: "audio/ogg",
  m4a: "audio/mp4",
  pdf: "application/pdf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ppt: "application/vnd.ms-powerpoint",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  csv: "text/csv",
  txt: "text/plain",
};

const MAX_FILE_SIZE_BYTES = 25 * 1024 * 1024; // 25 MB
const UPLOAD_WINDOW_MS = 10 * 60 * 1000;
const UPLOAD_MAX_PER_WINDOW = 30;

const STORAGE_STATUS = { UNAUTHORIZED: 401, FORBIDDEN: 403, NOT_FOUND: 404, PAYLOAD_TOO_LARGE: 413 } as const;

/** Mensaje para el usuario según el estado que devuelve Supabase Storage. */
function storageUploadErrorMessage(status: number): string {
  if (status === STORAGE_STATUS.PAYLOAD_TOO_LARGE) {
    return "El archivo es demasiado pesado para subirlo. Prueba con uno más pequeño.";
  }
  if (status === STORAGE_STATUS.UNAUTHORIZED || status === STORAGE_STATUS.FORBIDDEN) {
    return "El servidor no tiene permiso para guardar archivos. Avisa a soporte: la llave de Supabase del servidor es inválida.";
  }
  if (status === STORAGE_STATUS.NOT_FOUND) {
    return "No existe el almacenamiento de archivos del servidor. Avisa a soporte.";
  }
  return "Error al guardar el archivo en el servidor.";
}

/**
 * POST /api/inbox/upload
 * Sube una fotografía, documento (PDF, Word, Excel) o archivo a Supabase Storage (bucket público `inbox-media`)
 * para compartirlo a través de Facebook Messenger, Instagram Direct o SMS/MMS.
 */
export async function POST(req: NextRequest) {
  try {
    const { user, errorResponse } = await requireAuth(req);
    if (errorResponse) return errorResponse;

    const rl = consumeRateLimit(`upload:${user!.id}`, UPLOAD_MAX_PER_WINDOW, UPLOAD_WINDOW_MS);
    if (!rl.allowed) {
      return NextResponse.json(
        { success: false, error: "Has subido demasiados archivos seguidos. Espera unos minutos." },
        { status: 429, headers: { "Retry-After": String(rl.retryAfterSeconds) } }
      );
    }

    const formData = await req.formData().catch(() => null);
    if (!formData) {
      return NextResponse.json(
        { success: false, error: "Datos del formulario no válidos." },
        { status: 400 }
      );
    }

    const file = formData.get("file");
    if (!file || !(file instanceof File)) {
      return NextResponse.json(
        { success: false, error: "No se seleccionó ningún archivo." },
        { status: 400 }
      );
    }

    const rawExt = file.name.split(".").pop()?.toLowerCase() || "";
    const cleanExt = rawExt.replace(/[^a-z0-9]/g, "").slice(0, 8);
    const safeMime = SAFE_MIME_BY_EXT[cleanExt];

    if (!safeMime) {
      return NextResponse.json(
        {
          success: false,
          error:
            "Formato de archivo no permitido por seguridad. Usa imágenes (JPG, PNG, WEBP, GIF), audio/video (MP3, MP4, M4A, WEBM) o documentos (PDF, Word, Excel, PowerPoint, CSV, TXT).",
        },
        { status: 400 }
      );
    }

    if (file.size === 0 || file.size > MAX_FILE_SIZE_BYTES) {
      return NextResponse.json(
        { success: false, error: "El archivo está vacío o supera el tamaño máximo permitido de 25 MB." },
        { status: 400 }
      );
    }

    const supabaseAdmin = getSupabaseAdmin();
    const buffer = Buffer.from(await file.arrayBuffer());
    const ext = `.${cleanExt}`;
    const fileName = `${user!.organizationId}/${Date.now()}_${randomUUID().slice(0, 8)}${ext}`;

    // Para webm respetamos video/webm vs audio/webm; para el resto imponemos el MIME seguro de la lista blanca.
    const contentType = cleanExt === "webm" && file.type.startsWith("video/") ? "video/webm" : safeMime;

    const { error: uploadError } = await supabaseAdmin.storage
      .from(INBOX_MEDIA_BUCKET)
      .upload(fileName, buffer, {
        contentType,
        upsert: true,
      });

    if (uploadError) {
      // El statusCode distingue "archivo demasiado grande" de "llave inválida" o "bucket
      // inexistente"; sin él todos los fallos se ven igual en pantalla y en el log.
      const storageStatus = Number((uploadError as { statusCode?: string | number }).statusCode);
      console.error("[INBOX_UPLOAD] Error uploading to Supabase Storage:", {
        statusCode: storageStatus || null,
        message: uploadError.message,
        sizeBytes: file.size,
        contentType,
      });
      return NextResponse.json(
        { success: false, error: storageUploadErrorMessage(storageStatus) },
        { status: 500 }
      );
    }

    const { data: urlData } = supabaseAdmin.storage
      .from(INBOX_MEDIA_BUCKET)
      .getPublicUrl(fileName);

    const isImage = contentType.startsWith("image/") || ["jpg", "jpeg", "png", "webp", "gif"].includes(cleanExt);

    return NextResponse.json({
      success: true,
      url: urlData.publicUrl,
      fileName: file.name,
      fileSize: file.size,
      mimeType: contentType,
      isImage,
    });
  } catch (error) {
    console.error("[INBOX_UPLOAD] Unexpected error:", error);
    const message = publicErrorMessage(error, "Error al procesar el archivo.");
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
