/* eslint-disable @next/next/no-img-element */
"use client";

import React, { useEffect, useState } from "react";
import {
  Check,
  Compass,
  Copy,
  Download,
  MoreVertical,
  PlusSquare,
  Share,
  Smartphone,
  X,
} from "lucide-react";
import {
  PWA_APP_NAME,
  PWA_ICON_SRC,
  PWA_PLATFORM,
  PWA_PUBLIC_URL,
  type PwaPlatform,
} from "@/lib/constants/pwa";

export interface PwaInstallGuideModalProps {
  isOpen: boolean;
  onClose: () => void;
  platform: PwaPlatform;
  isIosInAppBrowser: boolean;
  canPromptNative: boolean;
  onPromptNativeInstall: () => Promise<"accepted" | "dismissed" | "unavailable">;
}

type GuideTab = typeof PWA_PLATFORM.ANDROID | typeof PWA_PLATFORM.IOS;

/**
 * Guía visual paso a paso para instalar Bunker App en Android y iPhone (iOS),
 * con instalación directa en 1 toque cuando Android/Chrome habilita el prompt nativo.
 */
export function PwaInstallGuideModal({
  isOpen,
  onClose,
  platform,
  isIosInAppBrowser,
  canPromptNative,
  onPromptNativeInstall,
}: PwaInstallGuideModalProps) {
  const [activeTab, setActiveTab] = useState<GuideTab>(
    platform === PWA_PLATFORM.IOS ? PWA_PLATFORM.IOS : PWA_PLATFORM.ANDROID
  );
  const [installing, setInstalling] = useState(false);
  const [installedNow, setInstalledNow] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);

  useEffect(() => {
    if (isOpen) {
      setActiveTab(platform === PWA_PLATFORM.IOS ? PWA_PLATFORM.IOS : PWA_PLATFORM.ANDROID);
      setInstalledNow(false);
    }
  }, [isOpen, platform]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const currentUrl =
    typeof window !== "undefined" && window.location.hostname !== "localhost"
      ? window.location.origin
      : PWA_PUBLIC_URL;

  const handleNativeInstall = async () => {
    setInstalling(true);
    const outcome = await onPromptNativeInstall();
    setInstalling(false);
    if (outcome === "accepted") {
      setInstalledNow(true);
    }
  };

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(currentUrl);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2200);
    } catch {
      // Sin acceso al portapapeles: el usuario igual puede ver la URL escrita.
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/55 backdrop-blur-xs animate-in fade-in duration-150">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Cómo instalar Bunker App"
        className="w-full sm:max-w-lg bg-white dark:bg-[#121417] rounded-t-[28px] sm:rounded-[28px] border border-[#E2E5EB] dark:border-[#1F242D] shadow-2xl overflow-hidden max-h-[90dvh] flex flex-col animate-in slide-in-from-bottom-4 sm:zoom-in-95 duration-200"
      >
        {/* Cabecera con ícono verde esmeralda de Bunker CRM */}
        <div className="p-5 pb-4 bg-gradient-to-br from-[#073B2E] via-[#094737] to-[#04241C] text-white flex items-start justify-between gap-3">
          <div className="flex items-center gap-3.5 min-w-0">
            <img
              src={PWA_ICON_SRC}
              alt={PWA_APP_NAME}
              className="w-14 h-14 rounded-2xl shadow-lg ring-2 ring-white/20 shrink-0"
            />
            <div className="min-w-0">
              <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-white/15 text-emerald-100">
                <Smartphone className="w-3 h-3" />
                App Móvil · Sin tienda
              </span>
              <h2 className="text-lg font-black tracking-tight mt-1 leading-tight">
                Instala {PWA_APP_NAME}
              </h2>
              <p className="text-xs text-emerald-100/85 mt-0.5">
                Ábrela directo desde tu pantalla de inicio en Android o iPhone.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar guía de instalación"
            className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center shrink-0 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Selector de sistema (Android / iPhone) */}
        <div className="px-5 pt-4">
          <div className="grid grid-cols-2 gap-1.5 p-1 rounded-2xl bg-[#F2F4F7] dark:bg-[#1A1D24] border border-[#E2E5EB] dark:border-[#242A35]">
            <button
              type="button"
              onClick={() => setActiveTab(PWA_PLATFORM.ANDROID)}
              className={`py-2 px-3 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                activeTab === PWA_PLATFORM.ANDROID
                  ? "bg-white dark:bg-[#121417] text-[#101828] dark:text-white shadow-xs"
                  : "text-[#667085] dark:text-[#94A3B8] hover:text-[#101828] dark:hover:text-white"
              }`}
            >
              Android (Chrome)
            </button>
            <button
              type="button"
              onClick={() => setActiveTab(PWA_PLATFORM.IOS)}
              className={`py-2 px-3 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                activeTab === PWA_PLATFORM.IOS
                  ? "bg-white dark:bg-[#121417] text-[#101828] dark:text-white shadow-xs"
                  : "text-[#667085] dark:text-[#94A3B8] hover:text-[#101828] dark:hover:text-white"
              }`}
            >
              iPhone / iPad (iOS)
            </button>
          </div>
        </div>

        {/* Contenido scrollable */}
        <div className="p-5 overflow-y-auto space-y-4">
          {installedNow && (
            <div className="p-3.5 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800/60 text-emerald-900 dark:text-emerald-200 text-xs flex items-center gap-2.5 font-semibold">
              <Check className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>¡Listo! {PWA_APP_NAME} se está agregando a tu pantalla de inicio.</span>
            </div>
          )}

          {activeTab === PWA_PLATFORM.ANDROID ? (
            <div className="space-y-3.5">
              {canPromptNative && !installedNow && (
                <button
                  type="button"
                  disabled={installing}
                  onClick={handleNativeInstall}
                  className="w-full py-3 px-4 rounded-2xl bg-[#073B2E] hover:bg-[#094D3C] text-white font-bold text-xs flex items-center justify-center gap-2 shadow-md transition-all active:scale-[0.99] disabled:opacity-60 cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>{installing ? "Abriendo instalador..." : `Instalar ${PWA_APP_NAME} ahora (1 toque)`}</span>
                </button>
              )}

              <ol className="space-y-2.5">
                <StepRow
                  step={1}
                  icon={<Compass className="w-4 h-4 text-[#073B2E] dark:text-emerald-400" />}
                  title="Abre el enlace en Google Chrome"
                  description={`Entra a ${currentUrl.replace(/^https?:\/\//, "")} desde Chrome en tu celular Android.`}
                />
                <StepRow
                  step={2}
                  icon={<MoreVertical className="w-4 h-4 text-[#073B2E] dark:text-emerald-400" />}
                  title="Toca el menú de 3 puntos (⋮)"
                  description="Está en la esquina superior derecha de Chrome (o toca el aviso inferior si aparece)."
                />
                <StepRow
                  step={3}
                  icon={<Download className="w-4 h-4 text-[#073B2E] dark:text-emerald-400" />}
                  title='Pulsa «Instalar aplicación»'
                  description='También puede aparecer como «Agregar a la pantalla principal». Confirma en Instalar.'
                />
              </ol>
            </div>
          ) : (
            <div className="space-y-3.5">
              {isIosInAppBrowser && (
                <div className="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 text-xs text-amber-950 dark:text-amber-200 space-y-2">
                  <p className="font-semibold">
                    Parece que abriste esto desde el navegador interno de una red social o chat. Ábrelo en Safari o Google Chrome en tu iPhone para instalar la app.
                  </p>
                  <button
                    type="button"
                    onClick={handleCopyUrl}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-[#121417] font-bold text-[11px] transition-colors cursor-pointer"
                  >
                    {copiedUrl ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedUrl ? "Enlace copiado" : "Copiar enlace para abrir en Safari o Chrome"}</span>
                  </button>
                </div>
              )}

              <ol className="space-y-2.5">
                <StepRow
                  step={1}
                  icon={<Compass className="w-4 h-4 text-[#073B2E] dark:text-emerald-400" />}
                  title="Abre el enlace en Safari o Google Chrome"
                  description={`Ingresa a ${currentUrl.replace(/^https?:\/\//, "")} desde Safari o Chrome en tu iPhone/iPad.`}
                />
                <StepRow
                  step={2}
                  icon={<Share className="w-4 h-4 text-[#073B2E] dark:text-emerald-400" />}
                  title="Toca el botón Compartir (↑)"
                  description="En Safari está en la barra inferior; en Google Chrome está arriba a la derecha junto a la dirección web."
                />
                <StepRow
                  step={3}
                  icon={<PlusSquare className="w-4 h-4 text-[#073B2E] dark:text-emerald-400" />}
                  title='Toca «Agregar a pantalla de inicio»'
                  description='Desliza hacia abajo en el menú de compartir, selecciónalo y pulsa Agregar arriba a la derecha.'
                />
              </ol>
            </div>
          )}

          {/* Barra útil para copiar enlace (ideal desde computador o para compartir al equipo) */}
          <div className="p-3 rounded-2xl bg-[#F8F9FA] dark:bg-[#1A1D24] border border-[#EAECF0] dark:border-[#242A35] flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[10px] font-semibold uppercase tracking-wider text-[#667085]">
                Enlace de instalación
              </p>
              <p className="text-xs font-bold text-[#101828] dark:text-white truncate">{currentUrl}</p>
            </div>
            <button
              type="button"
              onClick={handleCopyUrl}
              className="px-3 py-1.5 rounded-xl bg-white dark:bg-[#121417] border border-[#E2E5EB] dark:border-[#2A2E37] text-xs font-bold text-[#101828] dark:text-white hover:border-[#073B2E] flex items-center gap-1.5 shrink-0 transition-colors cursor-pointer"
            >
              {copiedUrl ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Copiado</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5 text-[#667085]" />
                  <span>Copiar</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Pie del modal */}
        <div className="p-4 px-5 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:pb-4 border-t border-[#EAECF0] dark:border-[#1F242D] bg-white dark:bg-[#121417] flex items-center justify-between gap-3">
          <p className="text-[11px] text-[#667085] dark:text-[#94A3B8]">
            Verás el ícono verde de <strong>Bunker CRM</strong> junto a tus apps.
          </p>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-[#121417] dark:bg-white text-white dark:text-[#121417] text-xs font-bold shrink-0 cursor-pointer"
          >
            Entendido
          </button>
        </div>
      </div>
    </div>
  );
}

function StepRow({
  step,
  icon,
  title,
  description,
}: {
  step: number;
  icon: React.ReactNode;
  title: string;
  description: string;
}) {
  return (
    <li className="flex items-start gap-3 p-3 rounded-2xl bg-[#F8F9FA] dark:bg-[#1A1D24] border border-[#EAECF0] dark:border-[#242A35]">
      <div className="w-8 h-8 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200/80 dark:border-emerald-800/60 flex items-center justify-center shrink-0 mt-0.5">
        {icon}
      </div>
      <div className="min-w-0">
        <p className="text-xs font-bold text-[#101828] dark:text-white">
          {step}. {title}
        </p>
        <p className="text-[11px] text-[#475467] dark:text-[#94A3B8] mt-0.5 leading-relaxed">
          {description}
        </p>
      </div>
    </li>
  );
}
