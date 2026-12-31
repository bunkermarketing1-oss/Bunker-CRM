"use client";

import React, { useEffect, useState, useMemo, Suspense } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  BarChart3,
  RefreshCw,
  Plug,
  AlertTriangle,
  Lock,
  Play,
  Image as ImageIcon,
  MessageSquare,
  FileSpreadsheet,
  Globe,
  CheckCircle2,
  Search,
} from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { useActiveClientId } from "@/hooks/useActiveClientId";
import { ACCOUNT_STATUS } from "@/lib/constants/integrations";
import SocialNetworkIcon from "@/components/common/SocialNetworkIcon";
import CampaignAdsModal from "@/components/campaigns/CampaignAdsModal";
import Pagination from "@/components/ui/Pagination";
import { CAMPAIGNS_PAGE_SIZE } from "@/lib/constants/pagination";

interface CampaignVisualInfo {
  type: "video" | "image" | "whatsapp" | "lead" | "web";
  label: string;
  badgeCls: string;
  icon: React.ComponentType<{ className?: string }>;
}

function getCampaignVisualInfo(name: string, objective: string | null): CampaignVisualInfo {
  const n = (name || "").toLowerCase();
  const obj = (objective || "").toLowerCase();

  // 1. WhatsApp / Chat / Mensajes
  if (
    n.includes("what") ||
    n.includes("inbox") ||
    n.includes("inter") ||
    n.includes("mensaje") ||
    n.includes("direct") ||
    obj.includes("messages")
  ) {
    return {
      type: "whatsapp",
      label: "WhatsApp / Chat",
      badgeCls: "bg-emerald-50 text-emerald-700 border-emerald-200",
      icon: MessageSquare,
    };
  }

  // 2. Leads / Formularios
  if (
    n.includes("formu") ||
    n.includes("lead") ||
    n.includes("registro") ||
    obj.includes("lead")
  ) {
    return {
      type: "lead",
      label: "Formulario Leads",
      badgeCls: "bg-purple-50 text-purple-700 border-purple-200",
      icon: FileSpreadsheet,
    };
  }

  // 3. Conversiones Web / Tráfico
  if (
    n.includes("conver") ||
    n.includes("web") ||
    n.includes("trafico") ||
    n.includes("landing") ||
    obj.includes("conversion")
  ) {
    return {
      type: "web",
      label: "Conversión Web",
      badgeCls: "bg-blue-50 text-blue-700 border-blue-200",
      icon: Globe,
    };
  }

  // 4. Video / Reels
  if (
    n.includes("video") ||
    n.includes("reel") ||
    n.includes("reprod") ||
    obj.includes("video")
  ) {
    return {
      type: "video",
      label: "Campaña Video",
      badgeCls: "bg-amber-50 text-amber-700 border-amber-200",
      icon: Play,
    };
  }

  // Default: Imagen / Creativo
  return {
    type: "image",
    label: "Creativo / Anuncio",
    badgeCls: "bg-[#F2F4F7] text-[#344054] border-[#EAECF0]",
    icon: ImageIcon,
  };
}

type CampaignNetwork = "all" | "instagram" | "facebook" | "whatsapp" | "tiktok" | "google";

interface CampaignNetworkInfo {
  network: CampaignNetwork;
  label: string;
  badgeCls: string;
  dotCls: string;
  iconProvider: string;
}

function detectCampaignNetwork(
  name: string,
  platform: string,
  objective: string | null
): CampaignNetworkInfo {
  const n = (name || "").toLowerCase();
  const obj = (objective || "").toLowerCase();
  const plat = (platform || "").toLowerCase();

  // 1. TikTok
  if (plat.includes("tiktok") || n.includes("tiktok")) {
    return {
      network: "tiktok",
      label: "TikTok Ads",
      badgeCls: "bg-slate-900 text-white border-slate-800",
      dotCls: "bg-slate-900",
      iconProvider: "tiktok",
    };
  }

  // 2. Google Ads
  if (plat.includes("google") || n.includes("google")) {
    return {
      network: "google",
      label: "Google Ads",
      badgeCls: "bg-blue-50 text-blue-700 border-blue-200",
      dotCls: "bg-blue-600",
      iconProvider: "google",
    };
  }

  // 3. Instagram
  if (
    n.includes("instagram") ||
    n.includes("publicación de instagram") ||
    n.includes("publicacion de instagram") ||
    n.includes("ig ") ||
    n.includes("/ ig") ||
    n.includes("ig/") ||
    n.includes("reels") ||
    n.includes("stories")
  ) {
    return {
      network: "instagram",
      label: "Instagram Ads",
      badgeCls: "bg-gradient-to-r from-pink-50 to-purple-50 text-pink-700 border-pink-200",
      dotCls: "bg-gradient-to-tr from-[#FD1D1D] via-[#E1306C] to-[#C13584]",
      iconProvider: "instagram",
    };
  }

  // 4. WhatsApp / Chat
  if (
    n.includes("whatsapp") ||
    n.includes("what") ||
    n.includes("wa ") ||
    n.includes("/ wa") ||
    n.includes("wa/") ||
    n.includes("msj") ||
    n.includes("mensaje") ||
    n.includes("chat") ||
    obj.includes("messages")
  ) {
    return {
      network: "whatsapp",
      label: "WhatsApp Ads",
      badgeCls: "bg-emerald-50 text-emerald-700 border-emerald-200",
      dotCls: "bg-[#25D366]",
      iconProvider: "whatsapp",
    };
  }

  // 5. Facebook / Meta
  return {
    network: "facebook",
    label: "Facebook Ads",
    badgeCls: "bg-blue-50 text-[#1877F2] border-blue-200",
    dotCls: "bg-[#1877F2]",
    iconProvider: "facebook",
  };
}

type Metric = "spend" | "clicks" | "conversions" | "impressions";

const METRICS: { key: Metric; label: string }[] = [
  { key: "spend", label: "Inversión" },
  { key: "clicks", label: "Clics" },
  { key: "conversions", label: "Conversiones" },
  { key: "impressions", label: "Impresiones" },
];

