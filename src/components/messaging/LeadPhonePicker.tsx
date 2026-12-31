"use client";

import React, { useMemo, useState } from "react";
import {
  Search,
  MessageSquare,
  Smartphone,
  Megaphone,
  User,
  X,
} from "lucide-react";
import type { CallableLead } from "@/hooks/useCallableLeads";

export interface LeadPhonePickerProps {
  leads: CallableLead[];
  selectedLeadId: string;
  onSelect: (lead: CallableLead | null) => void;
  /** Muestra la marca asociada al prospecto cuando el admin opera en vista global de agencia. */
  showClientName?: boolean;
}

type LeadCategory = "all" | "whatsapp" | "sms" | "meta_ads" | "manual";

const MAX_VISIBLE_RESULTS = 50;

function getSourceCategory(source: string): Exclude<LeadCategory, "all"> {
  const s = source.toLowerCase();
  if (s.includes("whatsapp")) return "whatsapp";
  if (s.includes("sms") || s.includes("text") || s.includes("mobile")) return "sms";
  if (s.includes("meta") || s.includes("facebook") || s.includes("ads")) return "meta_ads";
  return "manual";
}

function getSourceBadge(source: string) {
  const category = getSourceCategory(source);
  if (category === "whatsapp") {
    return { label: "WhatsApp", icon: MessageSquare, color: "bg-emerald-50 text-emerald-700 border-emerald-200" };
  }
  if (category === "sms") {
    return { label: "SMS", icon: Smartphone, color: "bg-purple-50 text-purple-700 border-purple-200" };
  }
  if (category === "meta_ads") {
    return { label: "Meta Ads", icon: Megaphone, color: "bg-blue-50 text-blue-700 border-blue-200" };
  }
  return { label: "CRM", icon: User, color: "bg-amber-50 text-amber-700 border-amber-200" };
}

/**
 * Selector buscable de prospectos con teléfono, replicando la experiencia de Central Telefónica
 * (filtros por canal de origen + búsqueda en vivo por nombre, empresa o teléfono).
 */
