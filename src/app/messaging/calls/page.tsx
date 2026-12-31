"use client";

import React, { Suspense, useState, useEffect, useMemo } from "react";
import { useSearchParams } from "next/navigation";
import { Phone, RefreshCw, Building2, Globe } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { CALL_DIRECTION, CALL_STATUS } from "@/lib/constants/voice";
import { useCalls } from "@/hooks/useCalls";
import { useCallableLeads } from "@/hooks/useCallableLeads";
import { usePhoneLines } from "@/hooks/usePhoneLines";
import { useActiveClientId } from "@/hooks/useActiveClientId";
import { useClientOptions } from "@/hooks/useClientOptions";
import { useVoiceDevice } from "@/hooks/useVoiceDevice";
import { PhonePanel } from "@/components/calls/PhonePanel";
import { LiveCallsPanel } from "@/components/calls/LiveCallsPanel";
import { CallHistoryList } from "@/components/calls/CallHistoryList";
import { PhoneLinesPanel } from "@/components/calls/PhoneLinesPanel";

export default function CallsPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-xs text-[#667085]">Cargando central telefónica...</div>}>
      <CallsContent />
    </Suspense>
  );
}

function CallsContent() {
  const { user } = useAuth();
  const isAdmin = user?.role === "ADMIN" && !user?.isClientUser;
  const isSupervisor = isAdmin || Boolean(user?.isClientOwner);
  const searchParams = useSearchParams();
  const urlClientId = searchParams.get("clientId");
  const urlPhone = searchParams.get("phone");
  const urlLeadId = searchParams.get("leadId");
  const urlName = searchParams.get("name");

  // Si en la URL viene clientId, se inicializa con ese o con "all"
  const [pickedClientId, setSelectedClientId] = useState<string>(urlClientId || "all");
  const clientOptions = useClientOptions();
  const activeClientId = useActiveClientId();
  // Con marca activa manda ella; el estado solo sirve en la vista de agencia.
  const selectedClientId = activeClientId ?? pickedClientId;

  useEffect(() => {
    if (urlClientId) {
      setSelectedClientId(urlClientId);
    }
  }, [urlClientId]);

  const activeClient = selectedClientId && selectedClientId !== "all" ? clientOptions.find((c) => c.id === selectedClientId) : null;

  // Teléfono del navegador
  const device = useVoiceDevice({
    onCallStarted: () => {
      refreshCalls();
    },
    onCallEnded: () => {
      refreshCalls();
      // Refrescos desfasados para atrapar el webhook de duración y grabación de Twilio
      setTimeout(refreshCalls, 1500);
      setTimeout(refreshCalls, 3500);
    },
    receiveIncoming: true,
  });

  const { calls, liveCalls, loading: callsLoading, refresh: refreshCalls } = useCalls(
    selectedClientId,
    Boolean(device.active)
  );
  const [lastOutboundCallId, setLastOutboundCallId] = useState<string | null>(null);
  const [dismissedNoticeId, setDismissedNoticeId] = useState<string | null>(null);

  useEffect(() => {
    if (device.active?.callId && !device.active.monitorMode && device.active.direction === CALL_DIRECTION.OUTBOUND) {
      setLastOutboundCallId(device.active.callId);
      setDismissedNoticeId(null);
    }
  }, [device.active]);

  const activeCallStatus = useMemo(() => {
    const id = device.active?.callId;
    if (!id) return null;
    const match = liveCalls.find((c) => c.id === id) ?? calls.find((c) => c.id === id);
    return match?.status ?? null;
  }, [device.active?.callId, liveCalls, calls]);

  const outcomeNotice = useMemo(() => {
    if (device.active || !lastOutboundCallId || lastOutboundCallId === dismissedNoticeId) return null;
    const lastCall = calls.find((c) => c.id === lastOutboundCallId);
    if (!lastCall) return null;

    if (lastCall.status === CALL_STATUS.NO_ANSWER) {
      const isInternationalFromUs = lastCall.fromNumber.startsWith("+1") && !lastCall.toNumber.startsWith("+1");
      return isInternationalFromUs
        ? `Sin respuesta en ${lastCall.toNumber}. Posiblemente no contestaron o la operadora / filtro antispam del celular bloqueó la llamada desde tu línea de EE. UU. (+1). Revisa «Silenciar desconocidos» en ese teléfono o intenta con otra línea.`
        : `Sin respuesta en ${lastCall.toNumber}. El destinatario no contestó antes de cortar el timbrado.`;
    }
    if (lastCall.status === CALL_STATUS.BUSY) {
      return `La línea ${lastCall.toNumber} está ocupada. Intenta llamar de nuevo en unos minutos.`;
    }
    if (lastCall.status === CALL_STATUS.FAILED) {
      return `La operadora no pudo conectar con ${lastCall.toNumber}. Revisa el prefijo internacional y los permisos de voz en Twilio.`;
    }
    return null;
  }, [device.active, lastOutboundCallId, dismissedNoticeId, calls]);

  const leads = useCallableLeads(selectedClientId);
  const { lines, create: createLine, update: updateLine } = usePhoneLines(isAdmin);

  const canJoin = device.phase === "ready" && !device.active;

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[#EAECF0]">
        <div>
          <div className="flex items-center gap-2 mb-1.5 flex-wrap">
            <span className="text-[11px] font-semibold text-amber-700 bg-amber-50 px-2.5 py-0.5 rounded-md border border-amber-200">
              Telefonía VoIP
            </span>
            {activeClient ? (
              <span className="text-[11px] font-semibold text-[#101828] bg-[#F8F9FA] px-2.5 py-0.5 rounded-md border border-[#EAECF0] flex items-center gap-1.5">
                <Building2 className="w-3.5 h-3.5 text-amber-600" />
                Filtrando por: <strong>{activeClient.name}</strong>
              </span>
            ) : (
              <span className="text-[11px] font-semibold text-[#344054] bg-[#F8F9FA] px-2.5 py-0.5 rounded-md border border-[#EAECF0] flex items-center gap-1.5">
                <Globe className="w-3.5 h-3.5 text-blue-600" />
                Todas las Llamadas (Global)
              </span>
            )}
          </div>
          <h1 className="text-2xl font-bold text-[#101828] tracking-tight flex items-center gap-2.5">
            <Phone className="w-6 h-6 text-amber-500 shrink-0" />
            <span>Central Telefónica & Marcación</span>
          </h1>
        </div>

        {/* Controles del encabezado: Selector de Marca + Botón de Actualizar */}
        <div className="flex items-center gap-2.5 self-start sm:self-auto flex-wrap">
          {isAdmin && clientOptions.length > 1 && (
            <div className="flex items-center gap-1.5 bg-white border border-[#EAECF0] rounded-xl px-3 py-2 shadow-2xs">
              <Building2 className="w-4 h-4 text-amber-600 flex-shrink-0" />
              <select
                value={selectedClientId}
                onChange={(e) => setSelectedClientId(e.target.value)}
                className="text-xs font-semibold text-[#101828] bg-transparent border-none focus:outline-none cursor-pointer"
                title="Filtrar llamadas por marca"
              >
                <option value="all">Todas las marcas (Global)</option>
                {clientOptions.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <button
            onClick={refreshCalls}
            className="px-3 py-2 rounded-xl bg-white border border-[#EAECF0] text-[#344054] hover:text-[#101828] hover:border-[#D0D5DD] text-xs font-semibold transition-colors shadow-2xs flex items-center gap-2 cursor-pointer active:scale-95"
            title="Actualizar llamadas en tiempo real"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${callsLoading ? "animate-spin text-amber-500" : "text-[#667085]"}`} />
            <span>Actualizar</span>
          </button>
        </div>
      </div>

      {/* Grid Principal: Marcador + Supervisión en vivo + Historial + Líneas */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Columna Izquierda: Teléfono y Llamadas en Vivo (5 cols) */}
        <div className="lg:col-span-5 space-y-6">
          <PhonePanel
            phase={device.phase}
            error={device.error}
            active={device.active}
            activeCallStatus={activeCallStatus}
            outcomeNotice={outcomeNotice}
            onDismissNotice={() => setDismissedNoticeId(lastOutboundCallId)}
            incoming={device.incoming}
            leads={leads}
            initialPhone={urlPhone}
            initialLeadId={urlLeadId}
            initialName={urlName}
            onCall={(leadId, label) => device.callLead(leadId, label)}
            onCallDirect={(target, label) =>
              device.callTarget(
                {
                  ...target,
                  clientId: selectedClientId !== "all" ? selectedClientId : undefined,
                },
                label
              )
            }
            onHangup={() => device.hangup()}
            onToggleMute={() => device.toggleMute()}
            onSendDigits={(digits) => device.sendDigits(digits)}
            onAccept={() => device.acceptIncoming()}
            onReject={() => device.rejectIncoming()}
          />

          {/* Panel de Supervisión en Vivo (solo Admin o Dueño de Cliente; un asesor no puede monitorear) */}
          {isSupervisor && (
            <LiveCallsPanel
              calls={liveCalls}
              canJoin={canJoin}
              onMonitor={(callId, mode, label) => device.monitor(callId, mode, label)}
            />
          )}
        </div>

        {/* Columna Derecha: Historial de Llamadas y Configuración de Líneas (7 cols) */}
        <div className="lg:col-span-7 space-y-6">
          <CallHistoryList calls={calls} loading={callsLoading} />

          {isAdmin && (
            <PhoneLinesPanel
              lines={lines}
              clients={clientOptions}
              onCreate={createLine}
              onUpdate={updateLine}
            />
          )}
        </div>
      </div>
    </div>
  );
}