const PLATFORM_LABELS: Record<string, string> = {
  meta_ads: "Meta Ads",
  tiktok: "TikTok Ads",
  google_ads: "Google Ads",
};

const STATUS_STYLES: Record<string, { label: string; cls: string }> = {
  active: { label: "Activa", cls: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  paused: { label: "Pausada", cls: "bg-amber-50 text-amber-700 border-amber-200" },
  completed: { label: "Finalizada", cls: "bg-[#EAECF0] text-[#475467] border-[#EAECF0]" },
};

function fmtNumber(n: number) {
  return new Intl.NumberFormat("es-CO", { maximumFractionDigits: 0 }).format(n);
}

function fmtMoney(n: number, currency: string | null) {
  if (!currency) return new Intl.NumberFormat("es-CO", { maximumFractionDigits: 2 }).format(n);
  return new Intl.NumberFormat("es-CO", { style: "currency", currency, maximumFractionDigits: 2 }).format(n);
}

function fmtMetric(metric: Metric, n: number, currency: string | null) {
  return metric === "spend" ? fmtMoney(n, currency) : fmtNumber(n);
}

interface AccountItem {
  id: string;
  accountName: string;
  accountType: string | null;
  status: string;
  lastSyncAt: string | null;
  client: { id: string; name: string } | null;
}

interface CampaignItem {
  id: string;
  name: string;
  platform: string;
  objective: string | null;
  status: string;
  currency: string | null;
  budget: number | null;
  budgetType: string | null;
  startDate: string | null;
  endDate: string | null;
  connectedAccountId: string | null;
  accountName: string | null;
  client: { id: string; name: string } | null;
  spend: number;
  impressions: number;
  clicks: number;
  conversions: number;
  ctr: number;
  cpc: number;
  cpm: number;
  costPerConversion: number;
}

interface DailyItem {
  date: string;
  spend: number;
  impressions: number;
  clicks: number;
  conversions: number;
  [key: string]: string | number;
}

interface CampaignsData {
  success: boolean;
  days: number;
  clientId: string | null;
  selectedAccountId: string;
  currency: string | null;
  accounts: AccountItem[];
  campaigns: CampaignItem[];
  daily: DailyItem[];
  lastMetricDate?: string | null;
  hasLifetimeData?: boolean;
  totals: {
    spend: number;
    impressions: number;
    clicks: number;
    conversions: number;
    ctr: number;
    cpc: number;
    cpm: number;
    costPerConversion: number;
    activeCampaigns: number;
  };
}

export default function CampaignsPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-sm text-[#667085]">Cargando campañas...</div>}>
      <CampaignsPageContent />
    </Suspense>
  );
}

