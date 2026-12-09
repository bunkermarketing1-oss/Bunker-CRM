import {
  Activity,
  BarChart3,
  CalendarDays,
  CheckSquare,
  Inbox,
  KanbanSquare,
  LayoutDashboard,
  MessageSquare,
  PhoneCall,
  Plug,
  Radio,
  Settings,
  UserCheck,
  Users,
  type LucideIcon,
} from "lucide-react";
import { ROUTES } from "@/lib/constants/routes";

export interface NavItem {
  href: string;
  icon: LucideIcon;
  label: { es: string; en: string };
  badge?: "BETA" | "CONSTRUCCIÓN" | string;
  disabled?: boolean;
}

export interface NavSection {
  title: { es: string; en: string };
  badge?: "ADMIN" | "PRÓXIMAMENTE" | string;
  items: NavItem[];
}

/**
 * Menú por rol. Es la única definición: el Sidebar y la paleta de comandos (⌘K) la leen,
 * así que una página nueva solo se registra aquí.
 *
 * Portal de un cliente, dos niveles:
 * - Vendedor: solo lo que necesita para atender y vender (sin la ficha de la empresa, el pipeline ni la inversión).
 * - Dueño / manager: lo mismo más la empresa, el pipeline, las campañas y la supervisión del equipo.
 */
export const CLIENT_NAVIGATION: NavSection[] = [
  {
    title: { es: "Gestión Comercial", en: "Commercial Hub" },
    items: [
      { href: ROUTES.DASHBOARD, icon: LayoutDashboard, label: { es: "Inicio", en: "Home" } },
      { href: ROUTES.INBOX, icon: Inbox, label: { es: "Bandeja de Entrada", en: "Inbox" } },
      { href: ROUTES.APPOINTMENTS, icon: CalendarDays, label: { es: "Citas & Agenda", en: "Appointments" } },
      { href: ROUTES.LEADS, icon: Users, label: { es: "Prospectos", en: "Prospects" } },
      { href: ROUTES.ACTIVITIES, icon: Activity, label: { es: "Actividades", en: "Activities" } },
      { href: ROUTES.CALLS, icon: PhoneCall, label: { es: "Central Telefónica", en: "Phone System" } },
      { href: ROUTES.SMS, icon: MessageSquare, label: { es: "Mensajes SMS", en: "SMS" } },
      { href: ROUTES.TASKS, icon: CheckSquare, label: { es: "Tareas", en: "Tasks" } },
    ],
  },
];

/** Solo para el dueño / manager del cliente. Un vendedor no ve nada de esto (ni la API se lo entrega). */
const OWNER_NAVIGATION_SECTIONS: NavSection[] = [
  {
    title: { es: "Mi Negocio", en: "My Business" },
    items: [
      { href: ROUTES.PIPELINE, icon: KanbanSquare, label: { es: "Pipeline", en: "Pipeline" } },
      { href: ROUTES.CAMPAIGNS, icon: BarChart3, label: { es: "Mis Campañas", en: "My Campaigns" } },
    ],
  },
  {
    title: { es: "Supervisión", en: "Management" },
    items: [
      { href: ROUTES.TEAM_LIVE, icon: Radio, label: { es: "Supervisión en Vivo", en: "Live Supervision" } },
      { href: ROUTES.TEAM_USERS, icon: Users, label: { es: "Equipo de Ventas", en: "Sales Team" } },
      { href: ROUTES.SETTINGS, icon: Settings, label: { es: "Configuración", en: "Settings" } },
    ],
  },
];

/** Rutas del portal que un vendedor no puede abrir aunque escriba la dirección a mano. */
export const OWNER_ONLY_ROUTES: string[] = [
  ...OWNER_NAVIGATION_SECTIONS.flatMap((section) => section.items.map((item) => item.href)),
  // La ficha de la empresa ya no está en el menú (sus ajustes viven en Configuración), pero sigue siendo solo del dueño.
  ROUTES.CLIENTS,
];

export const ADMIN_NAVIGATION: NavSection[] = [
  {
    title: { es: "Operaciones & CRM", en: "Operations & CRM" },
    items: [
      { href: ROUTES.DASHBOARD, icon: LayoutDashboard, label: { es: "Inicio", en: "Home" } },
      { href: ROUTES.INBOX, icon: Inbox, label: { es: "Bandeja de Entrada", en: "Inbox" } },
      { href: ROUTES.APPOINTMENTS, icon: CalendarDays, label: { es: "Citas & Agenda", en: "Appointments" } },
      { href: ROUTES.CLIENTS, icon: UserCheck, label: { es: "Empresas", en: "Companies" } },
      { href: ROUTES.LEADS, icon: Users, label: { es: "Prospectos", en: "Prospects" } },
      { href: ROUTES.PIPELINE, icon: KanbanSquare, label: { es: "Pipeline", en: "Pipeline" } },
      { href: ROUTES.ACTIVITIES, icon: Activity, label: { es: "Actividades", en: "Activities" } },
      { href: ROUTES.TASKS, icon: CheckSquare, label: { es: "Tareas", en: "Tasks" } },
    ],
  },
  {
    title: { es: "Marketing", en: "Marketing" },
    items: [
      { href: ROUTES.CAMPAIGNS, icon: BarChart3, label: { es: "Campañas", en: "Campaigns" } },
      { href: ROUTES.INTEGRATIONS, icon: Plug, label: { es: "Conexiones", en: "Connections" } },
    ],
  },
  {
    title: { es: "Comunicaciones", en: "Communications" },
    items: [
      { href: ROUTES.CALLS, icon: PhoneCall, label: { es: "Central Telefónica", en: "Phone System" } },
      { href: ROUTES.SMS, icon: MessageSquare, label: { es: "Mensajes SMS", en: "SMS" } },
      { href: ROUTES.TEAM_LIVE, icon: Radio, label: { es: "Supervisión en Vivo", en: "Live Supervision" } },
    ],
  },
  {
    title: { es: "Administración", en: "Settings" },
    items: [
      { href: ROUTES.TEAM_USERS, icon: Users, label: { es: "Equipo & Asesores", en: "Team & Advisors" } },
      { href: ROUTES.SETTINGS, icon: Settings, label: { es: "Configuración", en: "Settings" } },
    ],
  },
];

export interface NavigationRole {
  isClientUser?: boolean;
  isClientOwner?: boolean;
  clientId?: string | null;
}

/** Menú de la sesión. Ocultar un enlace no es la seguridad: la API también responde 403. */
export function navigationFor(user: NavigationRole | null | undefined): NavSection[] {
  if (!user?.isClientUser) return ADMIN_NAVIGATION;

  const baseSections = user.isClientOwner ? [...CLIENT_NAVIGATION, ...OWNER_NAVIGATION_SECTIONS] : CLIENT_NAVIGATION;

  if (!user.clientId) return baseSections;

  // Para usuarios del portal, "Mi Empresa & Contactos" navega directo a la Ficha 360° de su empresa
  const companyHref = `${ROUTES.CLIENTS}/${user.clientId}`;
  return baseSections.map((section) => ({
    ...section,
    items: section.items.map((item) =>
      item.href === ROUTES.CLIENTS ? { ...item, href: companyHref } : item
    ),
  }));
}

/** El dashboard solo se marca activo en su ruta exacta; el resto también en sus subrutas. */
export function isNavItemActive(href: string, pathname: string | null): boolean {
  if (!pathname) return false;
  const baseHref = href.split("?")[0];
  if (baseHref === ROUTES.DASHBOARD) return pathname === baseHref;
  return pathname === baseHref || pathname.startsWith(`${baseHref}/`);
}