export function LeadPhonePicker({
  leads,
  selectedLeadId,
  onSelect,
  showClientName = false,
}: LeadPhonePickerProps) {
  const [category, setCategory] = useState<LeadCategory>("all");
  const [search, setSearch] = useState("");

  const selectedLead = useMemo(
    () => leads.find((l) => l.id === selectedLeadId) ?? null,
    [leads, selectedLeadId]
  );

  const counts = useMemo(() => {
    let whatsapp = 0;
    let sms = 0;
    let metaAds = 0;
    let manual = 0;

    for (const l of leads) {
      const cat = getSourceCategory(l.source);
      if (cat === "whatsapp") whatsapp++;
      else if (cat === "sms") sms++;
      else if (cat === "meta_ads") metaAds++;
      else manual++;
    }

    return { all: leads.length, whatsapp, sms, metaAds, manual };
  }, [leads]);

  const filteredLeads = useMemo(() => {
    const q = search.toLowerCase().trim();
    const qDigits = q.replace(/\D/g, "");

    return leads.filter((l) => {
      if (category !== "all" && getSourceCategory(l.source) !== category) return false;
      if (!q) return true;

      const matchName = l.name.toLowerCase().includes(q);
      const matchCompany = l.companyName?.toLowerCase().includes(q) ?? false;
      const matchClient = showClientName && (l.clientName?.toLowerCase().includes(q) ?? false);
      const matchPhone =
        l.phone.toLowerCase().includes(q) ||
        (qDigits.length > 0 && l.phone.replace(/\D/g, "").includes(qDigits));

      return matchName || matchCompany || matchClient || matchPhone;
    });
  }, [leads, category, search, showClientName]);

  if (selectedLead) {
    const badge = getSourceBadge(selectedLead.source);
    const BadgeIcon = badge.icon;
    return (
      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <label className="block text-xs font-medium text-[#4D4C48]">Prospecto Asociado</label>
          <span className="text-[11px] text-[#667085] tabular-nums">{leads.length} con teléfono</span>
        </div>

        <div className="p-3 rounded-2xl bg-emerald-50/70 border border-emerald-200 flex items-start justify-between gap-2 animate-in fade-in duration-150">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-emerald-600 text-white flex items-center justify-center font-bold text-xs shrink-0 shadow-xs">
              {selectedLead.name.slice(0, 2).toUpperCase()}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <p className="text-xs font-bold text-[#101828] truncate">{selectedLead.name}</p>
                <span
                  className={`inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded-md border ${badge.color}`}
                >
                  <BadgeIcon className="w-2.5 h-2.5" />
                  {badge.label}
                </span>
              </div>
              <p className="text-xs tabular-nums font-semibold text-emerald-800">{selectedLead.phone}</p>
              {(selectedLead.companyName || (showClientName && selectedLead.clientName)) && (
                <p className="text-[11px] text-[#475467] truncate">
                  {[selectedLead.companyName, showClientName ? selectedLead.clientName : null]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={() => onSelect(null)}
            className="text-[11px] font-semibold text-emerald-800 hover:text-emerald-950 underline cursor-pointer shrink-0"
          >
            Cambiar
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between text-xs">
        <label className="font-medium text-[#4D4C48]">Prospecto Asociado</label>
        <span className="text-[11px] text-[#667085] tabular-nums">
          {filteredLeads.length} con teléfono
        </span>
      </div>

      {/* Filtros por canal de origen */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 scrollbar-none">
        <button
          type="button"
          onClick={() => setCategory("all")}
          className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-all flex items-center gap-1 cursor-pointer shrink-0 ${
            category === "all"
              ? "bg-[#101828] text-white shadow-xs"
              : "bg-[#F8F9FA] text-[#667085] hover:bg-[#EAECF0] hover:text-[#101828]"
          }`}
        >
          <span>Todos</span>
          <span className="text-[10px] tabular-nums opacity-80">({counts.all})</span>
        </button>

        <button
          type="button"
          onClick={() => setCategory("whatsapp")}
          className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-all flex items-center gap-1 cursor-pointer shrink-0 ${
            category === "whatsapp"
              ? "bg-emerald-700 text-white shadow-xs"
              : "bg-emerald-50 text-emerald-700 hover:bg-emerald-100 border border-emerald-200"
          }`}
        >
          <MessageSquare className="w-3 h-3" />
          <span>WhatsApp</span>
          <span className="text-[10px] tabular-nums opacity-80">({counts.whatsapp})</span>
        </button>

        <button
          type="button"
          onClick={() => setCategory("sms")}
          className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-all flex items-center gap-1 cursor-pointer shrink-0 ${
            category === "sms"
              ? "bg-purple-700 text-white shadow-xs"
              : "bg-purple-50 text-purple-700 hover:bg-purple-100 border border-purple-200"
          }`}
        >
          <Smartphone className="w-3 h-3" />
          <span>SMS</span>
          <span className="text-[10px] tabular-nums opacity-80">({counts.sms})</span>
        </button>

        <button
          type="button"
          onClick={() => setCategory("meta_ads")}
          className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-all flex items-center gap-1 cursor-pointer shrink-0 ${
            category === "meta_ads"
              ? "bg-blue-700 text-white shadow-xs"
              : "bg-blue-50 text-blue-700 hover:bg-blue-100 border border-blue-200"
          }`}
        >
          <Megaphone className="w-3 h-3" />
          <span>Pautas</span>
          <span className="text-[10px] tabular-nums opacity-80">({counts.metaAds})</span>
        </button>

        <button
          type="button"
          onClick={() => setCategory("manual")}
          className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-all flex items-center gap-1 cursor-pointer shrink-0 ${
            category === "manual"
              ? "bg-amber-700 text-white shadow-xs"
              : "bg-amber-50 text-amber-800 hover:bg-amber-100 border border-amber-200"
          }`}
        >
          <User className="w-3 h-3" />
          <span>CRM</span>
          <span className="text-[10px] tabular-nums opacity-80">({counts.manual})</span>
        </button>
      </div>

      {/* Buscador en vivo */}
      <div className="relative">
        <Search className="w-4 h-4 text-[#98A2B3] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Buscar por nombre, empresa o teléfono..."
          className="w-full bg-[#F9FAFB] border border-[#EAECF0] rounded-xl pl-9 pr-8 py-2 text-xs text-[#101828] placeholder-[#98A2B3] focus:outline-none focus:border-amber-500 focus:bg-white transition-colors"
        />
        {search && (
          <button
            type="button"
            onClick={() => setSearch("")}
            aria-label="Limpiar búsqueda de prospecto"
            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#98A2B3] hover:text-[#101828] p-0.5 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Lista interactiva */}
      <div className="max-h-52 overflow-y-auto space-y-1.5 border border-[#EAECF0] rounded-2xl p-1 bg-[#FAFAFA]">
        {filteredLeads.length === 0 ? (
          <div className="py-5 px-4 text-center space-y-1">
            <p className="text-xs font-semibold text-[#344054]">No hay prospectos con teléfono</p>
            <p className="text-[11px] text-[#667085]">
              {search
                ? "Ningún prospecto coincide con tu búsqueda. Puedes escribir el número abajo manualmente."
                : "Esta lista no tiene contactos con número telefónico registrado."}
            </p>
            {category !== "all" && (
              <button
                type="button"
                onClick={() => {
                  setCategory("all");
                  setSearch("");
                }}
                className="mt-1.5 text-xs font-semibold text-amber-600 hover:underline cursor-pointer"
              >
                Ver todos los prospectos con teléfono ({counts.all})
              </button>
            )}
          </div>
        ) : (
          <>
            {filteredLeads.slice(0, MAX_VISIBLE_RESULTS).map((l) => {
              const badge = getSourceBadge(l.source);
              const BadgeIcon = badge.icon;
              return (
                <button
                  key={l.id}
                  type="button"
                  onClick={() => onSelect(l)}
                  className="w-full text-left p-2.5 rounded-xl bg-white hover:bg-emerald-50/50 hover:border-emerald-300 border border-transparent transition-all flex items-center justify-between gap-2 shadow-2xs group cursor-pointer"
                >
                  <div className="min-w-0 flex items-center gap-2.5">
                    <div className="w-7 h-7 rounded-lg bg-[#F2F4F7] group-hover:bg-emerald-100 text-[#344054] group-hover:text-emerald-800 flex items-center justify-center font-bold text-[11px] shrink-0 transition-colors">
                      {l.name.slice(0, 1).toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-[#101828] group-hover:text-emerald-950 truncate">
                        {l.name}
                      </p>
                      <p className="text-[11px] tabular-nums text-[#667085] group-hover:text-emerald-800 truncate">
                        {l.phone}
                        {showClientName && l.clientName ? ` · ${l.clientName}` : ""}
                      </p>
                    </div>
                  </div>

                  <span
                    className={`inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-md border shrink-0 ${badge.color}`}
                  >
                    <BadgeIcon className="w-2.5 h-2.5" />
                    <span className="hidden sm:inline">{badge.label}</span>
                  </span>
                </button>
              );
            })}
            {filteredLeads.length > MAX_VISIBLE_RESULTS && (
              <p className="text-center text-[10px] text-[#667085] py-1.5">
                Mostrando {MAX_VISIBLE_RESULTS} de {filteredLeads.length}. Escribe arriba para filtrar.
              </p>
            )}
          </>
        )}
      </div>
    </div>
  );
}
