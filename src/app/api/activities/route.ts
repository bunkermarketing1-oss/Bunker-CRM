import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/auth";
import {
  ACTIVITY_OUTCOMES,
  ACTIVITY_TYPES,
  clientBelongsToOrg,
  leadBelongsToOrg,
  leadBelongsToScope,
} from "@/lib/validation-helpers";
import { ACTIVITY_OUTCOME } from "@/lib/constants/crm";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const { user, errorResponse } = await requireAuth(req);
    if (errorResponse) return errorResponse;

    const { searchParams } = new URL(req.url);
    const type = searchParams.get("type");
    const clientId = searchParams.get("clientId");
    const leadId = searchParams.get("leadId");

    const where: Prisma.ActivityWhereInput = {};

    if (user!.isClientUser) {
      if (!user!.clientId) {
        return NextResponse.json({ success: true, activities: [] });
      }
      where.clientId = user!.clientId;
    } else if (clientId) {
      const belongs = await clientBelongsToOrg(user!.organizationId, clientId);
      if (!belongs) {
        return NextResponse.json(
          { success: false, error: "Cliente no pertenece a su organización." },
          { status: 404 }
        );
      }
      where.clientId = clientId;
    } else if (leadId) {
      const belongs = await leadBelongsToOrg(user!.organizationId, leadId);
      if (!belongs) {
        return NextResponse.json(
          { success: false, error: "Prospecto no pertenece a su organización." },
          { status: 404 }
        );
      }
      where.leadId = leadId;
    } else {
      where.OR = [
        { client: { organizationId: user!.organizationId } },
        { lead: { organizationId: user!.organizationId } },
        { user: { memberships: { some: { organizationId: user!.organizationId } } } },
      ];
    }

    if (type && type !== "all") where.type = type;

    const activities = await prisma.activity.findMany({
      where,
      orderBy: { performedAt: "desc" },
      include: {
        user: { select: { id: true, name: true, role: true } },
        client: { select: { id: true, name: true } },
        lead: { select: { id: true, name: true } },
      },
      take: 50,
    });

    return NextResponse.json({ success: true, activities });
  } catch (error) {
    console.error("GET /api/activities error:", error);
    return NextResponse.json({ success: false, error: "Error al consultar actividades." }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const { user, errorResponse } = await requireAuth(req);
    if (errorResponse) return errorResponse;

    const body = await req.json().catch(() => ({}));
    const { type, title, description, outcome, clientId, leadId } = body;

    if (!title || typeof title !== "string" || !title.trim() || !type || typeof type !== "string") {
      return NextResponse.json({ success: false, error: "Título y tipo son requeridos." }, { status: 400 });
    }
    if (!(ACTIVITY_TYPES as readonly string[]).includes(type)) {
      return NextResponse.json({ success: false, error: "El tipo de actividad no es válido." }, { status: 400 });
    }

    const cleanOutcome = outcome ? String(outcome) : ACTIVITY_OUTCOME.COMPLETED;
    if (!(ACTIVITY_OUTCOMES as readonly string[]).includes(cleanOutcome)) {
      return NextResponse.json({ success: false, error: "El resultado de la actividad no es válido." }, { status: 400 });
    }

    let targetClientId: string | null = typeof clientId === "string" && clientId.trim() ? clientId : null;
    if (user!.isClientUser) {
      if (!user!.clientId) {
        return NextResponse.json({ success: false, error: "Usuario cliente no tiene empresa asociada." }, { status: 403 });
      }
      targetClientId = user!.clientId;
    } else if (targetClientId) {
      if (!(await clientBelongsToOrg(user!.organizationId, targetClientId))) {
        return NextResponse.json({ success: false, error: "Cliente no pertenece a su organización." }, { status: 404 });
      }
    }

    const cleanLeadId = typeof leadId === "string" && leadId.trim() ? leadId : null;
    if (cleanLeadId) {
      const leadAllowed = await leadBelongsToScope(
        user!.organizationId,
        cleanLeadId,
        user!.isClientUser ? user!.clientId : null
      );
      if (!leadAllowed) {
        return NextResponse.json({ success: false, error: "Prospecto no encontrado en su espacio de trabajo." }, { status: 404 });
      }
    }

    const activity = await prisma.activity.create({
      data: {
        type,
        title: title.trim(),
        description: typeof description === "string" ? description.trim() || null : null,
        outcome: cleanOutcome,
        clientId: targetClientId,
        leadId: cleanLeadId,
        userId: user!.id,
      },
      include: {
        user: { select: { id: true, name: true } },
        client: { select: { id: true, name: true } },
        lead: { select: { id: true, name: true } },
      },
    });

    return NextResponse.json({ success: true, activity }, { status: 201 });
  } catch (error) {
    console.error("POST /api/activities error:", error);
    return NextResponse.json({ success: false, error: "Error al registrar actividad." }, { status: 500 });
  }
}
