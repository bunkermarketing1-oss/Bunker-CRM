import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { scopeFromUser } from "@/lib/tenant";
import { inviteCallParticipantSchema } from "@/lib/validations/voice";
import { inviteCallParticipant } from "@/services/calls.service";
import { voiceErrorResponse } from "../../../_errors";

export const dynamic = "force-dynamic";

/** POST /api/voice/calls/[id]/invite: agrega un administrador o contacto en 3 vías a la conferencia activa. */
export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const { user, errorResponse } = await requireAuth(req);
  if (errorResponse) return errorResponse;
  const scope = scopeFromUser(user!);
  if (!scope) {
    return NextResponse.json({ success: false, error: "Usuario sin empresa asociada." }, { status: 403 });
  }

  const parsed = inviteCallParticipantSchema.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) {
    return NextResponse.json(
      { success: false, error: parsed.error.issues[0]?.message || "Datos inválidos." },
      { status: 400 }
    );
  }

  try {
    const participant = await inviteCallParticipant(scope, user!.id, params.id, parsed.data);
    return NextResponse.json({ success: true, participant });
  } catch (error) {
    return voiceErrorResponse(error, "POST /api/voice/calls/[id]/invite", "No se pudo invitar a la llamada.");
  }
}
