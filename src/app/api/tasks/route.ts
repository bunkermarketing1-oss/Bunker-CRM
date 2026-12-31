import { NextRequest, NextResponse } from "next/server";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { requireAuth, requireRole } from "@/lib/auth";
import {
  clientBelongsToOrg,
  isUserAllowedInScope,
  leadBelongsToOrg,
  leadBelongsToScope,
  TASK_PRIORITIES,
  TASK_STATUSES,
} from "@/lib/validation-helpers";
import { TASK_PRIORITY, TASK_STATUS } from "@/lib/constants/crm";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const { user, errorResponse } = await requireAuth(req);
    if (errorResponse) return errorResponse;

    const { searchParams } = new URL(req.url);
    const status = searchParams.get("status");
    const clientId = searchParams.get("clientId");
    const leadId = searchParams.get("leadId");

    const where: Prisma.TaskWhereInput = {};

    if (user!.isClientUser) {
      if (!user!.clientId) {
        return NextResponse.json({ success: true, tasks: [] });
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

    if (status && status !== "all") {
      where.status = status;
    }

    const tasks = await prisma.task.findMany({
      where,
      orderBy: [{ status: "asc" }, { dueDate: "asc" }],
      include: {
        user: { select: { id: true, name: true } },
        client: { select: { id: true, name: true } },
        lead: { select: { id: true, name: true } },
      },
    });

    return NextResponse.json({ success: true, tasks });
  } catch (error) {
    console.error("GET /api/tasks error:", error);
    return NextResponse.json({ success: false, error: "Error al consultar tareas." }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const { user, errorResponse } = await requireAuth(req);
    if (errorResponse) return errorResponse;

    const body = await req.json().catch(() => ({}));
    const { title, description, dueDate, priority, clientId, leadId, userId } = body;

    if (!title || typeof title !== "string" || title.trim() === "") {
      return NextResponse.json({ success: false, error: "Título de la tarea es requerido." }, { status: 400 });
    }
    if (title.trim().length > 200) {
      return NextResponse.json({ success: false, error: "El título de la tarea no puede exceder 200 caracteres." }, { status: 400 });
    }

    const cleanPriority = priority ? String(priority) : TASK_PRIORITY.MEDIUM;
    if (!(TASK_PRIORITIES as readonly string[]).includes(cleanPriority)) {
      return NextResponse.json({ success: false, error: "La prioridad de la tarea no es válida." }, { status: 400 });
    }

    let parsedDueDate: Date | null = null;
    if (dueDate) {
      parsedDueDate = new Date(dueDate);
      if (isNaN(parsedDueDate.getTime())) {
        return NextResponse.json({ success: false, error: "La fecha límite no es válida." }, { status: 400 });
      }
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

    let assignedUserId = user!.id;
    if (typeof userId === "string" && userId.trim()) {
      const userAllowed = await isUserAllowedInScope(
        user!.organizationId,
        userId,
        user!.isClientUser ? user!.clientId : null
      );
      if (!userAllowed) {
        return NextResponse.json({ success: false, error: "El usuario asignado no pertenece a su equipo." }, { status: 400 });
      }
      assignedUserId = userId;
    }

    const task = await prisma.task.create({
      data: {
        title: title.trim(),
        description: typeof description === "string" ? description.trim() || null : null,
        dueDate: parsedDueDate,
        priority: cleanPriority,
        status: TASK_STATUS.PENDING,
        clientId: targetClientId,
        leadId: cleanLeadId,
        userId: assignedUserId,
      },
      include: {
        user: { select: { id: true, name: true } },
        client: { select: { id: true, name: true } },
        lead: { select: { id: true, name: true } },
      },
    });

    return NextResponse.json({ success: true, task }, { status: 201 });
  } catch (error) {
    console.error("POST /api/tasks error:", error);
    return NextResponse.json({ success: false, error: "Error al registrar tarea." }, { status: 500 });
  }
}

export async function PUT(req: NextRequest) {
  try {
    const { user, errorResponse } = await requireAuth(req);
    if (errorResponse) return errorResponse;

    const body = await req.json().catch(() => ({}));
    const { id, status, title, priority, dueDate } = body;

    if (!id) {
      return NextResponse.json({ success: false, error: "ID es requerido." }, { status: 400 });
    }

    const existing = await prisma.task.findFirst({
      where: {
        id,
        OR: [
          { client: { organizationId: user!.organizationId } },
          { lead: { organizationId: user!.organizationId } },
          { user: { memberships: { some: { organizationId: user!.organizationId } } } },
        ],
      },
    });

    if (!existing) {
      return NextResponse.json({ success: false, error: "Tarea no encontrada en su organización." }, { status: 404 });
    }

    if (user!.isClientUser && existing.clientId !== user!.clientId) {
      return NextResponse.json(
        { success: false, error: "Acceso denegado. No puede modificar tareas de otra empresa." },
        { status: 403 }
      );
    }

    const data: Prisma.TaskUpdateInput = {};
    if (status !== undefined) {
      if (typeof status !== "string" || !(TASK_STATUSES as readonly string[]).includes(status)) {
        return NextResponse.json({ success: false, error: "El estado de la tarea no es válido." }, { status: 400 });
      }
      data.status = status;
      data.completedAt = status === TASK_STATUS.COMPLETED ? new Date() : null;
    }
    if (title !== undefined) {
      if (typeof title !== "string" || !title.trim()) {
        return NextResponse.json({ success: false, error: "El título de la tarea no puede quedar vacío." }, { status: 400 });
      }
      data.title = title.trim();
    }
    if (priority !== undefined) {
      if (typeof priority !== "string" || !(TASK_PRIORITIES as readonly string[]).includes(priority)) {
        return NextResponse.json({ success: false, error: "La prioridad no es válida." }, { status: 400 });
      }
      data.priority = priority;
    }
    if (dueDate !== undefined) {
      if (!dueDate) {
        data.dueDate = null;
      } else {
        const parsedDate = new Date(dueDate);
        if (isNaN(parsedDate.getTime())) {
          return NextResponse.json({ success: false, error: "La fecha límite no es válida." }, { status: 400 });
        }
        data.dueDate = parsedDate;
      }
    }

    const task = await prisma.task.update({
      where: { id },
      data,
    });

    return NextResponse.json({ success: true, task });
  } catch (error) {
    console.error("PUT /api/tasks error:", error);
    return NextResponse.json({ success: false, error: "Error al actualizar tarea." }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const { user, errorResponse } = await requireRole(req, ["admin"]);
    if (errorResponse) return errorResponse;

    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id");

    if (!id) {
      return NextResponse.json({ success: false, error: "ID es requerido." }, { status: 400 });
    }

    const existing = await prisma.task.findFirst({
      where: {
        id,
        OR: [
          { client: { organizationId: user!.organizationId } },
          { lead: { organizationId: user!.organizationId } },
          { user: { memberships: { some: { organizationId: user!.organizationId } } } },
        ],
      },
    });

    if (!existing) {
      return NextResponse.json({ success: false, error: "Tarea no encontrada en su organización." }, { status: 404 });
    }

    if (user!.isClientUser && existing.clientId !== user!.clientId) {
      return NextResponse.json(
        { success: false, error: "Acceso denegado. No puede eliminar tareas de otra empresa." },
        { status: 403 }
      );
    }

    const task = await prisma.task.delete({
      where: { id },
    });

    return NextResponse.json({ success: true, task });
  } catch (error) {
    console.error("DELETE /api/tasks error:", error);
    return NextResponse.json({ success: false, error: "Error al eliminar tarea." }, { status: 500 });
  }
}
