"use client";

import React, { useMemo, useState } from "react";
import { Check, Loader2, Phone, Search, Shield, User, UserPlus, Users, X } from "lucide-react";
import {
  useCallInviteOptions,
  type InvitedParticipant,
} from "@/hooks/useCallInviteOptions";

export type InviteSheetTab = "team" | "contact";

interface CallInviteSheetProps {
  isOpen: boolean;
  initialTab: InviteSheetTab;
  callId: string | null;
  canInvite: boolean;
  invitedParticipants: InvitedParticipant[];
  onClose: () => void;
  onInvited: (participant: InvitedParticipant) => void;
}

/**
 * Hoja modal oscura integrada sobre la pantalla nativa de llamada para invitar
 * a otro administrador/asesor del equipo o agregar un contacto/teléfono en 3 vías.
 */
export function CallInviteSheet({
  isOpen,
  initialTab,
  callId,
  canInvite,
  invitedParticipants,
  onClose,
  onInvited,
}: CallInviteSheetProps) {
  const [tab, setTab] = useState<InviteSheetTab>(initialTab);
  const [search, setSearch] = useState("");
  const [directPhone, setDirectPhone] = useState("+57");
  const [directName, setDirectName] = useState("");
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const { teamMembers, leads, loading, invitingKey, error, clearError, invite } = useCallInviteOptions(isOpen);

  // Sincroniza pestaña cada vez que el usuario toca "Invitar admin" o "Agregar contacto".
  React.useEffect(() => {
    if (isOpen) {
      setTab(initialTab);
      setSearch("");
      setSuccessMsg(null);
      clearError();
    }
  }, [isOpen, initialTab, clearError]);

  const filteredTeam = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return teamMembers;
    return teamMembers.filter(
      (m) =>
        m.name.toLowerCase().includes(q) ||
        m.email.toLowerCase().includes(q) ||
        (m.clientName?.toLowerCase().includes(q) ?? false)
    );
  }, [teamMembers, search]);

  const filteredLeads = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return leads.slice(0, 40);
    return leads
      .filter(
        (l) =>
          l.name.toLowerCase().includes(q) ||
          l.phone.includes(q) ||
          l.phone.replace(/\D/g, "").includes(q) ||
          (l.companyName?.toLowerCase().includes(q) ?? false)
      )
      .slice(0, 40);
  }, [leads, search]);

  if (!isOpen) return null;

  const invitedDetails = new Set(invitedParticipants.map((p) => p.detail ?? p.label));

  const runInvite = async (payload: { userId?: string; leadId?: string; phone?: string; name?: string }, key: string) => {
    if (!callId) return;
    setSuccessMsg(null);
    const res = await invite(callId, payload, key);
    if (res.ok && res.participant) {
      onInvited(res.participant);
      setSuccessMsg(`Llamando a ${res.participant.label} para unirlo a esta conversación…`);
      if (payload.phone) {
        setDirectPhone("+57");
        setDirectName("");
      }
    }
  };

  return (
    <div
      className="fixed inset-0 z-[130] flex items-end sm:items-center justify-center bg-black/65 backdrop-blur-sm animate-in fade-in duration-150"
      role="dialog"
      aria-modal="true"
      aria-label="Invitar a la llamada"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full sm:max-w-md max-h-[82dvh] flex flex-col rounded-t-[28px] sm:rounded-[28px] bg-[#0A1915] border border-white/15 text-white shadow-2xl overflow-hidden animate-in slide-in-from-bottom-6 duration-200">
        {/* Handle móvil + Header */}
        <div className="px-5 pt-3 pb-3.5 border-b border-white/10 space-y-3">
          <div className="w-10 h-1 rounded-full bg-white/20 mx-auto sm:hidden" />
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-2xl bg-emerald-500/20 border border-emerald-400/30 flex items-center justify-center text-emerald-300">
                <UserPlus className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-white">Agregar a la llamada</h3>
                <p className="text-[11px] text-emerald-200/65">Conferencia en vivo (3 vías)</p>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar panel de invitación"
              className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white/80 cursor-pointer transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* Selector de pestaña: Equipo / Admins vs Contactos / Número */}
          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-white/[0.06] border border-white/10">
            <button
              type="button"
              onClick={() => {
                setTab("team");
                setSearch("");
                clearError();
              }}
              className={`py-2 px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                tab === "team" ? "bg-emerald-500 text-[#04130F] shadow-sm" : "text-white/75 hover:text-white"
              }`}
            >
              <Shield className="w-3.5 h-3.5" />
              <span>Equipo / Admins</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setTab("contact");
                setSearch("");
                clearError();
              }}
              className={`py-2 px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                tab === "contact" ? "bg-emerald-500 text-[#04130F] shadow-sm" : "text-white/75 hover:text-white"
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>Contactos / Tel</span>
            </button>
          </div>
        </div>

        {/* Avisos de estado */}
        <div className="px-5 pt-3 space-y-2">
          {!canInvite && (
            <p className="text-xs text-amber-200 bg-amber-500/15 border border-amber-400/25 rounded-xl px-3 py-2">
              Solo las llamadas salientes en conferencia permiten agregar un tercer participante en vivo.
            </p>
          )}
          {successMsg && (
            <p className="text-xs text-emerald-200 bg-emerald-500/15 border border-emerald-400/30 rounded-xl px-3 py-2 flex items-center gap-2">
              <Check className="w-4 h-4 text-emerald-400 shrink-0" />
              <span>{successMsg}</span>
            </p>
          )}
          {error && (
            <p role="alert" className="text-xs text-red-200 bg-red-500/15 border border-red-400/30 rounded-xl px-3 py-2">
              {error}
            </p>
          )}

          {/* Buscador */}
          <div className="relative">
            <Search className="w-4 h-4 text-white/40 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={tab === "team" ? "Buscar administrador o asesor..." : "Buscar contacto o teléfono..."}
              className="w-full bg-white/[0.07] border border-white/12 rounded-xl pl-9 pr-3 py-2 text-xs text-white placeholder-white/40 focus:outline-none focus:border-emerald-400"
            />
          </div>
        </div>

        {/* Contenido desplazable */}
        <div className="flex-1 overflow-y-auto px-5 py-3 space-y-2.5">
          {tab === "contact" && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!directPhone.trim() || !canInvite || !callId) return;
                runInvite({ phone: directPhone.trim(), name: directName.trim() || undefined }, `direct:${directPhone}`);
              }}
              className="p-3 rounded-2xl bg-white/[0.05] border border-white/10 space-y-2"
            >
              <p className="text-[11px] font-semibold text-emerald-200/80">Agregar número directo a la llamada</p>
              <div className="flex gap-2">
                <input
                  type="tel"
                  value={directPhone}
                  onChange={(e) => setDirectPhone(e.target.value)}
                  placeholder="+57 300 123 4567"
                  className="flex-1 min-w-0 bg-white/[0.08] border border-white/15 rounded-xl px-3 py-2 text-xs text-white tabular-nums placeholder-white/35 focus:outline-none focus:border-emerald-400"
                />
                <button
                  type="submit"
                  disabled={!canInvite || !callId || directPhone.trim().length < 6 || Boolean(invitingKey)}
                  className="px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 text-[#04130F] font-bold text-xs flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors"
                >
                  {invitingKey === `direct:${directPhone}` ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Phone className="w-3.5 h-3.5" />
                  )}
                  <span>Unir</span>
                </button>
              </div>
              <input
                type="text"
                value={directName}
                onChange={(e) => setDirectName(e.target.value)}
                placeholder="Nombre (opcional)"
                className="w-full bg-white/[0.05] border border-white/10 rounded-xl px-3 py-1.5 text-[11px] text-white placeholder-white/35 focus:outline-none focus:border-emerald-400"
              />
            </form>
          )}

          {loading ? (
            <div className="py-10 text-center text-xs text-white/55 space-y-2">
              <Loader2 className="w-5 h-5 animate-spin mx-auto text-emerald-400" />
              <p>Cargando lista…</p>
            </div>
          ) : tab === "team" ? (
            filteredTeam.length === 0 ? (
              <p className="py-8 text-center text-xs text-white/55">
                No hay otros administradores o asesores activos disponibles.
              </p>
            ) : (
              filteredTeam.map((member) => {
                const alreadyInvited = invitedDetails.has(member.email) || invitedDetails.has(member.name);
                const key = `user:${member.id}`;
                return (
                  <div
                    key={member.id}
                    className="p-3 rounded-2xl bg-white/[0.05] hover:bg-white/[0.09] border border-white/10 flex items-center justify-between gap-3 transition-colors"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-9 h-9 rounded-full bg-gradient-to-br from-emerald-500/30 to-amber-400/25 border border-white/15 flex items-center justify-center text-xs font-bold text-white shrink-0">
                        {member.name.slice(0, 2).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-white truncate">{member.name}</p>
                        <p className="text-[11px] text-white/55 truncate">
                          {member.role === "ADMIN" ? "Administrador" : "Asesor"}
                          {member.clientName ? ` · ${member.clientName}` : ""}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={!canInvite || !callId || Boolean(invitingKey)}
                      onClick={() => runInvite({ userId: member.id }, key)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-bold shrink-0 flex items-center gap-1 transition-all cursor-pointer disabled:opacity-40 ${
                        alreadyInvited
                          ? "bg-emerald-500/20 text-emerald-300 border border-emerald-400/30"
                          : "bg-white text-[#04130F] hover:bg-emerald-300"
                      }`}
                    >
                      {invitingKey === key ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : alreadyInvited ? (
                        <Check className="w-3.5 h-3.5" />
                      ) : (
                        <UserPlus className="w-3.5 h-3.5" />
                      )}
                      <span>{alreadyInvited ? "Llamado" : "Invitar"}</span>
                    </button>
                  </div>
                );
              })
            )
          ) : filteredLeads.length === 0 ? (
            <p className="py-8 text-center text-xs text-white/55">
              No se encontraron contactos con teléfono registrado.
            </p>
          ) : (
            filteredLeads.map((lead) => {
              const alreadyInvited = invitedDetails.has(lead.phone) || invitedDetails.has(lead.name);
              const key = `lead:${lead.id}`;
              return (
                <div
                  key={lead.id}
                  className="p-3 rounded-2xl bg-white/[0.05] hover:bg-white/[0.09] border border-white/10 flex items-center justify-between gap-3 transition-colors"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-9 h-9 rounded-full bg-white/10 border border-white/15 flex items-center justify-center text-emerald-300 shrink-0">
                      <User className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-white truncate">{lead.name}</p>
                      <p className="text-[11px] tabular-nums text-emerald-200/70 truncate">
                        {lead.phone}
                        {lead.companyName ? ` · ${lead.companyName}` : ""}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={!canInvite || !callId || Boolean(invitingKey)}
                    onClick={() => runInvite({ leadId: lead.id }, key)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold shrink-0 flex items-center gap-1 transition-all cursor-pointer disabled:opacity-40 ${
                      alreadyInvited
                        ? "bg-emerald-500/20 text-emerald-300 border border-emerald-400/30"
                        : "bg-emerald-500 text-[#04130F] hover:bg-emerald-400"
                    }`}
                  >
                    {invitingKey === key ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : alreadyInvited ? (
                      <Check className="w-3.5 h-3.5" />
                    ) : (
                      <Phone className="w-3.5 h-3.5" />
                    )}
                    <span>{alreadyInvited ? "Unido" : "Agregar"}</span>
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
