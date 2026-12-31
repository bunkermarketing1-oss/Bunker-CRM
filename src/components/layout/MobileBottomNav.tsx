"use client";

import React from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import {
  CalendarDays,
  LayoutDashboard,
  MessageSquare,
  MoreHorizontal,
  Users,
  type LucideIcon,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { useLanguage } from "@/context/LanguageContext";
import { ROUTES } from "@/lib/constants/routes";
import { isNavItemActive } from "./navigation";

interface MobileBottomNavProps {
  isMoreOpen: boolean;
  onToggleMore: () => void;
}

interface MobileTabItem {
  href: string;
  icon: LucideIcon;
  label: { es: string; en: string };
}

// Accesos principales disponibles tanto para administradores como para usuarios del portal cliente.
const MOBILE_BOTTOM_TABS: MobileTabItem[] = [
  { href: ROUTES.DASHBOARD, icon: LayoutDashboard, label: { es: "Inicio", en: "Home" } },
  { href: ROUTES.APPOINTMENTS, icon: CalendarDays, label: { es: "Citas", en: "Calendar" } },
  { href: ROUTES.LEADS, icon: Users, label: { es: "Prospectos", en: "Leads" } },
  { href: ROUTES.INBOX, icon: MessageSquare, label: { es: "Mensajes", en: "Messages" } },
];

/** Barra inferior fija en móvil para navegar entre las vistas clave sin abrir el menú lateral. */
export default function MobileBottomNav({ isMoreOpen, onToggleMore }: MobileBottomNavProps) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { user } = useAuth();
  const { language } = useLanguage();
  const isClient = Boolean(user?.isClientUser);
  const activeClientId = !isClient ? searchParams.get("clientId") : null;

  const buildHref = (baseHref: string) => {
    if (!activeClientId || activeClientId === "all") return baseHref;
    return `${baseHref}?clientId=${encodeURIComponent(activeClientId)}`;
  };

  return (
    <nav
      aria-label={language === "es" ? "Navegación móvil" : "Mobile navigation"}
      className="lg:hidden fixed bottom-0 inset-x-0 z-20 bg-white/95 dark:bg-[#121417]/95 backdrop-blur-md border-t border-[#E2E5EB] dark:border-[#1F242D] pb-[env(safe-area-inset-bottom)]"
    >
      <div className="grid grid-cols-5 h-16 max-w-lg mx-auto">
        {MOBILE_BOTTOM_TABS.map((item) => {
          const active = isNavItemActive(item.href, pathname);
          const Icon = item.icon;
          const label = language === "es" ? item.label.es : item.label.en;
          return (
            <Link
              key={item.href}
              href={buildHref(item.href)}
              className={`flex flex-col items-center justify-center gap-1 text-[11px] transition-colors ${
                active
                  ? "text-amber-600 dark:text-amber-400 font-bold"
                  : "text-[#667085] dark:text-[#94A3B8] font-medium hover:text-[#121417] dark:hover:text-white"
              }`}
            >
              <Icon className={`w-5 h-5 ${active ? "stroke-[2.25]" : "stroke-[1.75]"}`} />
              <span className="truncate max-w-full px-1">{label}</span>
            </Link>
          );
        })}

        <button
          type="button"
          onClick={onToggleMore}
          aria-expanded={isMoreOpen}
          className={`flex flex-col items-center justify-center gap-1 text-[11px] transition-colors cursor-pointer ${
            isMoreOpen
              ? "text-amber-600 dark:text-amber-400 font-bold"
              : "text-[#667085] dark:text-[#94A3B8] font-medium hover:text-[#121417] dark:hover:text-white"
          }`}
        >
          <MoreHorizontal className={`w-5 h-5 ${isMoreOpen ? "stroke-[2.25]" : "stroke-[1.75]"}`} />
          <span>{language === "es" ? "Más" : "More"}</span>
        </button>
      </div>
    </nav>
  );
}
