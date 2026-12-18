import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { ConnectedAccountError, discoverWhatsAppLines } from "@/services/integrations.service";

export const dynamic = "force-dynamic";

const bodySchema = z.object({ accessToken: z.string().trim().max(2000).optional() });

/**
 * POST /api/integrations/whatsapp/lines
 * Busca en Meta los números de WhatsApp Business que el token puede usar (el pegado o el ya guardado).
 * Solo lectura: no guarda nada. Solo administradores.
 */
export async function POST(req: NextRequest) {
  const { user, errorResponse } = await requireAdmin(req);
  if (errorResponse) return errorResponse;

  const parsed = bodySchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json({ success: false, error: "Token inválido." }, { status: 400 });
  }

  try {
    const result = await discoverWhatsAppLines(user!.organizationId, parsed.data.accessToken);
    return NextResponse.json({ success: true, ...result });
  } catch (error) {
    if (error instanceof ConnectedAccountError) {
      return NextResponse.json({ success: false, error: error.message }, { status: error.status });
    }
    console.error("POST /api/integrations/whatsapp/lines error:", error);
    return NextResponse.json({ success: false, error: "No se pudieron consultar los números en Meta." }, { status: 500 });
  }
}
