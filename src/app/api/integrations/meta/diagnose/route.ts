import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { clientBelongsToOrg } from "@/lib/validation-helpers";
import { diagnoseInstagramMessaging } from "@/services/meta-diagnostics.service";

export const dynamic = "force-dynamic";

const querySchema = z.object({
  clientId: z.string().uuid("Marca inválida."),
  fix: z.enum(["0", "1"]).optional(),
});

/**
 * GET /api/integrations/meta/diagnose?clientId=…[&fix=1]
 * Diagnóstico de por qué no llegan los mensajes de Instagram de una marca. Solo administradores.
 */
export async function GET(req: NextRequest) {
  try {
    const { user, errorResponse } = await requireAdmin(req);
    if (errorResponse) return errorResponse;

    const parsed = querySchema.safeParse(Object.fromEntries(req.nextUrl.searchParams));
    if (!parsed.success) {
      return NextResponse.json({ success: false, error: parsed.error.issues[0]?.message || "Datos inválidos." }, { status: 400 });
    }
    if (!(await clientBelongsToOrg(user!.organizationId, parsed.data.clientId))) {
      return NextResponse.json({ success: false, error: "Marca no encontrada." }, { status: 404 });
    }

    const diagnosis = await diagnoseInstagramMessaging(user!.organizationId, parsed.data.clientId, parsed.data.fix === "1");
    return NextResponse.json({ success: true, ...diagnosis });
  } catch (error) {
    console.error("GET /api/integrations/meta/diagnose error:", error);
    return NextResponse.json({ success: false, error: "No se pudo completar el diagnóstico." }, { status: 500 });
  }
}
