import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { publicErrorMessage } from "@/lib/public-error";
import { sendTestPushToUser } from "@/services/push-notifications.service";

export const dynamic = "force-dynamic";

/** Envía una notificación push de prueba a los dispositivos suscritos del usuario actual. */
export async function POST(req: NextRequest) {
  try {
    const { user, errorResponse } = await requireAuth(req);
    if (errorResponse) return errorResponse;

    const result = await sendTestPushToUser(user!);
    if (!result.configured) {
      return NextResponse.json(
        {
          success: false,
          error:
            "Faltan las claves VAPID (NEXT_PUBLIC_VAPID_PUBLIC_KEY y VAPID_PRIVATE_KEY) en el servidor para enviar push en segundo plano.",
        },
        { status: 503 }
      );
    }

    if (result.sent === 0) {
      return NextResponse.json(
        {
          success: false,
          error: "Este dispositivo aún no tiene una suscripción push activa. Toca primero «Activar notificaciones».",
        },
        { status: 400 }
      );
    }

    return NextResponse.json({ success: true, sent: result.sent });
  } catch (error) {
    console.error("POST /api/push/test error:", error);
    return NextResponse.json(
      { success: false, error: publicErrorMessage(error, "No se pudo enviar la notificación de prueba.") },
      { status: 500 }
    );
  }
}
