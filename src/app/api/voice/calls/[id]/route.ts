import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { scopeFromUser } from "@/lib/tenant";
import { getCallStatusById } from "@/services/calls.service";
import { voiceErrorResponse } from "../../_errors";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const { user, errorResponse } = await requireAuth(req);
  if (errorResponse) return errorResponse;
  const scope = scopeFromUser(user!);
  if (!scope) return NextResponse.json({ success: false, error: "Llamada no encontrada." }, { status: 404 });

  try {
    const call = await getCallStatusById(scope, params.id);
    return NextResponse.json({ success: true, call });
  } catch (error) {
    return voiceErrorResponse(error, "GET /api/voice/calls/[id]", "Error al consultar estado de la llamada.");
  }
}
