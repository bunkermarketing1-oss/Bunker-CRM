"use client";

import React, { useEffect, useRef, useState } from "react";
import { Bell, BellOff, BellRing, CheckCircle2, Loader2, Send, Smartphone } from "lucide-react";
import { usePushNotifications } from "@/hooks/usePushNotifications";

interface PushNotificationToggleProps {
  onOpenInstallGuide?: () => void;
}

/**
 * Botón de campana en la barra superior para activar, probar o desactivar notificaciones Push
 * nativas (iPhone PWA, Android Chrome y escritorio) en segundo plano.
 */
export function PushNotificationToggle({ onOpenInstallGuide }: PushNotificationToggleProps) {
  const push = usePushNotifications();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (!containerRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [open]);

  if (!push.ready) return null;

  const isActive = push.isSubscribed || (push.permission === "granted" && !push.serverConfigured);

  return (
    <div className="relative" ref={containerRef}>
      <button
        type="button"
        onClick={() => {
          push.clearFeedback();
          setOpen((v) => !v);
        }}
        title={isActive ? "Notificaciones push activas" : "Activar notificaciones push en este dispositivo"}
        aria-label="Notificaciones push"
        aria-expanded={open}
        className={`relative w-8 h-8 sm:w-9 sm:h-9 rounded-full border flex items-center justify-center transition-colors cursor-pointer ${
          isActive
            ? "bg-emerald-50 dark:bg-emerald-950/50 border-emerald-200 dark:border-emerald-800/60 text-emerald-700 dark:text-emerald-400"
            : "bg-white dark:bg-[#1A1D24] border-[#E2E5EB] dark:border-[#2A2E37] text-[#667085] hover:bg-[#F8F9FA] dark:hover:bg-[#202530]"
        }`}
      >
        {isActive ? (
          <BellRing className="w-4 h-4" />
        ) : push.permission === "denied" ? (
          <BellOff className="w-4 h-4 text-rose-500" />
        ) : (
          <Bell className="w-4 h-4" />
        )}
        {isActive && (
          <span className="absolute top-1 right-1 w-2 h-2 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-[#121417]" />
        )}
      </button>

      {open && (
        <div className="fixed inset-x-3 top-[4.5rem] sm:absolute sm:inset-x-auto sm:right-0 sm:top-auto sm:mt-2 sm:w-80 bg-white dark:bg-[#121417] border border-[#E2E5EB] dark:border-[#1F242D] rounded-2xl shadow-2xl p-4 z-50 space-y-3 animate-in fade-in slide-in-from-top-2 duration-150">
          <div className="flex items-start gap-2.5">
            <div
              className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                isActive
                  ? "bg-emerald-50 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400"
                  : "bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400"
              }`}
            >
              {isActive ? <BellRing className="w-4 h-4" /> : <Bell className="w-4 h-4" />}
            </div>
            <div className="min-w-0">
              <p className="text-xs font-extrabold text-[#121417] dark:text-white">
                {isActive ? "Notificaciones push activas" : "Notificaciones en tu celular"}
              </p>
              <p className="text-[11px] text-[#667085] dark:text-[#94A3B8] leading-snug mt-0.5">
                {isActive
                  ? "Recibirás avisos nativos al llegar mensajes nuevos o cuando un chat lleve +5 min sin atender."
                  : "Actívalas para que tu celular vibre y avise en segundo plano cuando escriban clientes o salte el relojito de alerta."}
              </p>
            </div>
          </div>

          {push.needsIosPwaInstall ? (
            <div className="p-3 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 text-[11px] text-amber-900 dark:text-amber-200 space-y-2">
              <p className="font-medium leading-relaxed">
                En iPhone las notificaciones push nativas solo se activan abriendo <strong>Bunker App</strong> instalada en tu pantalla de inicio.
              </p>
              {onOpenInstallGuide && (
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    onOpenInstallGuide();
                  }}
                  className="w-full py-2 px-3 rounded-xl bg-[#073B2E] hover:bg-[#094D3C] text-white text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Smartphone className="w-3.5 h-3.5" />
                  <span>Cómo instalar Bunker App</span>
                </button>
              )}
            </div>
          ) : push.permission === "denied" ? (
            <div className="p-3 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/60 text-[11px] text-rose-800 dark:text-rose-200 leading-relaxed">
              Las notificaciones están bloqueadas para este sitio. Habilítalas en los ajustes de tu navegador o celular y recarga la página.
            </div>
          ) : isActive ? (
            <div className="space-y-2">
              <div className="flex items-center gap-1.5 text-[11px] text-emerald-700 dark:text-emerald-400 font-semibold">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span>
                  {push.isSubscribed
                    ? "Conectado en segundo plano (Web Push)"
                    : "Avisos activos con la app abierta"}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={push.busy}
                  onClick={push.sendTestPush}
                  className="flex-1 py-2 px-3 rounded-xl bg-[#073B2E] hover:bg-[#094D3C] text-white text-xs font-bold flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
                >
                  {push.busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
                  <span>Probar aviso</span>
                </button>
                {push.isSubscribed && (
                  <button
                    type="button"
                    disabled={push.busy}
                    onClick={push.disablePush}
                    className="py-2 px-3 rounded-xl bg-[#F3F4F7] dark:bg-[#1E222B] hover:bg-rose-50 dark:hover:bg-rose-950/40 text-[#475467] hover:text-rose-700 text-xs font-bold transition-colors disabled:opacity-50 cursor-pointer"
                  >
                    Desactivar
                  </button>
                )}
              </div>
            </div>
          ) : (
            <button
              type="button"
              disabled={push.busy}
              onClick={push.enablePush}
              className="w-full py-2.5 px-3 rounded-xl bg-[#073B2E] hover:bg-[#094D3C] text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-xs disabled:opacity-50 cursor-pointer"
            >
              {push.busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <BellRing className="w-3.5 h-3.5" />}
              <span>{push.busy ? "Activando..." : "Activar notificaciones push"}</span>
            </button>
          )}

          {push.feedback && (
            <p
              role={push.feedback.ok ? "status" : "alert"}
              className={`text-[11px] font-medium leading-relaxed ${
                push.feedback.ok ? "text-emerald-700 dark:text-emerald-400" : "text-rose-700 dark:text-rose-400"
              }`}
            >
              {push.feedback.text}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
