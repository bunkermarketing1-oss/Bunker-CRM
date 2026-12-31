import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { publicErrorMessage } from "@/lib/public-error";
import { pushSubscribeSchema, pushUnsubscribeSchema } from "@/lib/validations/push";
import {
  getUserPushStatus,
  removePushSubscription,
  upsertPushSubscription,
} from "@/services/push-notifications.service";

export const dynamic = "force-dynamic";

/** Devuelve si Web Push está configurado en el servidor y cuántos dispositivos tiene suscritos el usuario. */
export async function GET(req: NextRequest) {
  try {
    const { user, errorResponse } = await requireAuth(req);
    if (errorResponse) return errorResponse;

    const status = await getUserPushStatus(user!);
    return NextResponse.json({ success: true, ...status });
  } catch (error) {
    console.error("GET /api/push/subscribe error:", error);
    return NextResponse.json(
      { success: false, error: publicErrorMessage(error, "No se pudo consultar el estado de notificaciones push.") },
      { status: 500 }
    );
  }
}

/** Guarda o actualiza la suscripción Web Push (VAPID) del dispositivo actual. */
export async function POST(req: NextRequest) {
  try {
    const { user, errorResponse } = await requireAuth(req);
    if (errorResponse) return errorResponse;

    const rawBody = await req.json().catch(() => null);
    const parsed = pushSubscribeSchema.safeParse(rawBody);
    if (!parsed.success) {
      const msg = parsed.error.issues[0]?.message || "Suscripción push inválida.";
      return NextResponse.json({ success: false, error: msg }, { status: 400 });
    }

    const saved = await upsertPushSubscription(user!, parsed.data, req.headers.get("user-agent"));
    return NextResponse.json({ success: true, id: saved.id });
  } catch (error) {
    console.error("POST /api/push/subscribe error:", error);
    return NextResponse.json(
      { success: false, error: publicErrorMessage(error, "No se pudo activar las notificaciones push en este dispositivo.") },
      { status: 500 }
    );
  }
}

/** Elimina la suscripción Web Push del dispositivo actual. */
export async function DELETE(req: NextRequest) {
  try {
    const { user, errorResponse } = await requireAuth(req);
    if (errorResponse) return errorResponse;

    const rawBody = await req.json().catch(() => null);
    const parsed = pushUnsubscribeSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json({ success: false, error: "Endpoint push inválido." }, { status: 400 });
    }

    await removePushSubscription(user!, parsed.data.endpoint);
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("DELETE /api/push/subscribe error:", error);
    return NextResponse.json(
      { success: false, error: publicErrorMessage(error, "No se pudo desactivar la suscripción push.") },
      { status: 500 }
    );
  }
}
