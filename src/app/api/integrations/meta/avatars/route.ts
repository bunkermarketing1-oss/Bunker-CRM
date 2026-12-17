import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { clientBelongsToOrg } from "@/lib/validation-helpers";
import { backfillLeadAvatars } from "@/services/lead-avatars.service";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const bodySchema = z.object({ clientId: z.string().uuid("Marca inválida."), before: z.string().datetime().optional() });

/**
 * POST /api/integrations/meta/avatars
 * Trae de Meta las fotos de perfil que faltan de los contactos de una marca (una tanda de 40). Solo administradores.
 */
export async function POST(req: NextRequest) {
  try {
    const { user, errorResponse } = await requireAdmin(req);
    if (errorResponse) return errorResponse;

    const parsed = bodySchema.safeParse(await req.json().catch(() => ({})));
    if (!parsed.success) {
      return NextResponse.json({ success: false, error: parsed.error.issues[0]?.message || "Datos inválidos." }, { status: 400 });
    }
    if (!(await clientBelongsToOrg(user!.organizationId, parsed.data.clientId))) {
      return NextResponse.json({ success: false, error: "Marca no encontrada." }, { status: 404 });
    }

    const result = await backfillLeadAvatars(user!.organizationId, parsed.data.clientId, parsed.data.before ? new Date(parsed.data.before) : undefined);
    return NextResponse.json({ success: true, ...result });
  } catch (error) {
    console.error("POST /api/integrations/meta/avatars error:", error);
    return NextResponse.json({ success: false, error: "No se pudieron actualizar las fotos." }, { status: 500 });
  }
}
