import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { ConnectedAccountError, checkWhatsAppLine } from "@/services/integrations.service";

export const dynamic = "force-dynamic";

const bodySchema = z.object({ accountId: z.string().uuid("Línea inválida.") });

/**
 * POST /api/integrations/whatsapp/check
 * Verifica contra Meta si una línea de WhatsApp vinculada funciona. Solo lectura. Solo administradores.
 */
export async function POST(req: NextRequest) {
  const { user, errorResponse } = await requireAdmin(req);
  if (errorResponse) return errorResponse;

  const parsed = bodySchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json({ success: false, error: parsed.error.issues[0]?.message || "Datos inválidos." }, { status: 400 });
  }

  try {
    const status = await checkWhatsAppLine(user!.organizationId, parsed.data.accountId);
    return NextResponse.json({ success: true, status });
  } catch (error) {
    if (error instanceof ConnectedAccountError) {
      return NextResponse.json({ success: false, error: error.message }, { status: error.status });
    }
    console.error("POST /api/integrations/whatsapp/check error:", error);
    return NextResponse.json({ success: false, error: "No se pudo verificar la línea con Meta." }, { status: 500 });
  }
}
