"use client";

import { useCallback, useEffect, useState } from "react";
import {
  showLocalDeviceNotification,
  urlBase64ToUint8Array,
} from "@/lib/push-payload";

interface NavigatorWithStandalone extends Navigator {
  standalone?: boolean;
}

export interface UsePushNotificationsResult {
  ready: boolean;
  supported: boolean;
  permission: NotificationPermission;
  isSubscribed: boolean;
  serverConfigured: boolean;
  /** `true` en iPhone/iPad abierto en navegador normal: iOS exige abrir desde la PWA instalada en inicio. */
  needsIosPwaInstall: boolean;
  busy: boolean;
  feedback: { ok: boolean; text: string } | null;
  enablePush: () => Promise<boolean>;
  disablePush: () => Promise<void>;
  sendTestPush: () => Promise<void>;
  clearFeedback: () => void;
}

function detectIosBrowserOutsidePwa(): boolean {
  if (typeof window === "undefined" || typeof navigator === "undefined") return false;
  const ua = navigator.userAgent || "";
  const isIpadDesktop =
    navigator.platform === "MacIntel" && typeof navigator.maxTouchPoints === "number" && navigator.maxTouchPoints > 1;
  const isIos = /iPhone|iPad|iPod/i.test(ua) || isIpadDesktop;
  if (!isIos) return false;

  const nav = navigator as NavigatorWithStandalone;
  const isStandalone =
    nav.standalone === true ||
    (typeof window.matchMedia === "function" && window.matchMedia("(display-mode: standalone)").matches);
  return !isStandalone;
}

/**
 * Gestiona permisos de notificación y suscripción Web Push (VAPID) del dispositivo actual
 * para recibir avisos nativos en iPhone PWA (iOS 16.4+), Android y escritorio.
 */