function CampaignsPageContent() {
  const { user } = useAuth();
  const router = useRouter();
  const activeClientId = useActiveClientId();
  const isClient = Boolean(user?.isClientUser || user?.role === "CLIENT");

  const [days, setDays] = useState(30);
  // La marca activa (barra lateral) es la única fuente del filtro de marca.
  const clientId = activeClientId ?? "all";
  const [selectedAccountId, setSelectedAccountId] = useState("all");
  const [activeNetwork, setActiveNetwork] = useState<CampaignNetwork>("all");
  const [onlyWithResults, setOnlyWithResults] = useState(false);
  const [campaignSearch, setCampaignSearch] = useState("");
  const [page, setPage] = useState(1);
  const [metric, setMetric] = useState<Metric>("spend");
  const [data, setData] = useState<CampaignsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedCampaignForAds, setSelectedCampaignForAds] = useState<CampaignItem | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [syncFeedback, setSyncFeedback] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const handleSyncCampaigns = async () => {
    setSyncing(true);
    setSyncFeedback(null);
    try {
      const res = await fetch("/api/campaigns/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clientId: clientId !== "all" ? clientId : undefined }),
      });
      const json = await res.json();
      if (json.success) {
        setSyncFeedback({
          type: "success",
          text: json.message || "Campañas y métricas de pauta sincronizadas con éxito.",
        });
        fetchData();
        setTimeout(() => setSyncFeedback(null), 5000);
      } else {
        setSyncFeedback({ type: "error", text: json.error || "No se pudo sincronizar las campañas." });
      }
    } catch (err) {
      setSyncFeedback({ type: "error", text: err instanceof Error ? err.message : "Error de red al sincronizar" });
    } finally {
      setSyncing(false);
    }
  };

  const fetchData = async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ days: String(days) });
      if (!isClient && clientId !== "all") params.set("clientId", clientId);
      if (selectedAccountId !== "all") params.set("accountId", selectedAccountId);
      const res = await fetch(`/api/campaigns?${params}`);
      const json = await res.json();
      if (json.success) setData(json);
      else setError(json.error);
    } catch (e) {
      const message = e instanceof Error ? e.message : "Error al cargar campañas";
      setError(message);
    } finally {
      setLoading(false);
    }
  };

  

  useEffect(() => {
    if (user) fetchData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, days, clientId, selectedAccountId]);

  const currency: string | null = data?.currency || null;
  const totals = data?.totals;
  const hasAccounts = Boolean(data?.accounts && data.accounts.length > 0);
  const selectedAccount = data?.accounts.find((a) => a.id === selectedAccountId);

  const networkCounts = useMemo(() => {
    const counts = { all: 0, instagram: 0, facebook: 0, whatsapp: 0, tiktok: 0, google: 0 };
    if (!data?.campaigns) return counts;
    counts.all = data.campaigns.length;
    for (const c of data.campaigns) {
      const net = detectCampaignNetwork(c.name, c.platform, c.objective).network;
      if (counts[net] !== undefined) counts[net]++;
    }
    return counts;
  }, [data?.campaigns]);

  const filteredCampaigns = useMemo(() => {
    if (!data?.campaigns) return [];
    let list = data.campaigns;

    if (activeNetwork !== "all") {
      list = list.filter(
        (c) => detectCampaignNetwork(c.name, c.platform, c.objective).network === activeNetwork
      );
    }

    if (onlyWithResults) {
      list = list.filter((c) => c.spend > 0 || c.impressions > 0 || c.clicks > 0 || c.conversions > 0);
    }

    if (campaignSearch.trim()) {
      const q = campaignSearch.toLowerCase().trim();
      list = list.filter(
        (c) =>
          c.name.toLowerCase().includes(q) ||
          (c.accountName && c.accountName.toLowerCase().includes(q))
      );
    }

    return list;
  }, [data?.campaigns, activeNetwork, onlyWithResults, campaignSearch]);

  // Al cambiar cualquier filtro se vuelve a la primera página; si no, se podría quedar en una página que ya no existe.
  useEffect(() => {
    setPage(1);
  }, [activeNetwork, onlyWithResults, campaignSearch, clientId, selectedAccountId, days]);

  const totalPages = Math.max(1, Math.ceil(filteredCampaigns.length / CAMPAIGNS_PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const pagedCampaigns = useMemo(
    () => filteredCampaigns.slice((currentPage - 1) * CAMPAIGNS_PAGE_SIZE, currentPage * CAMPAIGNS_PAGE_SIZE),
    [filteredCampaigns, currentPage]
  );

  const kpis = totals
    ? [
        { label: "Inversión", value: fmtMoney(totals.spend, currency) },
        { label: "Impresiones", value: fmtNumber(totals.impressions) },
        { label: "Clics", value: fmtNumber(totals.clicks), sub: `CTR ${totals.ctr.toFixed(2)}%` },
        { label: "Costo por clic", value: fmtMoney(totals.cpc, currency) },
        { label: "Conversiones", value: fmtNumber(totals.conversions) },
        { label: "Costo por conversión", value: totals.conversions ? fmtMoney(totals.costPerConversion, currency) : "—" },
      ]
    : [];

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-4 border-b border-[#E2E5EB] dark:border-[#1F242D]">
        <div>
          <h1 className="text-2xl sm:text-3xl font-black text-[#121417] dark:text-white tracking-tight">
            {isClient ? "Rendimiento de tus Campañas" : activeClientId ? "Campañas & Métricas" : "Campañas & Métricas por Empresa"}
          </h1>
          <p className="text-xs text-[#8C929D] font-medium mt-0.5">
            Inversión, alcance y resultados de las campañas pagadas en Meta (Facebook e Instagram) y TikTok.
          </p>
        </div>

        {/* Filters and Actions */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Selector de Días + Histórico total */}
          <div className="flex rounded-full border border-[#E2E5EB] dark:border-[#242A35] bg-white dark:bg-[#121417] p-1 shadow-2xs overflow-x-auto scrollbar-none max-w-full">
            {[
              { value: 7, label: "7 días" },
              { value: 30, label: "30 días" },
              { value: 90, label: "90 días" },
              { value: 0, label: "Histórico" },
            ].map((opt) => (
              <button
                key={opt.value}
                onClick={() => setDays(opt.value)}
                className={`px-3 py-1 rounded-full text-xs font-bold transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                  days === opt.value
                    ? "bg-[#121417] text-amber-400 dark:bg-amber-400 dark:text-[#121417] shadow-xs"
                    : "text-[#667085] hover:text-[#121417] dark:hover:text-white"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleSyncCampaigns}
            disabled={syncing}
            className="btn-black-gold rounded-xl px-3 py-2 text-xs font-semibold flex items-center gap-1.5 shadow-2xs disabled:opacity-50"
            title="Sincronizar campañas y métricas recientes de Meta Ads"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-amber-400 ${syncing ? "animate-spin" : ""}`} />
            <span>{syncing ? "Sincronizando..." : "Sincronizar Meta"}</span>
          </button>

          <button
            onClick={fetchData}
            aria-label="Actualizar datos locales"
            className="p-2 rounded-xl bg-white border border-[#EAECF0] text-[#475467] hover:text-[#101828] hover:border-amber-400/60 transition-colors"
            title="Actualizar vista"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? "animate-spin text-amber-500" : ""}`} />
          </button>
        </div>
      </div>

      {/* Sync Feedback Banner */}
      {syncFeedback && (
        <div
          className={`p-3.5 rounded-2xl border text-xs flex items-center justify-between gap-2 ${
            syncFeedback.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-800"
              : "bg-red-50 border-red-200 text-red-800"
          }`}
        >
          <div className="flex items-center gap-2">
            {syncFeedback.type === "success" ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0 text-red-600" />
            )}
            <span>{syncFeedback.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setSyncFeedback(null)}
            className="text-xs font-semibold hover:opacity-75"
          >
            ✕
          </button>
        </div>
      )}

      {error && (
        <div className="p-4 rounded-2xl border bg-amber-50 border-amber-200 text-amber-900 text-xs font-medium flex items-center gap-2.5 shadow-sm">
          <Lock className="w-4 h-4 text-amber-600 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {data && !hasAccounts && (
        <div className="p-8 rounded-2xl bg-white border border-[#EAECF0] text-center space-y-3">
          <Plug className="w-6 h-6 text-amber-500 mx-auto" />
          <p className="text-sm text-[#101828] font-medium">
            {isClient ? "Aún no hay redes sociales vinculadas a tu cuenta" : "No hay cuentas publicitarias para este filtro"}
          </p>
          <p className="text-xs text-[#475467]">
            {isClient
              ? "El equipo de Bunker Agency vinculará tus cuentas de Meta y TikTok. Cuando lo haga, verás aquí tus campañas."
              : "Conecta Meta o TikTok y asigna cada cuenta publicitaria al cliente correspondiente."}
          </p>
          {!isClient && (
            <Link href="/marketing/integrations" className="inline-block px-4 py-2 rounded-xl btn-black-gold text-xs font-semibold">
              Ir a Integraciones
            </Link>
          )}
        </div>
      )}

      {data && hasAccounts && (
        <>
          {/* Linked accounts filter chips */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs text-[#667085]">
              <span className="font-medium text-[#475467]">Filtrar por cuenta publicitaria:</span>
              {selectedAccountId !== "all" && (
                <button
                  type="button"
                  onClick={() => setSelectedAccountId("all")}
                  className="text-xs text-amber-600 hover:text-amber-700 hover:underline font-semibold"
                >
                  Restablecer filtro (ver todas)
                </button>
              )}
            </div>

            <div className="flex overflow-x-auto scrollbar-none sm:flex-wrap gap-1.5 text-xs pb-1 sm:pb-0">
              <button
                type="button"
                onClick={() => setSelectedAccountId("all")}
                className={`px-3 py-1.5 rounded-lg border transition-colors flex items-center gap-1.5 font-medium whitespace-nowrap shrink-0 ${
                  selectedAccountId === "all"
                    ? "bg-[#0F172A] text-white border-slate-800 shadow-xs"
                    : "bg-white text-[#475467] border-[#EAECF0] hover:bg-[#F8F9FA] hover:text-[#101828]"
                }`}
              >
                <span>Todas las cuentas</span>
                <span
                  className={`text-[10px] tabular-nums px-1.5 py-0.2 rounded ${
                    selectedAccountId === "all" ? "bg-white/20 text-white" : "bg-[#F2F4F7] text-[#475467]"
                  }`}
                >
                  {data?.accounts?.length || 0}
                </span>
              </button>

              {(data?.accounts || []).map((a) => {
                const isSelected = selectedAccountId === a.id;
                return (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => setSelectedAccountId(isSelected ? "all" : a.id)}
                    className={`px-3 py-1.5 rounded-lg border transition-colors flex items-center gap-1.5 text-left text-xs font-medium whitespace-nowrap shrink-0 ${
                      isSelected
                        ? "bg-[#0F172A] text-white border-slate-800 shadow-xs"
                        : "bg-white text-[#475467] border-[#EAECF0] hover:bg-[#F8F9FA] hover:text-[#101828]"
                    }`}
                  >
                    {a.status !== ACCOUNT_STATUS.ACTIVE && (
                      <AlertTriangle className={`w-3 h-3 ${isSelected ? "text-amber-400" : "text-amber-600"}`} />
                    )}
                    <span>{a.accountName}</span>
                    {!isClient && !activeClientId && a.client && (
                      <span className={isSelected ? "text-slate-300 text-[11px]" : "text-[#667085] text-[11px]"}>
                        · {a.client.name}
                      </span>
                    )}
                    <span className={isSelected ? "text-slate-400 text-[10px] tabular-nums" : "text-[#667085] text-[10px] tabular-nums"}>
                      · {a.lastSyncAt ? `act. ${new Date(a.lastSyncAt).toLocaleDateString("es-CO")}` : "sin sinc."}
                    </span>
                  </button>
                );
              })}
            </div>

            {selectedAccount && (
              <div className="flex items-center gap-2 p-2 px-3 rounded-lg bg-amber-50/60 border border-amber-200/60 text-xs text-amber-900">
                <span className="font-medium">Filtro activo:</span>
                <span>
                  Viendo datos de <strong>{selectedAccount.accountName}</strong>
                </span>
                {!isClient && !activeClientId && selectedAccount.client && (
                  <span className="text-amber-800/80">({selectedAccount.client.name})</span>
                )}
                <span className="text-amber-700 tabular-nums text-[11px]">· {data?.campaigns?.length || 0} campaña(s)</span>
                <button
                  type="button"
                  onClick={() => setSelectedAccountId("all")}
                  className="ml-auto text-[11px] underline font-medium text-amber-950 hover:text-black"
                >
                  ✕ Quitar filtro
                </button>
              </div>
            )}
          </div>

          {/* Aviso franco cuando el rango seleccionado está en ceros pero existen campañas/histórico */}
          {days !== 0 && totals && totals.spend === 0 && totals.impressions === 0 && (data?.campaigns?.length ?? 0) > 0 && (
            <div className="p-4 rounded-2xl bg-amber-50/90 border border-amber-200 text-xs text-amber-950 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <p className="font-bold">
                    No hubo gasto ni impresiones en los últimos {days} días
                    {data?.lastMetricDate
                      ? ` (última actividad registrada: ${new Date(`${data.lastMetricDate}T00:00:00Z`).toLocaleDateString("es-CO", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })})`
                      : ""}.
                  </p>
                  <p className="text-[11px] text-amber-900/80">
                    {data?.hasLifetimeData || data?.lastMetricDate
                      ? "Estas campañas están pausadas o corrieron antes de este periodo. Cambia a Histórico para ver sus resultados acumulados, o revisa en Conexiones si falta asignar otra cuenta publicitaria a esta marca."
                      : "Posiblemente las campañas llevan tiempo pausadas o falta sincronizar sus totales desde Meta Ads."}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0 flex-wrap">
                {days < 90 && (
                  <button
                    type="button"
                    onClick={() => setDays(90)}
                    className="px-3 py-1.5 rounded-full bg-white border border-amber-300 text-amber-950 text-xs font-bold hover:bg-amber-100 cursor-pointer"
                  >
                    Ver 90 días
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setDays(0)}
                  className="px-3.5 py-1.5 rounded-full bg-[#121417] text-amber-400 text-xs font-bold hover:bg-black cursor-pointer"
                >
                  Ver Histórico
                </button>
                {!data?.hasLifetimeData && (
                  <button
                    type="button"
                    onClick={handleSyncCampaigns}
                    disabled={syncing}
                    className="px-3 py-1.5 rounded-full bg-white border border-amber-300 text-amber-950 text-xs font-bold hover:bg-amber-100 cursor-pointer disabled:opacity-50"
                  >
                    {syncing ? "Sincronizando..." : "Sincronizar Meta"}
                  </button>
                )}
              </div>
            </div>
          )}

          {/* KPI tiles */}
          <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
            {kpis.map((k) => (
              <div key={k.label} className="p-3.5 rounded-xl bg-white border border-[#EAECF0] shadow-xs">
                <div className="text-[11px] font-medium text-slate-500 uppercase tracking-wider">{k.label}</div>
                <div className="text-xl font-semibold text-slate-900 mt-1 tabular-nums">{k.value}</div>
                {k.sub && <div className="text-[11px] text-slate-500 mt-0.5">{k.sub}</div>}
              </div>
            ))}
          </div>

          {/* Daily chart */}
          <div className="p-4 rounded-xl bg-white border border-[#EAECF0] shadow-xs space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-xs font-semibold text-slate-900 uppercase tracking-wider flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-amber-500" />
                <span>{METRICS.find((m) => m.key === metric)?.label} por día</span>
              </h2>
              <div className="flex rounded-lg border border-[#EAECF0] bg-[#F8F9FA] p-0.5 max-w-full overflow-x-auto scrollbar-none">
                {METRICS.map((m) => (
                  <button
                    key={m.key}
                    onClick={() => setMetric(m.key)}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                      metric === m.key
                        ? "bg-[#0F172A] text-white shadow-xs"
                        : "text-[#475467] hover:text-[#101828]"
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>
            <DailyBars daily={data?.daily || []} metric={metric} currency={currency} />
          </div>

          {/* Pestañas de Clasificación de Red (Instagram, Facebook, WhatsApp, etc.) & Buscador */}
          <div className="p-2 bg-white rounded-2xl border border-[#EAECF0] flex flex-col md:flex-row md:items-center justify-between gap-2.5 shadow-2xs">
            {/* Tabs de Red / Plataforma */}
            <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none">
              <button
                type="button"
                onClick={() => setActiveNetwork("all")}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all flex items-center gap-2 whitespace-nowrap cursor-pointer ${
                  activeNetwork === "all"
                    ? "bg-[#0F172A] text-white shadow-xs"
                    : "text-[#475467] hover:text-[#101828] hover:bg-[#F8F9FA]"
                }`}
              >
                <span>Todas</span>
                <span
                  className={`text-[10px] tabular-nums px-1.5 py-0.5 rounded ${
                    activeNetwork === "all" ? "bg-white/20 text-white font-medium" : "bg-[#F2F4F7] text-[#475467]"
                  }`}
                >
                  {networkCounts.all}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setActiveNetwork("instagram")}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all flex items-center gap-2 whitespace-nowrap cursor-pointer ${
                  activeNetwork === "instagram"
                    ? "bg-gradient-to-r from-[#FD1D1D] via-[#E1306C] to-[#C13584] text-white shadow-xs"
                    : "text-[#475467] hover:text-[#101828] hover:bg-[#F8F9FA]"
                }`}
              >
                <div className={`w-2 h-2 rounded-full ${activeNetwork === "instagram" ? "bg-white" : "bg-gradient-to-tr from-amber-400 via-pink-500 to-purple-600"}`} />
                <span>Instagram</span>
                <span
                  className={`text-[10px] tabular-nums px-1.5 py-0.5 rounded ${
                    activeNetwork === "instagram" ? "bg-white/20 text-white font-medium" : "bg-[#F2F4F7] text-[#475467]"
                  }`}
                >
                  {networkCounts.instagram}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setActiveNetwork("facebook")}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all flex items-center gap-2 whitespace-nowrap cursor-pointer ${
                  activeNetwork === "facebook"
                    ? "bg-[#1877F2] text-white shadow-xs"
                    : "text-[#475467] hover:text-[#101828] hover:bg-[#F8F9FA]"
                }`}
              >
                <div className={`w-2 h-2 rounded-full ${activeNetwork === "facebook" ? "bg-white" : "bg-[#1877F2]"}`} />
                <span>Facebook</span>
                <span
                  className={`text-[10px] tabular-nums px-1.5 py-0.5 rounded ${
                    activeNetwork === "facebook" ? "bg-white/20 text-white font-medium" : "bg-[#F2F4F7] text-[#475467]"
                  }`}
                >
                  {networkCounts.facebook}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setActiveNetwork("whatsapp")}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all flex items-center gap-2 whitespace-nowrap cursor-pointer ${
                  activeNetwork === "whatsapp"
                    ? "bg-[#25D366] text-white shadow-xs"
                    : "text-[#475467] hover:text-[#101828] hover:bg-[#F8F9FA]"
                }`}
              >
                <div className={`w-2 h-2 rounded-full ${activeNetwork === "whatsapp" ? "bg-white" : "bg-[#25D366]"}`} />
                <span>WhatsApp</span>
                <span
                  className={`text-[10px] tabular-nums px-1.5 py-0.5 rounded ${
                    activeNetwork === "whatsapp" ? "bg-white/20 text-white font-medium" : "bg-[#F2F4F7] text-[#475467]"
                  }`}
                >
                  {networkCounts.whatsapp}
                </span>
              </button>

              {networkCounts.tiktok > 0 && (
                <button
                  type="button"
                  onClick={() => setActiveNetwork("tiktok")}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all flex items-center gap-2 whitespace-nowrap cursor-pointer ${
                    activeNetwork === "tiktok"
                      ? "bg-black text-white shadow-xs"
                      : "text-[#475467] hover:text-[#101828] hover:bg-[#F8F9FA]"
                  }`}
                >
                  <div className="w-2 h-2 rounded-full bg-black" />
                  <span>TikTok Ads</span>
                  <span
                    className={`text-[10px] tabular-nums px-1.5 py-0.5 rounded ${
                      activeNetwork === "tiktok" ? "bg-white/20 text-white font-medium" : "bg-[#F2F4F7] text-[#475467]"
                    }`}
                  >
                    {networkCounts.tiktok}
                  </span>
                </button>
              )}
            </div>

            {/* Filtro rápido + Buscador de campañas */}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setOnlyWithResults((prev) => !prev)}
                className={`px-3 py-1.5 rounded-lg border text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer shrink-0 ${
                  onlyWithResults
                    ? "bg-amber-50 border-amber-300 text-amber-900"
                    : "bg-[#F8F9FA] border-[#EAECF0] text-[#475467] hover:text-[#101828]"
                }`}
                title="Ocultar campañas en $0 sin impresiones ni clics en este periodo"
              >
                {onlyWithResults ? "✓ Con datos" : "Solo con datos"}
              </button>

              <div className="relative flex-1 md:min-w-[200px]">
                <Search className="w-3.5 h-3.5 text-[#9C9890] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={campaignSearch}
                  onChange={(e) => setCampaignSearch(e.target.value)}
                  placeholder="Buscar campaña..."
                  className="w-full bg-[#F8F9FA] border border-[#EAECF0] rounded-lg pl-8 pr-7 py-1.5 text-xs text-[#101828] placeholder-[#9C9890] focus:outline-none focus:border-amber-500 focus:bg-white transition-colors"
                />
                {campaignSearch && (
                  <button
                    type="button"
                    onClick={() => setCampaignSearch("")}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-[#9C9890] hover:text-[#101828] cursor-pointer"
                    title="Limpiar búsqueda"
                  >
                    ✕
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Campaigns list (tarjetas verticales sin scroll lateral en móvil/tablet + tabla en escritorio) */}
          <div className="rounded-2xl lg:rounded-xl bg-white border border-[#EAECF0] shadow-xs overflow-hidden">
            {/* Vista móvil/tablet en tarjetas limpias */}
            <div className="lg:hidden divide-y divide-[#F0EFEA]">
              {filteredCampaigns.length === 0 ? (
                <div className="px-4 py-10 text-center text-[#667085] space-y-3">
                  {!data?.campaigns || data.campaigns.length === 0 ? (
                    <>
                      <p className="text-xs">No hay campañas sincronizadas todavía para las cuentas seleccionadas.</p>
                      <button
                        type="button"
                        onClick={handleSyncCampaigns}
                        disabled={syncing}
                        className="px-4 py-2 rounded-full bg-[#121417] text-white text-xs font-bold inline-flex items-center gap-2 shadow-2xs cursor-pointer"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 text-amber-400 ${syncing ? "animate-spin" : ""}`} />
                        <span>{syncing ? "Sincronizando..." : "Sincronizar Campañas"}</span>
                      </button>
                    </>
                  ) : (
                    <>
                      <p className="text-xs font-medium text-[#101828]">
                        No se encontraron campañas con los filtros actuales.
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setActiveNetwork("all");
                          setCampaignSearch("");
                        }}
                        className="px-4 py-1.5 rounded-full bg-[#121417] text-white text-xs font-bold cursor-pointer"
                      >
                        Ver todas ({data?.campaigns?.length || 0})
                      </button>
                    </>
                  )}
                </div>
              ) : (
                pagedCampaigns.map((c) => {
                  const st = STATUS_STYLES[c.status] || STATUS_STYLES.completed;
                  const visual = getCampaignVisualInfo(c.name, c.objective);
                  const netInfo = detectCampaignNetwork(c.name, c.platform, c.objective);
                  const VisualIcon = visual.icon;

                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setSelectedCampaignForAds(c)}
                      className="w-full text-left p-4 space-y-3 active:bg-[#F8F9FA] transition-colors cursor-pointer"
                    >
                      <div className="flex items-start gap-3">
                        <div className="relative w-10 h-10 rounded-xl bg-gradient-to-br from-[#101828] via-[#1E293B] to-[#0F172A] border border-[#334155]/40 flex items-center justify-center shrink-0 shadow-xs">
                          <VisualIcon className="w-4 h-4 text-amber-400" />
                          <div className="absolute -bottom-1 -right-1 p-0.5 rounded-full bg-white shadow-xs ring-1 ring-black/10">
                            <SocialNetworkIcon provider={netInfo.iconProvider} size="xs" />
                          </div>
                        </div>

                        <div className="flex-1 min-w-0">
                          <div className="flex items-start justify-between gap-2">
                            <p className="text-xs font-bold text-[#101828] leading-snug line-clamp-2">{c.name}</p>
                            <span className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border shrink-0 ${st.cls}`}>
                              {st.label}
                            </span>
                          </div>
                          {c.accountName && (
                            <p className="text-[11px] text-[#667085] truncate mt-0.5">{c.accountName}</p>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2 text-[11px]">
                        <div className="rounded-xl bg-[#F8F9FA] px-3 py-2">
                          <span className="text-[10px] text-[#667085] block">Inversión</span>
                          <span className="font-bold text-[#101828] tabular-nums">{fmtMoney(c.spend, c.currency)}</span>
                        </div>
                        <div className="rounded-xl bg-[#F8F9FA] px-3 py-2">
                          <span className="text-[10px] text-[#667085] block">Leads / Conv.</span>
                          <span className="font-bold text-amber-700 tabular-nums">
                            {fmtNumber(c.conversions)}
                            {c.conversions > 0 && (
                              <span className="font-normal text-[#667085] ml-1">({fmtMoney(c.costPerConversion, c.currency)})</span>
                            )}
                          </span>
                        </div>
                        <div className="rounded-xl bg-[#F8F9FA] px-3 py-2">
                          <span className="text-[10px] text-[#667085] block">Clics · CTR</span>
                          <span className="font-semibold text-[#344054] tabular-nums">
                            {fmtNumber(c.clicks)} · {c.ctr.toFixed(2)}%
                          </span>
                        </div>
                        <div className="rounded-xl bg-[#F8F9FA] px-3 py-2">
                          <span className="text-[10px] text-[#667085] block">Presupuesto · Alcance</span>
                          <span className="font-semibold text-[#344054] tabular-nums">
                            {c.budget ? `${fmtMoney(c.budget, c.currency)}${c.budgetType === "daily" ? "/d" : ""}` : "Sin presup."} · {fmtNumber(c.impressions)} imp.
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center justify-between text-[11px] pt-1 border-t border-[#F4F5F7]">
                        <span className="text-[#667085]">
                          {c.conversions > 0 ? `Costo/Lead: ${fmtMoney(c.costPerConversion, c.currency)}` : "Toca para ver anuncios"}
                        </span>
                        <span className="font-bold text-amber-700">Ver anuncios →</span>
                      </div>
                    </button>
                  );
                })
              )}
            </div>

            {/* Vista escritorio en tabla completa */}
            <div className="hidden lg:block overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-[#F8F9FA] text-slate-500 border-b border-[#EAECF0]">
                  <tr>
                    <th className="text-left font-semibold text-[11px] uppercase tracking-wider px-4 py-3 whitespace-nowrap">Campaña</th>
                    <th className="text-left font-semibold text-[11px] uppercase tracking-wider px-4 py-3 whitespace-nowrap">Estado</th>
                    <th className="text-right font-semibold text-[11px] uppercase tracking-wider px-4 py-3 whitespace-nowrap">Presupuesto</th>
                    <th className="text-right font-semibold text-[11px] uppercase tracking-wider px-4 py-3 whitespace-nowrap">Inversión</th>
                    <th className="text-right font-semibold text-[11px] uppercase tracking-wider px-4 py-3 whitespace-nowrap">Impresiones</th>
                    <th className="text-right font-semibold text-[11px] uppercase tracking-wider px-4 py-3 whitespace-nowrap">Clics</th>
                    <th className="text-right font-semibold text-[11px] uppercase tracking-wider px-4 py-3 whitespace-nowrap">CTR</th>
                    <th className="text-right font-semibold text-[11px] uppercase tracking-wider px-4 py-3 whitespace-nowrap">Leads / Conv.</th>
                    <th className="text-right font-semibold text-[11px] uppercase tracking-wider px-4 py-3 whitespace-nowrap">Costo / Lead</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#F0EFEA]">
                  {filteredCampaigns.length === 0 && (
                    <tr>
                      <td colSpan={9} className="px-4 py-10 text-center text-[#667085]">
                        <div className="max-w-md mx-auto space-y-3">
                          {!data?.campaigns || data.campaigns.length === 0 ? (
                            <>
                              <p className="text-xs">No hay campañas sincronizadas todavía para las cuentas seleccionadas.</p>
                              <button
                                type="button"
                                onClick={handleSyncCampaigns}
                                disabled={syncing}
                                className="px-4 py-2 rounded-full bg-[#121417] text-white hover:bg-[#1E2229] text-xs font-bold inline-flex items-center gap-2 shadow-2xs cursor-pointer"
                              >
                                <RefreshCw className={`w-3.5 h-3.5 text-amber-400 ${syncing ? "animate-spin" : ""}`} />
                                <span>{syncing ? "Sincronizando de Meta Ads..." : "Sincronizar Campañas Ahora"}</span>
                              </button>
                            </>
                          ) : (
                            <>
                              <p className="text-xs font-medium text-[#101828]">
                                No se encontraron campañas en la pestaña &quot;{activeNetwork === "instagram" ? "Instagram" : activeNetwork === "facebook" ? "Facebook" : activeNetwork === "whatsapp" ? "WhatsApp" : activeNetwork}&quot;{campaignSearch ? ` con el filtro "${campaignSearch}"` : ""}.
                              </p>
                              <button
                                type="button"
                                onClick={() => {
                                  setActiveNetwork("all");
                                  setCampaignSearch("");
                                }}
                                className="px-4 py-1.5 rounded-full bg-[#121417] text-white text-xs font-bold hover:bg-[#1E2229] transition-colors cursor-pointer"
                              >
                                Ver todas las campañas ({data?.campaigns?.length || 0})
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  )}
                  {pagedCampaigns.map((c) => {
                    const st = STATUS_STYLES[c.status] || STATUS_STYLES.completed;
                    const visual = getCampaignVisualInfo(c.name, c.objective);
                    const netInfo = detectCampaignNetwork(c.name, c.platform, c.objective);
                    const VisualIcon = visual.icon;

                    return (
                      <tr key={c.id} className="hover:bg-[#F8F9FA]/80 transition-colors">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-3">
                            {/* Tipo de creativo y red: la miniatura solo informa; el nombre abre los anuncios */}
                            <div className="relative w-11 h-11 rounded-xl bg-gradient-to-br from-[#101828] via-[#1E293B] to-[#0F172A] border border-[#334155]/40 flex items-center justify-center shrink-0 shadow-xs">
                              <VisualIcon className="w-5 h-5 text-amber-400" />
                              <div className="absolute -bottom-1 -right-1 p-0.5 rounded-full bg-white shadow-xs ring-1 ring-black/10">
                                <SocialNetworkIcon provider={netInfo.iconProvider} size="xs" />
                              </div>
                            </div>

                            <div className="min-w-0">
                              <button
                                type="button"
                                onClick={() => setSelectedCampaignForAds(c)}
                                className="text-left text-[#101828] font-medium hover:text-amber-600 hover:underline transition-colors truncate block leading-tight max-w-[280px] lg:max-w-[360px] cursor-pointer"
                                title={`Ver anuncios y creativos de "${c.name}"`}
                              >
                                {c.name}
                              </button>
                              {c.accountName && (
                                <p className="mt-0.5 text-[11px] text-[#667085] truncate max-w-[280px] lg:max-w-[360px]">{c.accountName}</p>
                              )}
                            </div>
                          </div>
                        </td>

                        <td className="px-4 py-3 whitespace-nowrap">
                          <span className={`text-[10px] font-medium px-2 py-0.5 rounded-full border ${st.cls}`}>{st.label}</span>
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums text-[#475467] whitespace-nowrap">
                          {c.budget ? `${fmtMoney(c.budget, c.currency)}${c.budgetType === "daily" ? "/día" : ""}` : "—"}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums text-[#101828] font-semibold whitespace-nowrap">
                          {fmtMoney(c.spend, c.currency)}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums text-[#475467] whitespace-nowrap">{fmtNumber(c.impressions)}</td>
                        <td className="px-4 py-3 text-right tabular-nums text-[#475467] whitespace-nowrap">{fmtNumber(c.clicks)}</td>
                        <td className="px-4 py-3 text-right tabular-nums text-[#475467] whitespace-nowrap">{c.ctr.toFixed(2)}%</td>
                        <td className="px-4 py-3 text-right tabular-nums text-amber-700 font-bold whitespace-nowrap">{fmtNumber(c.conversions)}</td>
                        <td className="px-4 py-3 text-right tabular-nums text-[#475467] whitespace-nowrap">
                          {c.conversions ? fmtMoney(c.costPerConversion, c.currency) : "—"}
                        </td>

                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <Pagination
              page={currentPage}
              pageSize={CAMPAIGNS_PAGE_SIZE}
              total={filteredCampaigns.length}
              onPageChange={setPage}
            />
          </div>
        </>
      )}

      {selectedCampaignForAds && (
        <CampaignAdsModal
          campaignId={selectedCampaignForAds.id}
          campaignName={selectedCampaignForAds.name}
          platform={detectCampaignNetwork(selectedCampaignForAds.name, selectedCampaignForAds.platform, selectedCampaignForAds.objective).iconProvider}
          accountName={selectedCampaignForAds.accountName}
          onClose={() => setSelectedCampaignForAds(null)}
        />
      )}
    </div>
  );
}

/** Barras diarias de una sola métrica, con gradiente oro animado y tooltip de lujo al pasar el mouse. */
function DailyBars({ daily, metric, currency }: { daily: DailyItem[]; metric: Metric; currency: string | null }) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 800;
  const H = 220;
  const PAD = { top: 12, right: 8, bottom: 4, left: 8 };
  const max = Math.max(...daily.map((d) => d[metric]), 0);
  const slot = (W - PAD.left - PAD.right) / Math.max(daily.length, 1);
  const barW = Math.max(Math.min(slot - 2, 24), 2); // 2px de separación entre barras
  const plotH = H - PAD.top - PAD.bottom;
  const labelEvery = Math.ceil(daily.length / 8);
  const h = hover !== null ? daily[hover] : null;

  if (max === 0) {
    return <div className="h-[220px] flex items-center justify-center text-xs text-[#667085]">Sin datos en este rango.</div>;
  }

  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-[200px]" preserveAspectRatio="none" role="img"
        aria-label={`${metric} diario`} onMouseLeave={() => setHover(null)}>
        <defs>
          <linearGradient id="goldBarGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#FBBF24" />
            <stop offset="60%" stopColor="#F59E0B" />
            <stop offset="100%" stopColor="#D97706" />
          </linearGradient>
          <linearGradient id="goldBarGradHover" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#FEF08A" />
            <stop offset="50%" stopColor="#FBBF24" />
            <stop offset="100%" stopColor="#F59E0B" />
          </linearGradient>
          <filter id="goldBarGlow" x="-20%" y="-20%" width="140%" height="140%">
            <feDropShadow dx="0" dy="2" stdDeviation="3" floodColor="#F59E0B" floodOpacity="0.4" />
          </filter>
        </defs>
        {[0.25, 0.5, 0.75, 1].map((f) => (
          <line key={f} x1={PAD.left} x2={W - PAD.right} y1={PAD.top + plotH * (1 - f)} y2={PAD.top + plotH * (1 - f)}
            stroke="#F0EFEA" strokeWidth={1} vectorEffect="non-scaling-stroke" />
        ))}
        <line x1={PAD.left} x2={W - PAD.right} y1={PAD.top + plotH} y2={PAD.top + plotH} stroke="#D1CFCA" strokeWidth={1}
          vectorEffect="non-scaling-stroke" />
        {daily.map((d, i) => {
          const bh = (d[metric] / max) * plotH;
          const x = PAD.left + i * slot + (slot - barW) / 2;
          const y = PAD.top + plotH - bh;
          const r = Math.min(4, barW / 2, bh);
          const isHovered = hover === i;
          return (
            <g key={d.date} onMouseEnter={() => setHover(i)}>
              {/* Área de hover más grande que la barra */}
              <rect x={PAD.left + i * slot} y={PAD.top} width={slot} height={plotH} fill="transparent" />
              {bh > 0 && (
                <path
                  d={`M${x},${PAD.top + plotH} V${y + r} Q${x},${y} ${x + r},${y} H${x + barW - r} Q${x + barW},${y} ${x + barW},${y + r} V${PAD.top + plotH} Z`}
                  fill={isHovered ? "url(#goldBarGradHover)" : "url(#goldBarGrad)"}
                  filter={isHovered ? "url(#goldBarGlow)" : undefined}
                  className="transition-all duration-200"
                  opacity={hover === null || isHovered ? 1 : 0.45}
                />
              )}
            </g>
          );
        })}
      </svg>
      {/* Etiquetas de fecha en HTML para que no se deformen con el escalado del SVG */}
      <div className="relative h-4 text-[10px] text-[#667085]">
        {daily.map((d, i) =>
          i % labelEvery === 0 ? (
            <span key={d.date} className="absolute -translate-x-1/2 whitespace-nowrap"
              style={{ left: `${((PAD.left + i * slot + slot / 2) / W) * 100}%` }}>
              {new Date(`${d.date}T00:00:00Z`).toLocaleDateString("es-CO", { day: "numeric", month: "short", timeZone: "UTC" })}
            </span>
          ) : null
        )}
      </div>
      {h && hover !== null && (
        <div
          className="pointer-events-none absolute top-0 -translate-x-1/2 px-3 py-2 rounded-xl bg-[#0B0F19] border border-amber-500/40 text-white text-[11px] shadow-xl whitespace-nowrap z-10 backdrop-blur-md"
          style={{
            left: `${Math.min(84, Math.max(16, ((PAD.left + hover * slot + slot / 2) / W) * 100))}%`,
          }}
        >
          <div className="text-amber-300/80 text-[10px] font-medium uppercase tracking-wider">
            {new Date(`${h.date}T00:00:00Z`).toLocaleDateString("es-CO", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" })}
          </div>
          <div className="font-bold text-amber-400 tabular-nums text-xs mt-0.5">{fmtMetric(metric, h[metric], currency)}</div>
        </div>
      )}
    </div>
  );
}
