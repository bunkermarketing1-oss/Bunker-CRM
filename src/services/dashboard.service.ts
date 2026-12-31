import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { CLIENT_STATUS, OPPORTUNITY_STATUS, TASK_STATUS } from "@/lib/constants/crm";
import { groupOpenDealsByStage, percentage } from "@/lib/reports";
import { getLeadAvatarUrl } from "@/lib/avatar";
import type { DashboardData } from "@/types/dashboard";
import type { TenantScope } from "@/types/tenant";

const DAY_MS = 24 * 60 * 60 * 1000;
const RECENT_LEADS = 6;
const RECENT_ACTIVITIES = 6;
const UPCOMING_TASKS = 5;

/**
 * Tareas y actividades no tienen organizationId: para el admin se limitan a las que cuelgan de
 * un cliente, lead o usuario de su organización; para un CLIENT, a las de su empresa.
 */
function relatedToTenant(scope: TenantScope): Prisma.TaskWhereInput & Prisma.ActivityWhereInput {
  if (scope.clientId) return { clientId: scope.clientId };
  return {
    OR: [
      { client: { organizationId: scope.organizationId } },
      { lead: { organizationId: scope.organizationId } },
      { user: { memberships: { some: { organizationId: scope.organizationId } } } },
    ],
  };
}

function relatedName(row: { lead: { name: string } | null; client: { name: string } | null }): string | null {
  return row.lead?.name ?? row.client?.name ?? null;
}

