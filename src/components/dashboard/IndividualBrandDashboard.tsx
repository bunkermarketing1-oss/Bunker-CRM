"use client";

import React from "react";
import Link from "next/link";
import {
  Activity,
  CalendarPlus,
  CheckSquare,
  DollarSign,
  Inbox,
  KanbanSquare,
  MessageSquare,
  Phone,
  Plug,
  UserPlus,
  Users,
} from "lucide-react";
import StatCard from "@/components/ui/StatCard";
import Panel, { PanelLink } from "@/components/ui/Panel";
import EmptyState from "@/components/ui/EmptyState";
import RecentLeadsList from "@/components/dashboard/RecentLeadsList";
import PipelineStageList from "@/components/reports/PipelineStageList";
import UpcomingTasks from "@/components/dashboard/UpcomingTasks";
import ActivityFeed from "@/components/dashboard/ActivityFeed";
import IntegrationStatusList from "@/components/dashboard/IntegrationStatusList";
import { ROUTES } from "@/lib/constants/routes";
import { formatCompactMoney, formatNumber, formatPercent } from "@/lib/format";
import type { DashboardData, DashboardMetrics } from "@/types/dashboard";

interface IndividualBrandDashboardProps {
  metrics: DashboardMetrics;
  dashboard: DashboardData;
  activeClientId?: string;
  isClient: boolean;
  now: Date;
}

