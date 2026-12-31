/**
 * Ejecutor multi-tenant de herramientas de Bunker Assistant sobre Prisma.
 * Cada lectura y escritura exige `organizationId` de sesión y fuerza aislamiento por marca (`clientId`)
 * según el rol y la marca activa (Regla 0 y Regla 3). Cada escritura deja trazabilidad en AuditLog.
 */

import type { Prisma } from "@prisma/client";
import type { AuthenticatedUser } from "@/lib/auth";
import { APPOINTMENT_LOCATION, APPOINTMENT_STATUS } from "@/lib/constants/appointments";
import {
  BUNKER_ASSISTANT_AUDIT_ACTION,
  BUNKER_ASSISTANT_TOOL,
  BUNKER_ASSISTANT_WRITE_TOOLS,
  type BunkerAssistantToolName,
} from "@/lib/constants/bunker-assistant";
import {
  ACTIVITY_OUTCOME,
  ACTIVITY_TYPE,
  LEAD_SOURCE,
  LEAD_STATUS,
  OPPORTUNITY_STATUS,
  TASK_PRIORITY,
  TASK_STATUS,
} from "@/lib/constants/crm";
import { MESSAGE_DIRECTION } from "@/lib/constants/messaging";
import { resolveEffectiveBrandScope } from "@/lib/bunker-assistant/tool-declarations";
import { validateAndNormalizePhone } from "@/lib/phone";
import { prisma } from "@/lib/prisma";

export interface AssistantExecutionContext {
  user: AuthenticatedUser;
  /** Marca activa en la barra lateral (`?clientId=`), o `null` si admin está en vista general. */
  activeClientId: string | null;
  timezone: string;
}

export interface ToolExecutionOutput {
  data: Record<string, unknown>;
  actionLabel: string;
  mutated: boolean;
  ok: boolean;
}

function asString(v: unknown): string | undefined {
  return typeof v === "string" && v.trim() ? v.trim() : undefined;
}

function asNumber(v: unknown): number | undefined {
  if (typeof v === "number" && Number.isFinite(v)) return v;
  if (typeof v === "string" && v.trim() !== "") {
    const n = Number(v);
    if (Number.isFinite(n)) return n;
  }
  return undefined;
}

function asBoolean(v: unknown): boolean | undefined {
  return typeof v === "boolean" ? v : undefined;
}

function clampInt(v: unknown, fallback: number, min: number, max: number): number {
  const n = asNumber(v);
  if (n === undefined) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(n)));
}

function parseIsoDate(raw: unknown): Date | null {
  const s = asString(raw);
  if (!s) return null;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
}

async function resolveClientByNameOrScope(
  ctx: AssistantExecutionContext,
  requestedClientName?: string
): Promise<{ clientId: string | null; error?: string }> {
  const { lockedClientId } = resolveEffectiveBrandScope({
    isClientUser: ctx.user.isClientUser,
    userClientId: ctx.user.clientId,
    activeClientId: ctx.activeClientId,
  });

  if (lockedClientId) {
    return { clientId: lockedClientId };
  }

  if (!requestedClientName) {
    return { clientId: null };
  }

  const found = await prisma.client.findFirst({
    where: {
      organizationId: ctx.user.organizationId,
      isDeleted: false,
      name: { contains: requestedClientName, mode: "insensitive" },
    },
    select: { id: true, name: true },
  });

  if (!found) {
    return { clientId: null, error: `No encontré ninguna marca que coincida con "${requestedClientName}".` };
  }
  return { clientId: found.id };
}

async function writeAudit(
  ctx: AssistantExecutionContext,
  action: string,
  entityType: string,
  entityId: string,
  details: Record<string, unknown>
) {
  await prisma.auditLog.create({
    data: {
      organizationId: ctx.user.organizationId,
      userId: ctx.user.id,
      action,
      entityType,
      entityId,
      detailsJson: JSON.stringify(details),
    },
  });
}

function canViewCampaigns(user: AuthenticatedUser): boolean {
  return !user.isClientUser || Boolean(user.isClientOwner);
}

function taskOrgScopeWhere(orgId: string, clientId: string | null): Prisma.TaskWhereInput {
  if (clientId) return { clientId };
  return {
    OR: [
      { client: { organizationId: orgId } },
      { lead: { organizationId: orgId } },
      { user: { memberships: { some: { organizationId: orgId } } } },
    ],
  };
}

