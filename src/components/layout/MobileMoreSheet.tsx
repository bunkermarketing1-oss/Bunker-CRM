/* eslint-disable @next/next/no-img-element */
"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Check, ChevronDown, Smartphone, Sparkles, X } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { useClientOptions } from "@/hooks/useClientOptions";
import { ROUTES } from "@/lib/constants/routes";
import { initialsOf } from "@/lib/greeting";
import { isNavItemActive, navigationFor } from "./navigation";

interface MobileMoreSheetProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenAiModal?: () => void;
  onOpenInstallGuide?: () => void;
}

// Rutas ya presentes en la barra inferior fija: no se repiten dentro de la caja "Más".
const BOTTOM_BAR_ROUTES = new Set<string>([
  ROUTES.DASHBOARD,
  ROUTES.APPOINTMENTS,
  ROUTES.LEADS,
  ROUTES.INBOX,
]);

const SHORT_LABELS_ES: Record<string, string> = {
  [ROUTES.CALLS]: "Llamadas",
  [ROUTES.SMS]: "SMS",
  [ROUTES.TEAM_LIVE]: "Supervisión",
  [ROUTES.TEAM_USERS]: "Equipo",
  [ROUTES.SETTINGS]: "Ajustes",
  [ROUTES.INTEGRATIONS]: "Conexiones",
  [ROUTES.CAMPAIGNS]: "Campañas",
  [ROUTES.CLIENTS]: "Empresas",
  [ROUTES.PIPELINE]: "Pipeline",
  [ROUTES.ACTIVITIES]: "Actividades",
  [ROUTES.TASKS]: "Tareas",
};

const FILTRABLE_ROUTES = new Set<string>([
  ROUTES.DASHBOARD,
  ROUTES.INBOX,
  ROUTES.APPOINTMENTS,
  ROUTES.LEADS,
  ROUTES.CAMPAIGNS,
  ROUTES.PIPELINE,
  ROUTES.ACTIVITIES,
  ROUTES.TASKS,
  ROUTES.REPORTS,
  ROUTES.INTEGRATIONS,
  ROUTES.CALLS,
  ROUTES.SMS,
  ROUTES.TEAM_LIVE,
  ROUTES.TEAM_USERS,
  ROUTES.SETTINGS,
]);

/**
 * Caja flotante móvil con botones en cuadrícula al pulsar "Más" (estilo app móvil),
 * respetando los permisos de cada rol y la marca activa (`?clientId=`).
 */