export default function IndividualBrandDashboard({
  metrics,
  dashboard,
  activeClientId,
  isClient,
  now,
}: IndividualBrandDashboardProps) {
  const leadsLink = activeClientId ? `${ROUTES.LEADS}?clientId=${activeClientId}` : ROUTES.LEADS;
  const pipelineLink = activeClientId ? `${ROUTES.PIPELINE}?clientId=${activeClientId}` : ROUTES.PIPELINE;
  const tasksLink = activeClientId ? `${ROUTES.TASKS}?clientId=${activeClientId}` : ROUTES.TASKS;
  const activitiesLink = activeClientId ? `${ROUTES.ACTIVITIES}?clientId=${activeClientId}` : ROUTES.ACTIVITIES;
  const inboxLink = activeClientId ? `${ROUTES.INBOX}?clientId=${activeClientId}` : ROUTES.INBOX;
  const appointmentsLink = activeClientId ? `${ROUTES.APPOINTMENTS}?clientId=${activeClientId}` : ROUTES.APPOINTMENTS;
  const callsLink = activeClientId ? `${ROUTES.CALLS}?clientId=${activeClientId}` : ROUTES.CALLS;
  const smsLink = activeClientId ? `${ROUTES.SMS}?clientId=${activeClientId}` : ROUTES.SMS;

  const quickLinks = [
    { href: inboxLink, label: "Bandeja de chats", icon: Inbox, accent: "bg-[#073B2E] text-white border-[#073B2E] hover:bg-[#094D3C]" },
    { href: appointmentsLink, label: "Agenda y citas", icon: CalendarPlus, accent: "bg-white dark:bg-[#121417] text-[#121417] dark:text-white border-[#E2E5EB] dark:border-[#1F242D] hover:border-[#073B2E]/50" },
    { href: callsLink, label: "Llamar", icon: Phone, accent: "bg-white dark:bg-[#121417] text-[#121417] dark:text-white border-[#E2E5EB] dark:border-[#1F242D] hover:border-[#073B2E]/50" },
    { href: smsLink, label: "Enviar SMS", icon: MessageSquare, accent: "bg-white dark:bg-[#121417] text-[#121417] dark:text-white border-[#E2E5EB] dark:border-[#1F242D] hover:border-[#073B2E]/50" },
    { href: leadsLink, label: "Prospectos", icon: UserPlus, accent: "bg-white dark:bg-[#121417] text-[#121417] dark:text-white border-[#E2E5EB] dark:border-[#1F242D] hover:border-[#073B2E]/50" },
  ];

  return (
    <div className="space-y-5 sm:space-y-6">
      {/* Accesos rápidos de interacción con clientes */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none">
        {quickLinks.map((item) => {
          const Icon = item.icon;
          return (
            <Link
              key={item.label}
              href={item.href}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-full border text-xs font-bold whitespace-nowrap shrink-0 shadow-2xs transition-all active:scale-95 ${item.accent}`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </div>

      {/* 4 Tarjetas de Rendimiento Cápsula Orvion */}
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4">
        <StatCard
          emphasis
          icon={DollarSign}
          label="Ingresos ganados"
          subPeriod="Cierre comercial"
          value={formatCompactMoney(metrics.wonRevenue)}
          hint={`${formatNumber(metrics.wonDealsCount)} negocios · ${formatPercent(metrics.winRate)} tasa de cierre`}
          badgeText={formatPercent(metrics.winRate)}
          badgeVariant="gold"
        />
        <StatCard
          icon={KanbanSquare}
          label="Ventas en curso"
          subPeriod="Pipeline abierto"
          value={formatCompactMoney(metrics.openPipelineValue)}
          hint={`${formatNumber(metrics.openDealsCount)} negocios en curso`}
          badgeText="En curso"
          badgeVariant="dark"
        />
        <StatCard
          icon={Users}
          label="Prospectos"
          subPeriod="Captación 7 días"
          value={formatNumber(metrics.totalLeads)}
          hint={
            metrics.leadsThisWeek > 0
              ? `+${formatNumber(metrics.leadsThisWeek)} en los últimos 7 días`
              : "Ninguno nuevo esta semana"
          }
          badgeText={metrics.leadsThisWeek > 0 ? `+${metrics.leadsThisWeek}` : "Activo"}
          badgeVariant="gold"
        />
        <StatCard
          icon={CheckSquare}
          label="Tareas operativas"
          subPeriod="Gestión de equipo"
          value={formatNumber(metrics.pendingTasks)}
          hint={
            metrics.overdueTasks > 0
              ? `${formatNumber(metrics.overdueTasks)} vencidas, revísalas primero`
              : "Todo al día"
          }
          badgeText={metrics.overdueTasks > 0 ? `${metrics.overdueTasks} alertas` : "Al día"}
          badgeVariant={metrics.overdueTasks > 0 ? "dark" : "gold"}
        />
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6 items-start">
        <div className="xl:col-span-2 space-y-6">
          <Panel
            icon={Users}
            title="Prospectos recientes"
            action={<PanelLink href={leadsLink}>Ver todos</PanelLink>}
          >
            {dashboard.recentLeads.length ? (
              <RecentLeadsList leads={dashboard.recentLeads} />
            ) : (
              <EmptyState
                icon={Users}
                title="Aún no hay leads"
                description="Registra el primero o conecta una fuente de pauta para empezar a captar."
              />
            )}
          </Panel>

          <Panel
            icon={KanbanSquare}
            title="Pipeline por etapa"
            action={<PanelLink href={pipelineLink}>Abrir pipeline</PanelLink>}
          >
            {dashboard.pipeline.some((stage) => stage.deals > 0) ? (
              <PipelineStageList stages={dashboard.pipeline.filter((stage) => stage.deals > 0)} />
            ) : (
              <EmptyState icon={KanbanSquare} title="Sin negocios abiertos" />
            )}
          </Panel>
        </div>

        <div className="space-y-6">
          <Panel
            icon={CheckSquare}
            title="Próximas tareas"
            action={<PanelLink href={tasksLink}>Ver todas</PanelLink>}
          >
            {dashboard.upcomingTasks.length ? (
              <UpcomingTasks tasks={dashboard.upcomingTasks} now={now} />
            ) : (
              <EmptyState icon={CheckSquare} title="Todo al día" description="No hay tareas pendientes." />
            )}
          </Panel>

          <Panel
            icon={Activity}
            title="Actividad reciente"
            action={<PanelLink href={activitiesLink}>Historial</PanelLink>}
          >
            {dashboard.recentActivities.length ? (
              <ActivityFeed activities={dashboard.recentActivities} />
            ) : (
              <EmptyState icon={Activity} title="Sin actividad registrada" />
            )}
          </Panel>

          {dashboard.integrations.length > 0 && (
            <Panel
              icon={Plug}
              title="Conexiones activas"
              action={!isClient ? <PanelLink href={activeClientId ? `${ROUTES.INTEGRATIONS}?clientId=${activeClientId}` : ROUTES.INTEGRATIONS}>Administrar</PanelLink> : undefined}
            >
              <IntegrationStatusList integrations={dashboard.integrations} />
            </Panel>
          )}
        </div>
      </div>
    </div>
  );
}
