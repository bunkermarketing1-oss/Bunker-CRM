import { NextRequest, NextResponse } from "next/server";
import { isValidCronAuthorization } from "@/lib/cron";
import { notifyUnattendedChatsForAllOrganizations } from "@/services/push-notifications.service";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Barrido programado de chats sin atender (>= 5 min esperando respuesta): envía notificación
 * Push nativa a los celulares y navegadores suscritos (con enfriamiento de 15 min por dispositivo).
 * Uso (cron en Dokploy cada 5 minutos):
 *   curl -X POST -H "Authorization: Bearer $CRON_SECRET" https://<dominio>/api/cron/unattended-alerts
 */
export async function POST(req: NextRequest) {
  if (!isValidCronAuthorization(req.headers.get("authorization"))) {
    return NextResponse.json({ success: false, error: "No autorizado." }, { status: 401 });
  }

  try {
    const summary = await notifyUnattendedChatsForAllOrganizations();
    return NextResponse.json({ success: true, ...summary });
  } catch (error) {
    console.error("POST /api/cron/unattended-alerts error:", error);
    return NextResponse.json(
      { success: false, error: "Error al revisar chats sin atender." },
      { status: 500 }
    );
  }
}