export default function MobileMoreSheet({
  isOpen,
  onClose,
  onOpenAiModal,
  onOpenInstallGuide,
}: MobileMoreSheetProps) {
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const { user } = useAuth();
  const { language } = useLanguage();
  const isClient = Boolean(user?.isClientUser);
  const clients = useClientOptions({ includeAll: !isClient });
  const [brandPickerOpen, setBrandPickerOpen] = useState(false);

  const selectedClientId = isClient
    ? user?.clientId || "all"
    : searchParams.get("clientId") || "all";

  // Cerrar automáticamente al navegar a otra pantalla
  useEffect(() => {
    onClose();
    setBrandPickerOpen(false);
  }, [pathname, onClose]);

  const selectedClient = useMemo(() => {
    if (isClient || selectedClientId === "all") return null;
    return clients.find((c) => c.id === selectedClientId) || null;
  }, [clients, isClient, selectedClientId]);

  const tiles = useMemo(() => {
    const sections = navigationFor(user);
    const items = sections.flatMap((sec) => sec.items);

    return items
      .filter((item) => {
        const baseHref = item.href.split("?")[0];
        if (BOTTOM_BAR_ROUTES.has(baseHref)) return false;
        // Dentro de una marca, ficha y conexiones viven en Configuración (igual que en Sidebar).
        if (!isClient && selectedClientId !== "all") {
          if (baseHref === ROUTES.CLIENTS || baseHref === ROUTES.INTEGRATIONS) return false;
        }
        return true;
      })
      .map((item) => {
        const baseHref = item.href.split("?")[0];
        const href =
          !isClient && selectedClientId !== "all" && FILTRABLE_ROUTES.has(baseHref)
            ? `${baseHref}?clientId=${encodeURIComponent(selectedClientId)}`
            : item.href;
        const shortLabel =
          language === "es"
            ? SHORT_LABELS_ES[baseHref] || item.label.es
            : item.label.en;
        return { ...item, baseHref, href, shortLabel };
      });
  }, [user, isClient, selectedClientId, language]);

  if (!isOpen) return null;

  const handleSelectClient = (id: string) => {
    setBrandPickerOpen(false);
    if (typeof window !== "undefined") {
      localStorage.setItem("bunker_selected_client_id", id);
    }

    if (pathname.startsWith(ROUTES.CLIENTS)) {
      router.push(id !== "all" ? `${ROUTES.CLIENTS}/${id}` : ROUTES.CLIENTS);
      onClose();
      return;
    }

    const baseRoute =
      Array.from(FILTRABLE_ROUTES).find((route) => pathname === route || pathname.startsWith(`${route}/`)) ||
      pathname;
    const nextParams = new URLSearchParams(searchParams.toString());
    if (id !== "all") nextParams.set("clientId", id);
    else nextParams.delete("clientId");
    const qs = nextParams.toString();
    router.push(qs ? `${baseRoute}?${qs}` : baseRoute);
    onClose();
  };

  return (
    <div className="lg:hidden">
      {/* Fondo atenuado: tocar fuera cierra la caja */}
      <button
        type="button"
        aria-label="Cerrar menú"
        onClick={onClose}
        className="fixed inset-0 z-30 bg-black/35 backdrop-blur-[2px]"
      />

      {/* Caja flotante con botones sobre la barra inferior */}
      <div
        role="dialog"
        aria-label={language === "es" ? "Más opciones" : "More options"}
        className="fixed inset-x-3 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-40 max-w-md mx-auto bg-white dark:bg-[#121417] rounded-[26px] border border-[#E2E5EB] dark:border-[#1F242D] shadow-2xl p-4 space-y-3.5 max-h-[75dvh] overflow-y-auto animate-in fade-in slide-in-from-bottom-3 duration-150"
      >
        {/* Cabecera: selector de marca (admin) o marca actual (cliente) + cerrar */}
        <div className="flex items-center justify-between gap-2">
          {isClient ? (
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-amber-400 to-amber-500 text-[#121417] font-black text-xs flex items-center justify-center shrink-0 overflow-hidden">
                {user?.clientLogoUrl ? (
                  <img src={user.clientLogoUrl} alt={user.clientName || ""} className="w-full h-full object-cover" />
                ) : (
                  initialsOf(user?.clientName, "CL")
                )}
              </div>
              <div className="min-w-0">
                <p className="text-[10px] text-[#8C929D] font-medium leading-none">Portal Cliente</p>
                <p className="text-xs font-extrabold text-[#121417] dark:text-white truncate mt-0.5">
                  {user?.clientName || "Mi Empresa"}
                </p>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setBrandPickerOpen((open) => !open)}
              className="flex-1 min-w-0 flex items-center justify-between gap-2 px-3 py-2 rounded-2xl bg-[#F8F9FA] dark:bg-[#1A1D24] border border-[#E2E5EB] dark:border-[#2A2E37] text-left cursor-pointer"
            >
              <div className="flex items-center gap-2 min-w-0">
                <span className="w-7 h-7 rounded-xl bg-gradient-to-br from-amber-400 to-amber-500 text-[#121417] font-black text-[11px] flex items-center justify-center shrink-0 overflow-hidden">
                  {selectedClient?.logoUrl ? (
                    <img src={selectedClient.logoUrl} alt={selectedClient.name} className="w-full h-full object-cover" />
                  ) : selectedClient ? (
                    initialsOf(selectedClient.name, "CL")
                  ) : (
                    "BM"
                  )}
                </span>
                <div className="min-w-0">
                  <p className="text-[10px] text-[#8C929D] font-medium leading-none">
                    {selectedClient ? "Marca activa" : "Agencia Matriz"}
                  </p>
                  <p className="text-xs font-extrabold text-[#121417] dark:text-white truncate mt-0.5">
                    {selectedClient ? selectedClient.name : "Todas las marcas"}
                  </p>
                </div>
              </div>
              <ChevronDown
                className={`w-4 h-4 text-[#8C929D] shrink-0 transition-transform ${
                  brandPickerOpen ? "rotate-180" : ""
                }`}
              />
            </button>
          )}

          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="w-9 h-9 rounded-full bg-[#F3F4F7] dark:bg-[#1A1D24] text-[#667085] dark:text-[#94A3B8] flex items-center justify-center shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Lista desplegable rápida de marcas dentro de la misma caja (solo admin) */}
        {!isClient && brandPickerOpen && (
          <div className="p-1.5 rounded-2xl bg-[#F8F9FA] dark:bg-[#1A1D24] border border-[#E2E5EB] dark:border-[#2A2E37] max-h-48 overflow-y-auto space-y-0.5">
            <button
              type="button"
              onClick={() => handleSelectClient("all")}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold cursor-pointer ${
                selectedClientId === "all"
                  ? "bg-amber-100/70 dark:bg-amber-950/50 text-amber-900 dark:text-amber-300"
                  : "text-[#344054] dark:text-[#CBD5E1]"
              }`}
            >
              <span>Vista general (Todas)</span>
              {selectedClientId === "all" && <Check className="w-3.5 h-3.5 text-amber-600" />}
            </button>
            {clients.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => handleSelectClient(c.id)}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold cursor-pointer ${
                  selectedClientId === c.id
                    ? "bg-amber-100/70 dark:bg-amber-950/50 text-amber-900 dark:text-amber-300"
                    : "text-[#344054] dark:text-[#CBD5E1]"
                }`}
              >
                <span className="truncate">{c.name}</span>
                {selectedClientId === c.id && <Check className="w-3.5 h-3.5 text-amber-600 shrink-0" />}
              </button>
            ))}
          </div>
        )}

        {/* Cuadrícula de botones (3 columnas estilo app móvil) */}
        <div className="grid grid-cols-3 gap-2.5">
          {tiles.map((item) => {
            const Icon = item.icon;
            const active = isNavItemActive(item.baseHref, pathname);
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={onClose}
                className={`flex flex-col items-center justify-center gap-1.5 p-3 rounded-2xl border text-center transition-all active:scale-95 ${
                  active
                    ? "bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-700/60 text-[#121417] dark:text-white"
                    : "bg-[#F8F9FA] dark:bg-[#1A1D24] border-[#ECEEF2] dark:border-[#242934] text-[#344054] dark:text-[#E2E8F0] hover:border-amber-300"
                }`}
              >
                <span
                  className={`w-10 h-10 rounded-xl flex items-center justify-center ${
                    active
                      ? "bg-[#121417] dark:bg-amber-400 text-amber-400 dark:text-[#121417]"
                      : "bg-white dark:bg-[#121417] text-[#121417] dark:text-amber-400 border border-[#E2E5EB] dark:border-[#2A2E37] shadow-2xs"
                  }`}
                >
                  <Icon className="w-5 h-5 stroke-[1.9]" />
                </span>
                <span className="text-[11px] font-bold leading-tight truncate max-w-full">
                  {item.shortLabel}
                </span>
              </Link>
            );
          })}
        </div>

        {/* Botón para instalar la PWA en Android / iPhone (se oculta cuando ya está instalada) */}
        {onOpenInstallGuide && (
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenInstallGuide();
            }}
            className="w-full py-2.5 px-4 rounded-2xl bg-[#073B2E] hover:bg-[#094D3C] text-white text-xs font-bold flex items-center justify-center gap-2 shadow-xs active:scale-[0.99] transition-all cursor-pointer"
          >
            <Smartphone className="w-4 h-4 text-emerald-300" />
            <span>{language === "es" ? "Instalar App (Android / iPhone)" : "Install App (Android / iPhone)"}</span>
          </button>
        )}

        {/* Acceso rápido a Bunker Assistant (respeta aislamiento por marca y rol en el servidor) */}
        {onOpenAiModal && (
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenAiModal();
            }}
            className="w-full py-2.5 px-4 rounded-2xl bg-[#121417] dark:bg-white text-white dark:text-[#121417] text-xs font-bold flex items-center justify-center gap-2 shadow-xs active:scale-[0.99] transition-transform cursor-pointer"
          >
            <Sparkles className="w-4 h-4 text-amber-400 dark:text-amber-600" />
            <span>{language === "es" ? "Asistente · Bunker Assistant" : "Bunker Assistant"}</span>
          </button>
        )}
      </div>
    </div>
  );
}