export function usePushNotifications(): UsePushNotificationsResult {
  const [ready, setReady] = useState(false);
  const [supported, setSupported] = useState(false);
  const [permission, setPermission] = useState<NotificationPermission>("default");
  const [isSubscribed, setIsSubscribed] = useState(false);
  const [serverConfigured, setServerConfigured] = useState(false);
  const [vapidPublicKey, setVapidPublicKey] = useState<string | null>(null);
  const [needsIosPwaInstall, setNeedsIosPwaInstall] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    let cancelled = false;
    const iosNeedsPwa = detectIosBrowserOutsidePwa();
    const hasNotificationApi = typeof window !== "undefined" && "Notification" in window;
    const hasSwAndPush = typeof navigator !== "undefined" && "serviceWorker" in navigator && "PushManager" in window;

    setNeedsIosPwaInstall(iosNeedsPwa);
    setSupported(hasNotificationApi);
    if (hasNotificationApi) {
      setPermission(Notification.permission);
    }

    const init = async () => {
      try {
        const res = await fetch("/api/push/subscribe", { cache: "no-store" });
        const json = await res.json().catch(() => ({}));
        if (!cancelled && json.success) {
          setServerConfigured(Boolean(json.configured));
          setVapidPublicKey(json.vapidPublicKey ?? process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? null);
        }
      } catch {
        // No crítico al montar
      }

      if (hasSwAndPush) {
        try {
          const reg = await navigator.serviceWorker.getRegistration();
          const sub = reg ? await reg.pushManager.getSubscription() : null;
          if (!cancelled) {
            setIsSubscribed(Boolean(sub));
          }
        } catch {
          // Ignorar si el SW aún no está registrado
        }
      }

      if (!cancelled) setReady(true);
    };

    init();
    return () => {
      cancelled = true;
    };
  }, []);

  const clearFeedback = useCallback(() => setFeedback(null), []);

  const enablePush = useCallback(async (): Promise<boolean> => {
    setFeedback(null);
    if (needsIosPwaInstall) {
      setFeedback({
        ok: false,
        text: "En iPhone debes instalar primero Bunker App en tu pantalla de inicio y abrirla desde ahí para activar notificaciones push.",
      });
      return false;
    }

    if (typeof window === "undefined" || !("Notification" in window)) {
      setFeedback({ ok: false, text: "Este navegador no soporta notificaciones nativas." });
      return false;
    }

    setBusy(true);
    try {
      const perm = await Notification.requestPermission();
      setPermission(perm);
      if (perm !== "granted") {
        setFeedback({
          ok: false,
          text:
            perm === "denied"
              ? "Las notificaciones están bloqueadas en los ajustes del navegador o celular. Permítelas para bunkervip.com."
              : "No se otorgó permiso para mostrar notificaciones.",
        });
        return false;
      }

      const publicKey = vapidPublicKey || process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || null;
      if ("serviceWorker" in navigator && "PushManager" in window && publicKey) {
        const reg =
          (await navigator.serviceWorker.getRegistration()) ||
          (await navigator.serviceWorker.register("/sw.js"));
        await navigator.serviceWorker.ready;

        let sub = await reg.pushManager.getSubscription();
        if (!sub) {
          const appServerKey = urlBase64ToUint8Array(publicKey);
          sub = await reg.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: appServerKey.buffer as ArrayBuffer,
          });
        }

        const subJson = sub.toJSON();
        if (!subJson.endpoint || !subJson.keys?.p256dh || !subJson.keys?.auth) {
          throw new Error("El navegador devolvió una suscripción push incompleta.");
        }

        const saveRes = await fetch("/api/push/subscribe", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            endpoint: subJson.endpoint,
            keys: { p256dh: subJson.keys.p256dh, auth: subJson.keys.auth },
            sendWelcomePush: true,
          }),
        });
        const saveData = await saveRes.json().catch(() => ({}));
        if (!saveRes.ok || !saveData.success) {
          throw new Error(saveData.error || "No se pudo registrar este dispositivo en el servidor.");
        }

        setIsSubscribed(true);
        setFeedback({
          ok: true,
          text: "¡Notificaciones push activadas! Ya recibirás avisos nativos aunque cierres la app.",
        });
        return true;
      }

      // Permiso concedido, pero faltan claves VAPID en Dokploy: igual funcionan avisos locales con la app abierta.
      await showLocalDeviceNotification({
        title: "Bunker App · Avisos activos",
        body: "Recibirás notificaciones mientras la app esté abierta. Falta configurar VAPID en el servidor para avisos con pantalla bloqueada.",
        url: "/inbox",
        tag: "bunker-local-welcome",
      });
      setFeedback({
        ok: true,
        text: serverConfigured
          ? "Avisos locales activados en este navegador."
          : "Avisos locales activados. Agrega las claves VAPID en Dokploy para recibir push con la app en segundo plano.",
      });
      return true;
    } catch (err) {
      setFeedback({
        ok: false,
        text: err instanceof Error ? err.message : "No se pudieron activar las notificaciones.",
      });
      return false;
    } finally {
      setBusy(false);
    }
  }, [needsIosPwaInstall, vapidPublicKey, serverConfigured]);

  const disablePush = useCallback(async () => {
    setBusy(true);
    setFeedback(null);
    try {
      if ("serviceWorker" in navigator) {
        const reg = await navigator.serviceWorker.getRegistration();
        const sub = reg ? await reg.pushManager.getSubscription() : null;
        if (sub) {
          const endpoint = sub.endpoint;
          await sub.unsubscribe().catch(() => {});
          await fetch("/api/push/subscribe", {
            method: "DELETE",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ endpoint }),
          }).catch(() => {});
        }
      }
      setIsSubscribed(false);
      setFeedback({ ok: true, text: "Notificaciones push desactivadas en este dispositivo." });
    } finally {
      setBusy(false);
    }
  }, []);

  const sendTestPush = useCallback(async () => {
    setBusy(true);
    setFeedback(null);
    try {
      if (isSubscribed && serverConfigured) {
        const res = await fetch("/api/push/test", { method: "POST" });
        const json = await res.json().catch(() => ({}));
        if (!res.ok || !json.success) {
          setFeedback({ ok: false, text: json.error || "No se pudo enviar la prueba push." });
          return;
        }
        setFeedback({ ok: true, text: "Notificación push de prueba enviada a tu dispositivo." });
        return;
      }

      const shown = await showLocalDeviceNotification({
        title: "Bunker App · Prueba de alerta",
        body: "Así se verán tus alertas nativas de mensajes nuevos y chats sin atender.",
        url: "/inbox",
        tag: "bunker-local-test",
      });
      setFeedback(
        shown
          ? { ok: true, text: "Alerta local enviada en este dispositivo." }
          : { ok: false, text: "Activa primero el permiso de notificaciones." }
      );
    } finally {
      setBusy(false);
    }
  }, [isSubscribed, serverConfigured]);

  return {
    ready,
    supported,
    permission,
    isSubscribed,
    serverConfigured,
    needsIosPwaInstall,
    busy,
    feedback,
    enablePush,
    disablePush,
    sendTestPush,
    clearFeedback,
  };
}