export async function getDashboard(scope: TenantScope): Promise<DashboardData> {
  const now = new Date();
  const clientFilter = scope.clientId ? { clientId: scope.clientId } : {};
  const leadWhere = { organizationId: scope.organizationId, isDeleted: false, ...clientFilter };
  const opportunityWhere = { organizationId: scope.organizationId, isDeleted: false, ...clientFilter };
  const pendingTaskWhere = { status: TASK_STATUS.PENDING, ...relatedToTenant(scope) };

  const clientCardsPromise = !scope.clientId
    ? Promise.all([
        prisma.client.findMany({
          where: { organizationId: scope.organizationId, isDeleted: false },
          select: {
            id: true,
            name: true,
            companyName: true,
            industry: true,
            logoUrl: true,
            status: true,
            revenue: true,
            createdAt: true,
            owner: { select: { id: true, name: true, email: true } },
            _count: {
              select: {
                leads: true,
                opportunities: true,
                tasks: true,
                connectedAccounts: true,
              },
            },
            connectedAccounts: {
              select: {
                id: true,
                accountType: true,
                accountName: true,
                status: true,
              },
              orderBy: { accountName: "asc" },
            },
          },
          orderBy: { name: "asc" },
        }),
        prisma.lead.groupBy({
          by: ["clientId"],
          where: {
            organizationId: scope.organizationId,
            isDeleted: false,
            createdAt: { gte: new Date(now.getTime() - 7 * DAY_MS) },
            clientId: { not: null },
          },
          _count: { _all: true },
        }),
      ]).then(([rawClients, leads7dGroup]) => {
        const leads7dMap = new Map<string, number>();
        for (const row of leads7dGroup) {
          if (row.clientId) leads7dMap.set(row.clientId, row._count._all);
        }
        return rawClients.map((c) => ({
          id: c.id,
          name: c.name,
          companyName: c.companyName,
          industry: c.industry || "General",
          logoUrl: c.logoUrl,
          status: c.status || "active",
          createdAt: c.createdAt.toISOString(),
          brandManagerName: c.owner?.name ?? null,
          leadsCount: c._count.leads,
          leadsThisWeekCount: leads7dMap.get(c.id) || 0,
          openOpportunitiesCount: c._count.opportunities,
          wonRevenue: c.revenue || 0,
          pendingTasksCount: c._count.tasks,
          connectedAccounts: c.connectedAccounts,
        }));
      })
    : Promise.resolve(undefined);

  const isBrandView = Boolean(scope.clientId);

  const [
    totalLeads,
    leadsThisWeek,
    activeClients,
    dealsByStatus,
    openDeals,
    stages,
    pendingTasks,
    overdueTasks,
    upcomingTasks,
    recentActivities,
    recentLeads,
    integrations,
    clientCards,
  ] = await Promise.all([
    prisma.lead.count({ where: leadWhere }),
    prisma.lead.count({ where: { ...leadWhere, createdAt: { gte: new Date(now.getTime() - 7 * DAY_MS) } } }),
    isBrandView
      ? Promise.resolve(null)
      : prisma.client.count({ where: { organizationId: scope.organizationId, isDeleted: false, status: CLIENT_STATUS.ACTIVE } }),
    prisma.opportunity.groupBy({
      by: ["status"],
      where: opportunityWhere,
      _count: { _all: true },
      _sum: { value: true },
    }),
    // En la vista general de agencia no se dibuja el desglose por etapa ni las listas detalladas:
    // ahorrar estas 6 consultas reduce a menos de la mitad la presión sobre el pool de conexiones.
    isBrandView
      ? prisma.opportunity.findMany({
          where: { ...opportunityWhere, status: OPPORTUNITY_STATUS.OPEN },
          select: { stageId: true, value: true },
        })
      : Promise.resolve([]),
    isBrandView
      ? prisma.pipelineStage.findMany({
          where: { organizationId: scope.organizationId },
          select: { id: true, name: true, color: true },
          orderBy: { order: "asc" },
        })
      : Promise.resolve([]),
    isBrandView ? prisma.task.count({ where: pendingTaskWhere }) : Promise.resolve(0),
    isBrandView ? prisma.task.count({ where: { ...pendingTaskWhere, dueDate: { lt: now } } }) : Promise.resolve(0),
    isBrandView
      ? prisma.task.findMany({
          where: pendingTaskWhere,
          // Primero lo que vence antes; las tareas sin fecha van al final.
          orderBy: [{ dueDate: { sort: "asc", nulls: "last" } }, { createdAt: "desc" }],
          take: UPCOMING_TASKS,
          select: {
            id: true,
            title: true,
            priority: true,
            dueDate: true,
            lead: { select: { name: true } },
            client: { select: { name: true } },
          },
        })
      : Promise.resolve([]),
    isBrandView
      ? prisma.activity.findMany({
          where: relatedToTenant(scope),
          orderBy: { performedAt: "desc" },
          take: RECENT_ACTIVITIES,
          select: {
            id: true,
            type: true,
            title: true,
            performedAt: true,
            user: { select: { name: true } },
            lead: { select: { name: true } },
            client: { select: { name: true } },
          },
        })
      : Promise.resolve([]),
    isBrandView
      ? prisma.lead.findMany({
          where: leadWhere,
          orderBy: { createdAt: "desc" },
          take: RECENT_LEADS,
          select: { id: true, name: true, companyName: true, email: true, phone: true, avatarUrl: true, source: true, status: true, createdAt: true },
        })
      : Promise.resolve([]),
    isBrandView
      ? prisma.connectedAccount
          .findMany({
            where: { organizationId: scope.organizationId, clientId: scope.clientId },
            select: { id: true, accountName: true, accountType: true, status: true, lastSyncAt: true },
            orderBy: { accountName: "asc" },
          })
          .then((accounts) =>
            accounts.map((a) => ({
              id: a.id,
              provider: a.accountType || "cuenta",
              name: a.accountName,
              status: a.status,
              lastSyncAt: a.lastSyncAt?.toISOString() ?? null,
            }))
          )
      : Promise.resolve([]),
    clientCardsPromise,
  ]);

  const byStatus = (status: string) => dealsByStatus.find((row) => row.status === status);
  const open = byStatus(OPPORTUNITY_STATUS.OPEN);
  const won = byStatus(OPPORTUNITY_STATUS.WON);
  const lost = byStatus(OPPORTUNITY_STATUS.LOST);
  const wonCount = won?._count._all ?? 0;
  const lostCount = lost?._count._all ?? 0;

  return {
    metrics: {
      totalLeads,
      leadsThisWeek,
      activeClients,
      openDealsCount: open?._count._all ?? openDeals.length,
      openPipelineValue: open?._sum.value ?? openDeals.reduce((sum, deal) => sum + deal.value, 0),
      wonDealsCount: wonCount,
      wonRevenue: won?._sum.value ?? 0,
      winRate: percentage(wonCount, wonCount + lostCount),
      pendingTasks,
      overdueTasks,
    },
    pipeline: groupOpenDealsByStage(stages, openDeals),
    recentLeads: recentLeads.map((lead) => ({
      ...lead,
      avatarUrl: getLeadAvatarUrl(lead.name, lead.avatarUrl),
      createdAt: lead.createdAt.toISOString(),
    })),
    recentActivities: recentActivities.map((activity) => ({
      id: activity.id,
      type: activity.type,
      title: activity.title,
      performedAt: activity.performedAt.toISOString(),
      userName: activity.user?.name ?? null,
      relatedName: relatedName(activity),
    })),
    upcomingTasks: upcomingTasks.map((task) => ({
      id: task.id,
      title: task.title,
      priority: task.priority,
      dueDate: task.dueDate?.toISOString() ?? null,
      relatedName: relatedName(task),
    })),
    integrations: integrations.map((integration) => ({
      ...integration,
      lastSyncAt: integration.lastSyncAt ? new Date(integration.lastSyncAt).toISOString() : null,
    })),
    clientCards,
  };
}