export async function executeBunkerAssistantTool(
  toolName: string,
  args: Record<string, unknown>,
  ctx: AssistantExecutionContext
): Promise<ToolExecutionOutput> {
  const name = toolName as BunkerAssistantToolName;
  const isWrite = BUNKER_ASSISTANT_WRITE_TOOLS.has(name);
  const orgId = ctx.user.organizationId;

  try {
    switch (name) {
      case BUNKER_ASSISTANT_TOOL.GET_CRM_SUMMARY: {
        const days = clampInt(args.days, 7, 1, 90);
        const resolved = await resolveClientByNameOrScope(ctx, asString(args.clientName));
        if (resolved.error) {
          return { ok: false, mutated: false, actionLabel: "Resumen del CRM", data: { error: resolved.error } };
        }
        const clientFilter = resolved.clientId ? { clientId: resolved.clientId } : {};
        const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
        const now = new Date();
        const startOfToday = new Date(now);
        startOfToday.setUTCHours(0, 0, 0, 0);
        const inSevenDays = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

        const [
          totalLeads,
          recentLeads,
          leadsByStatus,
          pendingTasks,
          overdueTasks,
          upcomingAppointments,
          openOpportunities,
          recentMessagesCount,
        ] = await Promise.all([
          prisma.lead.count({ where: { organizationId: orgId, isDeleted: false, ...clientFilter } }),
          prisma.lead.count({
            where: { organizationId: orgId, isDeleted: false, createdAt: { gte: since }, ...clientFilter },
          }),
          prisma.lead.groupBy({
            by: ["status"],
            where: { organizationId: orgId, isDeleted: false, ...clientFilter },
            _count: { id: true },
          }),
          prisma.task.count({
            where: {
              status: TASK_STATUS.PENDING,
              ...taskOrgScopeWhere(orgId, resolved.clientId),
            },
          }),
          prisma.task.count({
            where: {
              status: TASK_STATUS.PENDING,
              dueDate: { lt: now },
              ...taskOrgScopeWhere(orgId, resolved.clientId),
            },
          }),
          prisma.appointment.count({
            where: {
              organizationId: orgId,
              ...clientFilter,
              status: { in: [APPOINTMENT_STATUS.SCHEDULED, APPOINTMENT_STATUS.CONFIRMED] },
              scheduledAt: { gte: startOfToday, lte: inSevenDays },
            },
          }),
          prisma.opportunity.aggregate({
            where: { organizationId: orgId, isDeleted: false, status: OPPORTUNITY_STATUS.OPEN, ...clientFilter },
            _count: { id: true },
            _sum: { value: true },
          }),
          prisma.message.count({
            where: { organizationId: orgId, createdAt: { gte: since }, ...clientFilter },
          }),
        ]);

        const statusCounts: Record<string, number> = {};
        for (const row of leadsByStatus) statusCounts[row.status] = row._count.id;

        return {
          ok: true,
          mutated: false,
          actionLabel: `Consultó resumen del CRM (${days}d)`,
          data: {
            days,
            totalLeads,
            newLeadsInWindow: recentLeads,
            leadsByStatus: statusCounts,
            pendingTasks,
            overdueTasks,
            upcomingAppointmentsNext7Days: upcomingAppointments,
            openOpportunitiesCount: openOpportunities._count.id,
            openPipelineValue: openOpportunities._sum.value ?? 0,
            messagesInWindow: recentMessagesCount,
          },
        };
      }

      case BUNKER_ASSISTANT_TOOL.SEARCH_LEADS: {
        const query = asString(args.query);
        const status = asString(args.status);
        const limit = clampInt(args.limit, 10, 1, 25);
        const resolved = await resolveClientByNameOrScope(ctx, asString(args.clientName));
        if (resolved.error) {
          return { ok: false, mutated: false, actionLabel: "Buscar prospectos", data: { error: resolved.error } };
        }

        const where: Prisma.LeadWhereInput = {
          organizationId: orgId,
          isDeleted: false,
          ...(resolved.clientId ? { clientId: resolved.clientId } : {}),
          ...(status ? { status } : {}),
        };
        if (query) {
          where.OR = [
            { name: { contains: query, mode: "insensitive" } },
            { phone: { contains: query, mode: "insensitive" } },
            { normalizedPhone: { contains: query, mode: "insensitive" } },
            { email: { contains: query, mode: "insensitive" } },
            { companyName: { contains: query, mode: "insensitive" } },
          ];
        }

        const leads = await prisma.lead.findMany({
          where,
          take: limit,
          orderBy: { updatedAt: "desc" },
          select: {
            id: true,
            name: true,
            phone: true,
            email: true,
            companyName: true,
            status: true,
            source: true,
            estimatedValue: true,
            notes: true,
            createdAt: true,
            client: { select: { id: true, name: true } },
            owner: { select: { name: true } },
          },
        });

        return {
          ok: true,
          mutated: false,
          actionLabel: query ? `Buscó prospectos: "${query}"` : "Consultó prospectos",
          data: {
            count: leads.length,
            leads: leads.map((l) => ({
              id: l.id,
              name: l.name,
              phone: l.phone,
              email: l.email,
              companyName: l.companyName,
              status: l.status,
              source: l.source,
              estimatedValue: l.estimatedValue ?? 0,
              notes: l.notes?.slice(0, 200) ?? null,
              brand: l.client?.name ?? null,
              owner: l.owner?.name ?? null,
              createdAt: l.createdAt.toISOString(),
            })),
          },
        };
      }

      case BUNKER_ASSISTANT_TOOL.GET_LEAD_DETAIL: {
        const leadId = asString(args.leadId);
        if (!leadId) {
          return { ok: false, mutated: false, actionLabel: "Detalle de prospecto", data: { error: "Falta leadId." } };
        }
        const { lockedClientId } = resolveEffectiveBrandScope({
          isClientUser: ctx.user.isClientUser,
          userClientId: ctx.user.clientId,
          activeClientId: ctx.activeClientId,
        });

        const lead = await prisma.lead.findFirst({
          where: {
            id: leadId,
            organizationId: orgId,
            isDeleted: false,
            ...(lockedClientId ? { clientId: lockedClientId } : {}),
          },
          select: {
            id: true,
            name: true,
            phone: true,
            email: true,
            companyName: true,
            status: true,
            source: true,
            estimatedValue: true,
            notes: true,
            createdAt: true,
            client: { select: { name: true } },
            owner: { select: { name: true } },
            tasks: {
              take: 5,
              orderBy: { createdAt: "desc" },
              select: { id: true, title: true, status: true, priority: true, dueDate: true },
            },
            appointments: {
              take: 5,
              orderBy: { scheduledAt: "desc" },
              select: { id: true, title: true, scheduledAt: true, status: true, locationType: true },
            },
            activities: {
              take: 5,
              orderBy: { performedAt: "desc" },
              select: { id: true, type: true, title: true, description: true, performedAt: true },
            },
            messages: {
              take: 8,
              orderBy: { createdAt: "desc" },
              select: { channel: true, direction: true, body: true, createdAt: true },
            },
          },
        });

        if (!lead) {
          return {
            ok: false,
            mutated: false,
            actionLabel: "Detalle de prospecto",
            data: { error: "No encontré ese prospecto en la marca actual." },
          };
        }

        return {
          ok: true,
          mutated: false,
          actionLabel: `Revisó ficha de ${lead.name}`,
          data: {
            id: lead.id,
            name: lead.name,
            phone: lead.phone,
            email: lead.email,
            companyName: lead.companyName,
            status: lead.status,
            source: lead.source,
            estimatedValue: lead.estimatedValue ?? 0,
            notes: lead.notes,
            brand: lead.client?.name ?? null,
            owner: lead.owner?.name ?? null,
            tasks: lead.tasks,
            appointments: lead.appointments,
            activities: lead.activities,
            recentMessages: lead.messages.map((m) => ({
              channel: m.channel,
              direction: m.direction,
              body: m.body.slice(0, 240),
              at: m.createdAt.toISOString(),
            })),
          },
        };
      }

      case BUNKER_ASSISTANT_TOOL.CREATE_LEAD: {
        const leadName = asString(args.name);
        if (!leadName) {
          return {
            ok: false,
            mutated: false,
            actionLabel: "Crear prospecto",
            data: { error: "El nombre del prospecto es obligatorio." },
          };
        }
        const resolved = await resolveClientByNameOrScope(ctx, asString(args.clientName));
        if (resolved.error) {
          return { ok: false, mutated: false, actionLabel: "Crear prospecto", data: { error: resolved.error } };
        }

        const rawPhone = asString(args.phone);
        let phone: string | null = null;
        let normalizedPhone: string | null = null;
        if (rawPhone) {
          const check = validateAndNormalizePhone(rawPhone);
          if (check.isValid) {
            phone = check.formatted ?? rawPhone;
            normalizedPhone = check.normalized;
          } else {
            // Guarda el texto tal cual si el usuario dio un número incompleto sin bloquear el alta.
            phone = rawPhone;
          }
        }

        const statusRaw = asString(args.status);
        const status =
          statusRaw && (Object.values(LEAD_STATUS) as string[]).includes(statusRaw) ? statusRaw : LEAD_STATUS.NEW;
        const sourceRaw = asString(args.source);
        const source =
          sourceRaw && (Object.values(LEAD_SOURCE) as string[]).includes(sourceRaw) ? sourceRaw : LEAD_SOURCE.MANUAL;

        const created = await prisma.lead.create({
          data: {
            organizationId: orgId,
            clientId: resolved.clientId,
            ownerId: ctx.user.id,
            name: leadName,
            phone,
            normalizedPhone,
            email: asString(args.email) ?? null,
            companyName: asString(args.companyName) ?? null,
            source,
            status,
            estimatedValue: asNumber(args.estimatedValue) ?? 0,
            notes: asString(args.notes) ?? null,
          },
          select: {
            id: true,
            name: true,
            phone: true,
            email: true,
            companyName: true,
            status: true,
            estimatedValue: true,
            client: { select: { name: true } },
          },
        });

        await writeAudit(ctx, BUNKER_ASSISTANT_AUDIT_ACTION.LEAD_CREATED, "Lead", created.id, {
          name: created.name,
          clientId: resolved.clientId,
        });

        return {
          ok: true,
          mutated: true,
          actionLabel: `Creó prospecto: ${created.name}`,
          data: { created },
        };
      }

      case BUNKER_ASSISTANT_TOOL.UPDATE_LEAD: {
        const leadId = asString(args.leadId);
        if (!leadId) {
          return { ok: false, mutated: false, actionLabel: "Editar prospecto", data: { error: "Falta leadId." } };
        }
        const { lockedClientId } = resolveEffectiveBrandScope({
          isClientUser: ctx.user.isClientUser,
          userClientId: ctx.user.clientId,
          activeClientId: ctx.activeClientId,
        });

        const existing = await prisma.lead.findFirst({
          where: {
            id: leadId,
            organizationId: orgId,
            isDeleted: false,
            ...(lockedClientId ? { clientId: lockedClientId } : {}),
          },
          select: { id: true, name: true, notes: true },
        });
        if (!existing) {
          return {
            ok: false,
            mutated: false,
            actionLabel: "Editar prospecto",
            data: { error: "No encontré ese prospecto en la marca actual." },
          };
        }

        const updateData: Prisma.LeadUpdateInput = {};
        const nextName = asString(args.name);
        if (nextName) updateData.name = nextName;
        const nextEmail = asString(args.email);
        if (nextEmail !== undefined) updateData.email = nextEmail;
        const nextCompany = asString(args.companyName);
        if (nextCompany !== undefined) updateData.companyName = nextCompany;

        const nextStatus = asString(args.status);
        if (nextStatus && (Object.values(LEAD_STATUS) as string[]).includes(nextStatus)) {
          updateData.status = nextStatus;
        }

        const nextVal = asNumber(args.estimatedValue);
        if (nextVal !== undefined) updateData.estimatedValue = nextVal;

        const rawPhone = asString(args.phone);
        if (rawPhone) {
          const check = validateAndNormalizePhone(rawPhone);
          updateData.phone = check.isValid ? check.formatted ?? rawPhone : rawPhone;
          if (check.isValid) updateData.normalizedPhone = check.normalized;
        }

        const nextNotes = asString(args.notes);
        if (nextNotes) {
          updateData.notes =
            asBoolean(args.appendNotes) && existing.notes
              ? `${existing.notes}\n\n${nextNotes}`
              : nextNotes;
        }

        if (Object.keys(updateData).length === 0) {
          return {
            ok: false,
            mutated: false,
            actionLabel: `Editar ${existing.name}`,
            data: { error: "No se indicaron campos válidos para actualizar." },
          };
        }

        const updated = await prisma.lead.update({
          where: { id: existing.id },
          data: updateData,
          select: {
            id: true,
            name: true,
            phone: true,
            email: true,
            companyName: true,
            status: true,
            estimatedValue: true,
            notes: true,
          },
        });

        await writeAudit(ctx, BUNKER_ASSISTANT_AUDIT_ACTION.LEAD_UPDATED, "Lead", updated.id, {
          fields: Object.keys(updateData),
        });

        return {
          ok: true,
          mutated: true,
          actionLabel: `Editó prospecto: ${updated.name}`,
          data: { updated },
        };
      }

      case BUNKER_ASSISTANT_TOOL.LIST_TASKS: {
        const status = asString(args.status) ?? TASK_STATUS.PENDING;
        const priority = asString(args.priority);
        const leadId = asString(args.leadId);
        const limit = clampInt(args.limit, 15, 1, 30);
        const { lockedClientId } = resolveEffectiveBrandScope({
          isClientUser: ctx.user.isClientUser,
          userClientId: ctx.user.clientId,
          activeClientId: ctx.activeClientId,
        });

        const tasks = await prisma.task.findMany({
          where: {
            status,
            ...(priority ? { priority } : {}),
            ...(leadId ? { leadId } : {}),
            ...taskOrgScopeWhere(orgId, lockedClientId),
          },
          take: limit,
          orderBy: [{ dueDate: "asc" }, { createdAt: "desc" }],
          select: {
            id: true,
            title: true,
            description: true,
            status: true,
            priority: true,
            dueDate: true,
            lead: { select: { id: true, name: true } },
            client: { select: { name: true } },
            user: { select: { name: true } },
          },
        });

        return {
          ok: true,
          mutated: false,
          actionLabel: "Consultó tareas",
          data: {
            count: tasks.length,
            tasks: tasks.map((t) => ({
              id: t.id,
              title: t.title,
              description: t.description,
              status: t.status,
              priority: t.priority,
              dueDate: t.dueDate?.toISOString() ?? null,
              leadName: t.lead?.name ?? null,
              brand: t.client?.name ?? null,
              assignee: t.user?.name ?? null,
            })),
          },
        };
      }

      case BUNKER_ASSISTANT_TOOL.CREATE_TASK: {
        const title = asString(args.title);
        if (!title) {
          return { ok: false, mutated: false, actionLabel: "Crear tarea", data: { error: "Falta el título de la tarea." } };
        }
        const resolved = await resolveClientByNameOrScope(ctx, asString(args.clientName));
        if (resolved.error) {
          return { ok: false, mutated: false, actionLabel: "Crear tarea", data: { error: resolved.error } };
        }

        const leadId = asString(args.leadId);
        let taskClientId = resolved.clientId;
        if (leadId) {
          const lead = await prisma.lead.findFirst({
            where: {
              id: leadId,
              organizationId: orgId,
              isDeleted: false,
              ...(resolved.clientId ? { clientId: resolved.clientId } : {}),
            },
            select: { id: true, clientId: true },
          });
          if (!lead) {
            return {
              ok: false,
              mutated: false,
              actionLabel: "Crear tarea",
              data: { error: "El prospecto indicado no pertenece a esta marca." },
            };
          }
          taskClientId = taskClientId ?? lead.clientId;
        }

        const priorityRaw = asString(args.priority);
        const priority =
          priorityRaw && (Object.values(TASK_PRIORITY) as string[]).includes(priorityRaw)
            ? priorityRaw
            : TASK_PRIORITY.MEDIUM;

        const created = await prisma.task.create({
          data: {
            userId: ctx.user.id,
            clientId: taskClientId,
            leadId: leadId ?? null,
            title,
            description: asString(args.description) ?? null,
            priority,
            status: TASK_STATUS.PENDING,
            dueDate: parseIsoDate(args.dueDateIso),
          },
          select: { id: true, title: true, priority: true, status: true, dueDate: true },
        });

        await writeAudit(ctx, BUNKER_ASSISTANT_AUDIT_ACTION.TASK_CREATED, "Task", created.id, { title: created.title });

        return {
          ok: true,
          mutated: true,
          actionLabel: `Creó tarea: ${created.title}`,
          data: { created },
        };
      }

      case BUNKER_ASSISTANT_TOOL.UPDATE_TASK: {
        const taskId = asString(args.taskId);
        if (!taskId) {
          return { ok: false, mutated: false, actionLabel: "Editar tarea", data: { error: "Falta taskId." } };
        }
        const { lockedClientId } = resolveEffectiveBrandScope({
          isClientUser: ctx.user.isClientUser,
          userClientId: ctx.user.clientId,
          activeClientId: ctx.activeClientId,
        });

        const existing = await prisma.task.findFirst({
          where: {
            id: taskId,
            ...taskOrgScopeWhere(orgId, lockedClientId),
          },
          select: { id: true, title: true },
        });
        if (!existing) {
          return { ok: false, mutated: false, actionLabel: "Editar tarea", data: { error: "No encontré esa tarea." } };
        }

        const updateData: Prisma.TaskUpdateInput = {};
        const nextTitle = asString(args.title);
        if (nextTitle) updateData.title = nextTitle;
        const nextDesc = asString(args.description);
        if (nextDesc !== undefined) updateData.description = nextDesc;
        const nextPriority = asString(args.priority);
        if (nextPriority && (Object.values(TASK_PRIORITY) as string[]).includes(nextPriority)) {
          updateData.priority = nextPriority;
        }
        const nextStatus = asString(args.status);
        if (nextStatus && (Object.values(TASK_STATUS) as string[]).includes(nextStatus)) {
          updateData.status = nextStatus;
          updateData.completedAt = nextStatus === TASK_STATUS.COMPLETED ? new Date() : null;
        }
        const nextDue = parseIsoDate(args.dueDateIso);
        if (nextDue) updateData.dueDate = nextDue;

        const updated = await prisma.task.update({
          where: { id: existing.id },
          data: updateData,
          select: { id: true, title: true, status: true, priority: true, dueDate: true },
        });

        await writeAudit(ctx, BUNKER_ASSISTANT_AUDIT_ACTION.TASK_UPDATED, "Task", updated.id, {
          fields: Object.keys(updateData),
        });

        return {
          ok: true,
          mutated: true,
          actionLabel:
            updated.status === TASK_STATUS.COMPLETED
              ? `Completó tarea: ${updated.title}`
              : `Editó tarea: ${updated.title}`,
          data: { updated },
        };
      }

      case BUNKER_ASSISTANT_TOOL.LIST_APPOINTMENTS: {
        const limit = clampInt(args.limit, 15, 1, 30);
        const status = asString(args.status);
        const leadId = asString(args.leadId);
        const fromDate = parseIsoDate(args.fromIso) ?? new Date(new Date().setUTCHours(0, 0, 0, 0));
        const toDate = parseIsoDate(args.toIso);
        const { lockedClientId } = resolveEffectiveBrandScope({
          isClientUser: ctx.user.isClientUser,
          userClientId: ctx.user.clientId,
          activeClientId: ctx.activeClientId,
        });

        const appointments = await prisma.appointment.findMany({
          where: {
            organizationId: orgId,
            ...(lockedClientId ? { clientId: lockedClientId } : {}),
            ...(status ? { status } : {}),
            ...(leadId ? { leadId } : {}),
            scheduledAt: { gte: fromDate, ...(toDate ? { lte: toDate } : {}) },
          },
          take: limit,
          orderBy: { scheduledAt: "asc" },
          select: {
            id: true,
            title: true,
            scheduledAt: true,
            durationMinutes: true,
            status: true,
            locationType: true,
            locationAddress: true,
            customerName: true,
            customerPhone: true,
            internalNotes: true,
            lead: { select: { name: true, phone: true } },
            client: { select: { name: true } },
          },
        });

        return {
          ok: true,
          mutated: false,
          actionLabel: "Consultó citas y agenda",
          data: {
            count: appointments.length,
            appointments: appointments.map((a) => ({
              id: a.id,
              title: a.title,
              scheduledAt: a.scheduledAt.toISOString(),
              durationMinutes: a.durationMinutes,
              status: a.status,
              locationType: a.locationType,
              locationAddress: a.locationAddress,
              customerName: a.customerName ?? a.lead?.name ?? null,
              customerPhone: a.customerPhone ?? a.lead?.phone ?? null,
              notes: a.internalNotes,
              brand: a.client?.name ?? null,
            })),
          },
        };
      }

      case BUNKER_ASSISTANT_TOOL.CREATE_APPOINTMENT: {
        const title = asString(args.title);
        const scheduledAt = parseIsoDate(args.scheduledAtIso);
        if (!title || !scheduledAt) {
          return {
            ok: false,
            mutated: false,
            actionLabel: "Agendar cita",
            data: { error: "Se requiere título y fecha/hora válida (ISO 8601) para agendar la cita." },
          };
        }

        const resolved = await resolveClientByNameOrScope(ctx, asString(args.clientName));
        if (resolved.error) {
          return { ok: false, mutated: false, actionLabel: "Agendar cita", data: { error: resolved.error } };
        }

        const leadId = asString(args.leadId);
        let apptClientId = resolved.clientId;
        let customerName = asString(args.customerName) ?? null;
        let customerPhone = asString(args.customerPhone) ?? null;
        let customerEmail = asString(args.customerEmail) ?? null;

        if (leadId) {
          const lead = await prisma.lead.findFirst({
            where: {
              id: leadId,
              organizationId: orgId,
              isDeleted: false,
              ...(resolved.clientId ? { clientId: resolved.clientId } : {}),
            },
            select: { id: true, clientId: true, name: true, phone: true, email: true },
          });
          if (!lead) {
            return {
              ok: false,
              mutated: false,
              actionLabel: "Agendar cita",
              data: { error: "El prospecto indicado no pertenece a esta marca." },
            };
          }
          apptClientId = apptClientId ?? lead.clientId;
          customerName = customerName ?? lead.name;
          customerPhone = customerPhone ?? lead.phone;
          customerEmail = customerEmail ?? lead.email;
        }

        const locRaw = asString(args.locationType);
        const locationType =
          locRaw && (Object.values(APPOINTMENT_LOCATION) as string[]).includes(locRaw)
            ? locRaw
            : APPOINTMENT_LOCATION.VIDEO_CALL;

        const created = await prisma.appointment.create({
          data: {
            organizationId: orgId,
            clientId: apptClientId,
            leadId: leadId ?? null,
            userId: ctx.user.id,
            title,
            scheduledAt,
            durationMinutes: clampInt(args.durationMinutes, 40, 15, 240),
            status: APPOINTMENT_STATUS.SCHEDULED,
            locationType,
            locationAddress: asString(args.locationAddress) ?? null,
            customerName,
            customerPhone,
            customerEmail,
            internalNotes: asString(args.notes) ?? null,
          },
          select: {
            id: true,
            title: true,
            scheduledAt: true,
            durationMinutes: true,
            status: true,
            locationType: true,
            customerName: true,
          },
        });

        await writeAudit(ctx, BUNKER_ASSISTANT_AUDIT_ACTION.APPOINTMENT_CREATED, "Appointment", created.id, {
          title: created.title,
          scheduledAt: created.scheduledAt.toISOString(),
        });

        return {
          ok: true,
          mutated: true,
          actionLabel: `Agendó cita: ${created.title}`,
          data: { created },
        };
      }

      case BUNKER_ASSISTANT_TOOL.UPDATE_APPOINTMENT: {
        const appointmentId = asString(args.appointmentId);
        if (!appointmentId) {
          return { ok: false, mutated: false, actionLabel: "Editar cita", data: { error: "Falta appointmentId." } };
        }
        const { lockedClientId } = resolveEffectiveBrandScope({
          isClientUser: ctx.user.isClientUser,
          userClientId: ctx.user.clientId,
          activeClientId: ctx.activeClientId,
        });

        const existing = await prisma.appointment.findFirst({
          where: {
            id: appointmentId,
            organizationId: orgId,
            ...(lockedClientId ? { clientId: lockedClientId } : {}),
          },
          select: { id: true, title: true },
        });
        if (!existing) {
          return { ok: false, mutated: false, actionLabel: "Editar cita", data: { error: "No encontré esa cita." } };
        }

        const updateData: Prisma.AppointmentUpdateInput = {};
        const nextTitle = asString(args.title);
        if (nextTitle) updateData.title = nextTitle;
        const nextDate = parseIsoDate(args.scheduledAtIso);
        if (nextDate) updateData.scheduledAt = nextDate;
        const nextDuration = asNumber(args.durationMinutes);
        if (nextDuration !== undefined) updateData.durationMinutes = clampInt(nextDuration, 40, 15, 240);
        const nextStatus = asString(args.status);
        if (nextStatus && (Object.values(APPOINTMENT_STATUS) as string[]).includes(nextStatus)) {
          updateData.status = nextStatus;
        }
        const nextLoc = asString(args.locationType);
        if (nextLoc && (Object.values(APPOINTMENT_LOCATION) as string[]).includes(nextLoc)) {
          updateData.locationType = nextLoc;
        }
        const nextAddr = asString(args.locationAddress);
        if (nextAddr !== undefined) updateData.locationAddress = nextAddr;
        const nextNotes = asString(args.notes);
        if (nextNotes !== undefined) updateData.internalNotes = nextNotes;

        const updated = await prisma.appointment.update({
          where: { id: existing.id },
          data: updateData,
          select: { id: true, title: true, scheduledAt: true, status: true, locationType: true },
        });

        await writeAudit(ctx, BUNKER_ASSISTANT_AUDIT_ACTION.APPOINTMENT_UPDATED, "Appointment", updated.id, {
          fields: Object.keys(updateData),
        });

        return {
          ok: true,
          mutated: true,
          actionLabel: `Actualizó cita: ${updated.title}`,
          data: { updated },
        };
      }

      case BUNKER_ASSISTANT_TOOL.CREATE_ACTIVITY: {
        const title = asString(args.title);
        if (!title) {
          return { ok: false, mutated: false, actionLabel: "Registrar actividad", data: { error: "Falta el título." } };
        }
        const { lockedClientId } = resolveEffectiveBrandScope({
          isClientUser: ctx.user.isClientUser,
          userClientId: ctx.user.clientId,
          activeClientId: ctx.activeClientId,
        });

        const leadId = asString(args.leadId);
        let actClientId = lockedClientId;
        if (leadId) {
          const lead = await prisma.lead.findFirst({
            where: {
              id: leadId,
              organizationId: orgId,
              isDeleted: false,
              ...(lockedClientId ? { clientId: lockedClientId } : {}),
            },
            select: { id: true, clientId: true },
          });
          if (!lead) {
            return {
              ok: false,
              mutated: false,
              actionLabel: "Registrar actividad",
              data: { error: "No encontré ese prospecto en la marca actual." },
            };
          }
          actClientId = actClientId ?? lead.clientId;
        }

        const typeRaw = asString(args.type);
        const type =
          typeRaw && (Object.values(ACTIVITY_TYPE) as string[]).includes(typeRaw) ? typeRaw : ACTIVITY_TYPE.NOTE;
        const outcomeRaw = asString(args.outcome);
        const outcome =
          outcomeRaw && (Object.values(ACTIVITY_OUTCOME) as string[]).includes(outcomeRaw)
            ? outcomeRaw
            : ACTIVITY_OUTCOME.COMPLETED;

        const created = await prisma.activity.create({
          data: {
            userId: ctx.user.id,
            clientId: actClientId,
            leadId: leadId ?? null,
            type,
            title,
            description: asString(args.description) ?? null,
            outcome,
          },
          select: { id: true, type: true, title: true, outcome: true, performedAt: true },
        });

        await writeAudit(ctx, BUNKER_ASSISTANT_AUDIT_ACTION.ACTIVITY_CREATED, "Activity", created.id, {
          type: created.type,
          title: created.title,
        });

        return {
          ok: true,
          mutated: true,
          actionLabel: `Registró actividad: ${created.title}`,
          data: { created },
        };
      }

      case BUNKER_ASSISTANT_TOOL.LIST_OPPORTUNITIES: {
        const status = asString(args.status);
        const query = asString(args.query);
        const limit = clampInt(args.limit, 15, 1, 30);
        const { lockedClientId } = resolveEffectiveBrandScope({
          isClientUser: ctx.user.isClientUser,
          userClientId: ctx.user.clientId,
          activeClientId: ctx.activeClientId,
        });

        const [stages, opportunities] = await Promise.all([
          prisma.pipelineStage.findMany({
            where: { organizationId: orgId },
            orderBy: { order: "asc" },
            select: { id: true, name: true, order: true },
          }),
          prisma.opportunity.findMany({
            where: {
              organizationId: orgId,
              isDeleted: false,
              ...(lockedClientId ? { clientId: lockedClientId } : {}),
              ...(status ? { status } : {}),
              ...(query
                ? {
                    OR: [
                      { title: { contains: query, mode: "insensitive" } },
                      { lead: { name: { contains: query, mode: "insensitive" } } },
                    ],
                  }
                : {}),
            },
            take: limit,
            orderBy: { updatedAt: "desc" },
            select: {
              id: true,
              title: true,
              value: true,
              probability: true,
              status: true,
              stage: { select: { name: true } },
              lead: { select: { id: true, name: true } },
              client: { select: { name: true } },
            },
          }),
        ]);

        return {
          ok: true,
          mutated: false,
          actionLabel: "Consultó pipeline de oportunidades",
          data: {
            stages: stages.map((s) => s.name),
            count: opportunities.length,
            opportunities: opportunities.map((o) => ({
              id: o.id,
              title: o.title,
              stage: o.stage.name,
              value: o.value,
              probability: o.probability,
              status: o.status,
              leadName: o.lead?.name ?? null,
              brand: o.client?.name ?? null,
            })),
          },
        };
      }

      case BUNKER_ASSISTANT_TOOL.UPSERT_OPPORTUNITY: {
        const opportunityId = asString(args.opportunityId);
        const stageName = asString(args.stageName);
        const stages = await prisma.pipelineStage.findMany({
          where: { organizationId: orgId },
          orderBy: { order: "asc" },
          select: { id: true, name: true },
        });
        if (stages.length === 0) {
          return {
            ok: false,
            mutated: false,
            actionLabel: "Pipeline",
            data: { error: "La organización aún no tiene etapas de pipeline configuradas." },
          };
        }

        const matchedStage = stageName
          ? stages.find((s) => s.name.toLowerCase().includes(stageName.toLowerCase()))
          : undefined;

        const { lockedClientId } = resolveEffectiveBrandScope({
          isClientUser: ctx.user.isClientUser,
          userClientId: ctx.user.clientId,
          activeClientId: ctx.activeClientId,
        });

        if (opportunityId) {
          const existing = await prisma.opportunity.findFirst({
            where: {
              id: opportunityId,
              organizationId: orgId,
              isDeleted: false,
              ...(lockedClientId ? { clientId: lockedClientId } : {}),
            },
            select: { id: true, title: true },
          });
          if (!existing) {
            return {
              ok: false,
              mutated: false,
              actionLabel: "Editar oportunidad",
              data: { error: "No encontré esa oportunidad en la marca actual." },
            };
          }

          const updateData: Prisma.OpportunityUpdateInput = {};
          const nextTitle = asString(args.title);
          if (nextTitle) updateData.title = nextTitle;
          if (matchedStage) updateData.stage = { connect: { id: matchedStage.id } };
          const nextValue = asNumber(args.value);
          if (nextValue !== undefined) updateData.value = nextValue;
          const nextProb = asNumber(args.probability);
          if (nextProb !== undefined) updateData.probability = clampInt(nextProb, 50, 0, 100);
          const nextStatus = asString(args.status);
          if (nextStatus && (Object.values(OPPORTUNITY_STATUS) as string[]).includes(nextStatus)) {
            updateData.status = nextStatus;
          }

          const updated = await prisma.opportunity.update({
            where: { id: existing.id },
            data: updateData,
            select: { id: true, title: true, value: true, probability: true, status: true, stage: { select: { name: true } } },
          });

          await writeAudit(ctx, BUNKER_ASSISTANT_AUDIT_ACTION.OPPORTUNITY_UPDATED, "Opportunity", updated.id, {
            fields: Object.keys(updateData),
          });

          return {
            ok: true,
            mutated: true,
            actionLabel: `Actualizó oportunidad: ${updated.title}`,
            data: { updated },
          };
        }

        const title = asString(args.title);
        if (!title) {
          return {
            ok: false,
            mutated: false,
            actionLabel: "Crear oportunidad",
            data: { error: "Falta el título para crear la oportunidad." },
          };
        }
        const resolved = await resolveClientByNameOrScope(ctx, asString(args.clientName));
        if (resolved.error) {
          return { ok: false, mutated: false, actionLabel: "Crear oportunidad", data: { error: resolved.error } };
        }

        const leadId = asString(args.leadId);
        let oppClientId = resolved.clientId;
        if (leadId) {
          const lead = await prisma.lead.findFirst({
            where: {
              id: leadId,
              organizationId: orgId,
              isDeleted: false,
              ...(resolved.clientId ? { clientId: resolved.clientId } : {}),
            },
            select: { id: true, clientId: true },
          });
          if (!lead) {
            return {
              ok: false,
              mutated: false,
              actionLabel: "Crear oportunidad",
              data: { error: "El prospecto no pertenece a esta marca." },
            };
          }
          oppClientId = oppClientId ?? lead.clientId;
        }

        const targetStage = matchedStage ?? stages[0];
        const created = await prisma.opportunity.create({
          data: {
            organizationId: orgId,
            stageId: targetStage.id,
            clientId: oppClientId,
            leadId: leadId ?? null,
            title,
            value: asNumber(args.value) ?? 0,
            probability: clampInt(args.probability, 50, 0, 100),
            status: OPPORTUNITY_STATUS.OPEN,
          },
          select: { id: true, title: true, value: true, probability: true, status: true, stage: { select: { name: true } } },
        });

        await writeAudit(ctx, BUNKER_ASSISTANT_AUDIT_ACTION.OPPORTUNITY_CREATED, "Opportunity", created.id, {
          title: created.title,
          stage: targetStage.name,
        });

        return {
          ok: true,
          mutated: true,
          actionLabel: `Creó oportunidad: ${created.title}`,
          data: { created },
        };
      }

      case BUNKER_ASSISTANT_TOOL.LIST_CAMPAIGNS: {
        if (!canViewCampaigns(ctx.user)) {
          return {
            ok: false,
            mutated: false,
            actionLabel: "Campañas",
            data: { error: "Solo administradores o dueños de empresa pueden consultar campañas publicitarias." },
          };
        }
        const onlyWithSpend = asBoolean(args.onlyWithSpend) ?? false;
        const limit = clampInt(args.limit, 15, 1, 30);
        const { lockedClientId } = resolveEffectiveBrandScope({
          isClientUser: ctx.user.isClientUser,
          userClientId: ctx.user.clientId,
          activeClientId: ctx.activeClientId,
        });

        const campaigns = await prisma.campaign.findMany({
          where: {
            organizationId: orgId,
            connectedAccountId: { not: null },
            ...(lockedClientId ? { connectedAccount: { clientId: lockedClientId } } : {}),
            ...(onlyWithSpend ? { OR: [{ spent: { gt: 0 } }, { impressions: { gt: 0 } }] } : {}),
          },
          take: limit,
          orderBy: [{ spent: "desc" }, { updatedAt: "desc" }],
          select: {
            id: true,
            name: true,
            platform: true,
            status: true,
            currency: true,
            spent: true,
            impressions: true,
            clicks: true,
            conversions: true,
            connectedAccount: { select: { accountName: true, client: { select: { name: true } } } },
          },
        });

        return {
          ok: true,
          mutated: false,
          actionLabel: "Consultó campañas publicitarias",
          data: {
            count: campaigns.length,
            campaigns: campaigns.map((c) => ({
              name: c.name,
              platform: c.platform,
              status: c.status,
              currency: c.currency ?? "USD",
              spent: c.spent,
              impressions: c.impressions,
              clicks: c.clicks,
              leads: c.conversions,
              cpl: c.conversions > 0 ? Number((c.spent / c.conversions).toFixed(2)) : null,
              accountName: c.connectedAccount?.accountName ?? null,
              brand: c.connectedAccount?.client?.name ?? null,
            })),
          },
        };
      }

      case BUNKER_ASSISTANT_TOOL.LIST_CLIENTS: {
        const { lockedClientId } = resolveEffectiveBrandScope({
          isClientUser: ctx.user.isClientUser,
          userClientId: ctx.user.clientId,
          activeClientId: ctx.activeClientId,
        });
        const query = asString(args.query);

        const clients = await prisma.client.findMany({
          where: {
            organizationId: orgId,
            isDeleted: false,
            ...(lockedClientId ? { id: lockedClientId } : {}),
            ...(query && !lockedClientId ? { name: { contains: query, mode: "insensitive" } } : {}),
          },
          take: 25,
          orderBy: { name: "asc" },
          select: {
            id: true,
            name: true,
            industry: true,
            status: true,
            _count: { select: { leads: true, opportunities: true } },
          },
        });

        return {
          ok: true,
          mutated: false,
          actionLabel: "Consultó marcas / empresas",
          data: {
            count: clients.length,
            clients: clients.map((c) => ({
              id: c.id,
              name: c.name,
              industry: c.industry,
              status: c.status,
              leadsCount: c._count.leads,
              opportunitiesCount: c._count.opportunities,
            })),
          },
        };
      }

      case BUNKER_ASSISTANT_TOOL.LIST_RECENT_MESSAGES: {
        const channel = asString(args.channel);
        const inboundOnly = asBoolean(args.inboundOnly) ?? false;
        const limit = clampInt(args.limit, 15, 1, 30);
        const { lockedClientId } = resolveEffectiveBrandScope({
          isClientUser: ctx.user.isClientUser,
          userClientId: ctx.user.clientId,
          activeClientId: ctx.activeClientId,
        });

        const messages = await prisma.message.findMany({
          where: {
            organizationId: orgId,
            ...(lockedClientId ? { clientId: lockedClientId } : {}),
            ...(channel ? { channel } : {}),
            ...(inboundOnly ? { direction: MESSAGE_DIRECTION.INBOUND } : {}),
          },
          take: limit,
          orderBy: { createdAt: "desc" },
          select: {
            channel: true,
            direction: true,
            recipient: true,
            body: true,
            createdAt: true,
            lead: { select: { id: true, name: true } },
            client: { select: { name: true } },
          },
        });

        return {
          ok: true,
          mutated: false,
          actionLabel: "Consultó mensajes recientes",
          data: {
            count: messages.length,
            messages: messages.map((m) => ({
              channel: m.channel,
              direction: m.direction,
              leadName: m.lead?.name ?? m.recipient,
              leadId: m.lead?.id ?? null,
              brand: m.client?.name ?? null,
              body: m.body.slice(0, 220),
              at: m.createdAt.toISOString(),
            })),
          },
        };
      }

      default:
        return {
          ok: false,
          mutated: false,
          actionLabel: `Herramienta desconocida (${toolName})`,
          data: { error: `La herramienta "${toolName}" no está habilitada.` },
        };
    }
  } catch (error) {
    console.error(`[bunker-assistant] Error ejecutando ${toolName}:`, error);
    return {
      ok: false,
      mutated: isWrite ? false : false,
      actionLabel: `Error en ${toolName}`,
      data: { error: "No fue posible completar esa acción en la base de datos." },
    };
  }
}
