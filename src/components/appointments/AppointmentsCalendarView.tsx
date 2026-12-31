"use client";

import React, { useState, useMemo, useEffect } from "react";
import {
  Calendar,
  Clock,
  Plus,
  Search,
  Building2,
  User,
  Phone,
  MapPin,
  CheckCircle2,
  Link as LinkIcon,
  Check,
  RefreshCw,
  ChevronRight,
} from "lucide-react";
import {
  APPOINTMENT_STATUS_LABELS,
  APPOINTMENT_LOCATION_LABELS,
} from "@/lib/constants/appointments";
import type { AppointmentDto } from "@/types/appointments";
import { useAppointments } from "@/hooks/useAppointments";
import { useClientOptions } from "@/hooks/useClientOptions";
import { useActiveClientId } from "@/hooks/useActiveClientId";
import { useAuth } from "@/context/AuthContext";
import { CreateAppointmentModal } from "./CreateAppointmentModal";
import { AppointmentDetailModal } from "./AppointmentDetailModal";
import { AgendaCalendar } from "./calendar/AgendaCalendar";
import type { AvailabilityBlockDto } from "@/types/availability";

interface AppointmentsCalendarViewProps {
  blocks: AvailabilityBlockDto[];
}

type ViewMode = "calendar" | "list";

/** Fecha local (YYYY-MM-DD) y hora (HH:mm) de un instante, como las espera el formulario de creación. */
function toFormDateTime(date: Date) {
  const pad = (value: number) => String(value).padStart(2, "0");
  return {
    date: `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`,
    time: `${pad(date.getHours())}:${pad(date.getMinutes())}`,
  };
}

export function AppointmentsCalendarView({ blocks }: AppointmentsCalendarViewProps) {
  const activeClientId = useActiveClientId();
  const {
    appointments,
    stats,
    loading,
    refresh,
    create,
    update,
    remove,
    filters,
    setFilters,
  } = useAppointments({ clientId: activeClientId });

  // La marca activa viaja en la URL: si cambia en la barra lateral, la lista se vuelve a pedir solo para esa marca.
  useEffect(() => {
    if ((filters.clientId ?? null) !== activeClientId) {
      setFilters((prev) => ({ ...prev, clientId: activeClientId }));
    }
  }, [activeClientId, filters.clientId, setFilters]);

  const clients = useClientOptions();
  const { user } = useAuth();

  const [selectedAppointment, setSelectedAppointment] = useState<AppointmentDto | null>(null);
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [viewMode, setViewMode] = useState<ViewMode>("calendar");
  const [draftSlot, setDraftSlot] = useState<{ date: string; time: string } | null>(null);
  const [linkCopied, setLinkCopied] = useState(false);

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [clientFilter, setClientFilter] = useState("all");

  const filteredAppointments = useMemo(() => {
    return appointments.filter((apt) => {
      const q = search.toLowerCase().trim();
      const matchSearch =
        !q ||
        apt.title.toLowerCase().includes(q) ||
        apt.customerName?.toLowerCase().includes(q) ||
        apt.customerPhone?.toLowerCase().includes(q) ||
        apt.clientName?.toLowerCase().includes(q);

      const matchStatus = statusFilter === "all" || apt.status === statusFilter;
      const matchClient = clientFilter === "all" || apt.clientId === clientFilter;

      return matchSearch && matchStatus && matchClient;
    });
  }, [appointments, search, statusFilter, clientFilter]);

  // Enlace personal: la agenda que ve el cliente es la de este vendedor (sus citas y sus bloqueos), no la de toda la empresa.
  const handleCopyBookingLink = (clientId: string) => {
    const personal = user?.id ? `?asesor=${user.id}` : "";
    navigator.clipboard.writeText(`${window.location.origin}/citas/${clientId}${personal}`);
    setLinkCopied(true);
    setTimeout(() => setLinkCopied(false), 2500);
  };

  return (
    <div className="space-y-6 animate-fade-in-up">
      {/* Tarjetas de Estadísticas Orvion */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
        <div className="bg-white dark:bg-[#121417] rounded-2xl sm:rounded-3xl border border-[#E2E5EB] dark:border-[#1F242D] p-4 sm:p-5 shadow-orvion">
          <div className="flex items-center justify-between text-xs font-semibold text-[#8C929D] mb-1">
            <span>Total Citas</span>
            <Calendar className="w-4 h-4 text-amber-500" />
          </div>
          <div className="text-xl sm:text-2xl font-black text-[#121417] dark:text-white">
            {stats.total}
          </div>
          <p className="text-[10px] sm:text-xs text-[#8C929D] mt-1">Registradas en el CRM</p>
        </div>

        <div className="bg-white dark:bg-[#121417] rounded-2xl sm:rounded-3xl border border-[#E2E5EB] dark:border-[#1F242D] p-4 sm:p-5 shadow-orvion">
          <div className="flex items-center justify-between text-xs font-semibold text-[#8C929D] mb-1">
            <span>Próximas</span>
            <Clock className="w-4 h-4 text-blue-500" />
          </div>
          <div className="text-xl sm:text-2xl font-black text-blue-600 dark:text-blue-400">
            {stats.upcoming}
          </div>
          <p className="text-[10px] sm:text-xs text-[#8C929D] mt-1">Pendientes de atención</p>
        </div>

        <div className="bg-white dark:bg-[#121417] rounded-2xl sm:rounded-3xl border border-[#E2E5EB] dark:border-[#1F242D] p-4 sm:p-5 shadow-orvion">
          <div className="flex items-center justify-between text-xs font-semibold text-[#8C929D] mb-1">
            <span>Completadas</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="text-xl sm:text-2xl font-black text-emerald-600 dark:text-emerald-400">
            {stats.completed}
          </div>
          <p className="text-[10px] sm:text-xs text-[#8C929D] mt-1">Atendidas con éxito</p>
        </div>

        <div className="bg-white dark:bg-[#121417] rounded-2xl sm:rounded-3xl border border-[#E2E5EB] dark:border-[#1F242D] p-4 sm:p-5 shadow-orvion">
          <div className="flex items-center justify-between text-xs font-semibold text-[#8C929D] mb-1">
            <span>Ausentismo</span>
            <span className="w-2 h-2 rounded-full bg-rose-500" />
          </div>
          <div className="text-xl sm:text-2xl font-black text-rose-600 dark:text-rose-400">
            {stats.noShow}
          </div>
          <p className="text-[10px] sm:text-xs text-[#8C929D] mt-1">Canceladas / No-Show</p>
        </div>
      </div>

      {/* Barra de Filtros y Acciones */}
      <div className="bg-white dark:bg-[#121417] rounded-[24px] border border-[#E2E5EB] dark:border-[#1F242D] p-3.5 sm:p-4 shadow-orvion flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
        <div className="flex flex-1 items-center gap-2 flex-wrap">
          <div className="relative w-full sm:flex-1 sm:min-w-[200px]">
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por cliente, teléfono o título..."
              className="w-full pl-9 pr-3.5 py-2 rounded-xl border border-[#E2E5EB] dark:border-[#242A35] bg-[#F8F9FA] dark:bg-[#181B22] text-[#121417] dark:text-white text-xs focus:outline-hidden"
            />
            <Search className="w-4 h-4 text-[#8C929D] absolute left-3 top-2.5 pointer-events-none" />
          </div>

          {/* Filtro de Estado */}
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="flex-1 sm:flex-initial px-3 py-2 rounded-xl border border-[#E2E5EB] dark:border-[#242A35] bg-[#F8F9FA] dark:bg-[#181B22] text-[#121417] dark:text-white text-xs font-medium focus:outline-hidden"
          >
            <option value="all">Todos los Estados</option>
            {Object.entries(APPOINTMENT_STATUS_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v.label}
              </option>
            ))}
          </select>

          {/* Filtro de Empresa */}
          {clients.length > 1 && (
            <select
              value={clientFilter}
              onChange={(e) => setClientFilter(e.target.value)}
              className="flex-1 sm:flex-initial px-3 py-2 rounded-xl border border-[#E2E5EB] dark:border-[#242A35] bg-[#F8F9FA] dark:bg-[#181B22] text-[#121417] dark:text-white text-xs font-medium focus:outline-hidden"
            >
              <option value="all">Todas las Empresas</option>
              {clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          )}

          <div className="flex gap-1 p-1 rounded-full bg-[#F3F4F7] dark:bg-[#1A1D24] text-xs font-semibold">
            {([["calendar", "Calendario"], ["list", "Lista"]] as const).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                onClick={() => setViewMode(mode)}
                className={`px-3 py-1 rounded-full transition-colors cursor-pointer ${
                  viewMode === mode ? "bg-white dark:bg-[#121417] text-[#121417] dark:text-white shadow-2xs" : "text-[#8C929D]"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={refresh}
            disabled={loading}
            className="p-2 rounded-xl border border-[#E2E5EB] dark:border-[#242A35] text-[#8C929D] hover:text-[#121417] dark:hover:text-white transition-colors cursor-pointer"
            title="Refrescar citas"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
          </button>
        </div>

        {/* Botones de Acción */}
        <div className="grid grid-cols-2 sm:flex sm:items-center gap-2">
          {(activeClientId || clients.length > 0) && (
            <button
              type="button"
              onClick={() => {
                const targetId = activeClientId || clients.find((c) => c.id === clientFilter)?.id || clients[0]?.id;
                if (targetId) handleCopyBookingLink(targetId);
              }}
              className="px-3 py-2 rounded-full border border-[#E2E5EB] dark:border-[#242A35] text-xs font-bold text-[#121417] dark:text-white hover:bg-[#F8F9FA] dark:hover:bg-[#181B22] transition-colors flex items-center justify-center gap-1.5 cursor-pointer shadow-2xs whitespace-nowrap"
            >
              {linkCopied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-500" />
                  <span className="text-emerald-500">¡Copiado!</span>
                </>
              ) : (
                <>
                  <LinkIcon className="w-3.5 h-3.5 text-amber-500" />
                  <span>Copiar enlace</span>
                </>
              )}
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              setDraftSlot(null);
              setIsCreateOpen(true);
            }}
            className="px-4 py-2 rounded-full bg-amber-500 hover:bg-amber-600 text-black text-xs font-bold shadow-md transition-all flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Nueva Cita</span>
          </button>
        </div>
      </div>

      {viewMode === "calendar" && (
        <AgendaCalendar
          appointments={filteredAppointments}
          blocks={blocks}
          onSelectAppointment={setSelectedAppointment}
          onCreateAt={(date) => {
            setDraftSlot(toFormDateTime(date));
            setIsCreateOpen(true);
          }}
        />
      )}

      {/* Lista de Citas */}
      {viewMode === "list" && (
      <div className="bg-white dark:bg-[#121417] rounded-[28px] border border-[#E2E5EB] dark:border-[#1F242D] shadow-orvion overflow-hidden">
        {loading ? (
          <div className="p-12 text-center text-xs font-semibold text-[#8C929D] flex items-center justify-center gap-2">
            <RefreshCw className="w-4 h-4 animate-spin text-amber-500" />
            <span>Cargando agenda de citas...</span>
          </div>
        ) : filteredAppointments.length === 0 ? (
          <div className="p-12 text-center space-y-3">
            <div className="w-12 h-12 rounded-full bg-amber-500/10 border border-amber-500/20 text-amber-500 flex items-center justify-center mx-auto">
              <Calendar className="w-6 h-6" />
            </div>
            <h3 className="text-sm font-bold text-[#121417] dark:text-white">
              No hay citas programadas
            </h3>
            <p className="text-xs text-[#8C929D] max-w-sm mx-auto">
              {search || statusFilter !== "all" || clientFilter !== "all"
                ? "No se encontraron citas con los filtros seleccionados."
                : "Comienza programando tu primera cita o comparte tu enlace público de agendamiento con tus clientes."}
            </p>
            <button
              type="button"
              onClick={() => setIsCreateOpen(true)}
              className="mt-2 inline-flex items-center gap-1.5 px-4 py-2 rounded-full text-xs font-bold bg-amber-500 hover:bg-amber-600 text-black cursor-pointer shadow-xs"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Agendar Primera Cita</span>
            </button>
          </div>
        ) : (
          <div className="divide-y divide-[#E2E5EB] dark:divide-[#1F242D]">
            {filteredAppointments.map((apt) => {
              const scheduledDate = new Date(apt.scheduledAt);
              const formattedDate = scheduledDate.toLocaleDateString("es-US", {
                weekday: "short",
                day: "numeric",
                month: "short",
              });
              const formattedTime = scheduledDate.toLocaleTimeString("es-US", {
                hour: "numeric",
                minute: "2-digit",
              });
              const statusCfg = APPOINTMENT_STATUS_LABELS[apt.status] || APPOINTMENT_STATUS_LABELS.scheduled;

              return (
                <div
                  key={apt.id}
                  onClick={() => setSelectedAppointment(apt)}
                  className="p-4 sm:p-5 hover:bg-[#F8F9FA] dark:hover:bg-[#16181F] transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-4 cursor-pointer group"
                >
                  <div className="flex items-start gap-4">
                    {/* Badge de Horario */}
                    <div className="w-16 h-16 rounded-2xl bg-[#F8F9FA] dark:bg-[#181B22] border border-[#E2E5EB] dark:border-[#242A35] flex flex-col items-center justify-center text-center shrink-0 group-hover:border-amber-500/50 transition-colors">
                      <span className="text-[10px] font-bold text-[#8C929D] uppercase">
                        {formattedDate}
                      </span>
                      <span className="text-xs font-black text-[#121417] dark:text-white">
                        {formattedTime}
                      </span>
                    </div>

                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold border ${statusCfg.bg} ${statusCfg.color}`}
                        >
                          {statusCfg.label}
                        </span>
                        {apt.clientName && (
                          <span className="text-[10px] font-bold text-[#8C929D] flex items-center gap-1">
                            <Building2 className="w-3 h-3 text-amber-500" />
                            <span>{apt.clientName}</span>
                          </span>
                        )}
                        <span className="text-[10px] text-[#8C929D] flex items-center gap-1">
                          <MapPin className="w-3 h-3" />
                          <span>{APPOINTMENT_LOCATION_LABELS[apt.locationType] || "Presencial"}</span>
                        </span>
                      </div>

                      <h4 className="text-sm font-bold text-[#121417] dark:text-white group-hover:text-amber-600 dark:group-hover:text-amber-400 transition-colors">
                        {apt.title}
                      </h4>

                      <div className="flex items-center gap-3 text-xs text-[#8C929D] flex-wrap">
                        <span className="font-medium text-[#121417] dark:text-white flex items-center gap-1">
                          <User className="w-3 h-3" />
                          <span>{apt.customerName || apt.leadName || "Cliente"}</span>
                        </span>
                        {apt.customerPhone && (
                          <span className="tabular-nums flex items-center gap-1">
                            <Phone className="w-3 h-3 text-amber-500" />
                            <span>{apt.customerPhone}</span>
                          </span>
                        )}
                        {apt.userName && (
                          <span className="text-[11px] text-amber-600 dark:text-amber-400 font-semibold">
                            Asesor: {apt.userName}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 self-end sm:self-center">
                    <span className="text-xs font-bold text-[#8C929D] group-hover:text-[#121417] dark:group-hover:text-white flex items-center gap-1">
                      <span>Ver detalles</span>
                      <ChevronRight className="w-4 h-4" />
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
      )}

      {/* Modal de Creación */}
      <CreateAppointmentModal
        isOpen={isCreateOpen}
        onClose={() => setIsCreateOpen(false)}
        onSubmit={create}
        initialDate={draftSlot?.date}
        initialTime={draftSlot?.time}
      />

      {/* Modal de Detalle / Edición */}
      {/* `key` por cita: el modal guarda las notas y el estado en su propio estado, que solo se inicializa al montarse.
          Sin esto se montaba una vez con la cita vacía y las notas guardadas nunca aparecían; al pulsar Guardar se
          enviaban vacías y borraban las que ya existían. */}
      <AppointmentDetailModal
        key={selectedAppointment?.id ?? "none"}
        appointment={selectedAppointment}
        onClose={() => setSelectedAppointment(null)}
        onUpdate={update}
        onDelete={remove}
      />
    </div>
  );
}
