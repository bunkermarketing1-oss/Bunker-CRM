"use client";

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import {
  useVoiceDevice,
  type ActiveCallInfo,
  type IncomingCallInfo,
  type VoicePhase,
} from "@/hooks/useVoiceDevice";
import type { InvitedParticipant } from "@/hooks/useCallInviteOptions";
import { CALL_DIRECTION, CALL_STATUS, type CallStatus, type MonitorMode } from "@/lib/constants/voice";

export interface EndedCallSummary {
  id: string;
  status: CallStatus;
  toNumber: string;
  fromNumber: string;
}

type CallLifecycleListener = (event: "started" | "ended", callId: string | null) => void;

export interface VoiceCallContextValue {
  phase: VoicePhase;
  error: string | null;
  active: ActiveCallInfo | null;
  incoming: IncomingCallInfo | null;
  speakerOn: boolean;
  /** Estado real en servidor de la pierna del cliente (`ringing`, `in_progress`, …). */
  activeCallStatus: CallStatus | null;
  /** Indica si la llamada activa soporta invitar un tercer participante en 3 vías. */
  canInvite: boolean;
  /** Pantalla completa estilo iOS/Android visible vs. minimizada al CRM. */
  isExpanded: boolean;
  invitedParticipants: InvitedParticipant[];
  lastEndedCall: EndedCallSummary | null;
  callLead: (leadId: string, label: string) => Promise<void>;
  callTarget: (
    target: { leadId?: string; phone?: string; name?: string; clientId?: string | null },
    label: string
  ) => Promise<void>;
  monitor: (callId: string, mode: MonitorMode, label: string) => Promise<void>;
  acceptIncoming: () => Promise<void>;
  rejectIncoming: () => void;
  hangup: () => void;
  toggleMute: () => void;
  toggleSpeaker: () => Promise<void>;
  sendDigits: (digits: string) => void;
  expand: () => void;
  minimize: () => void;
  addInvitedParticipant: (participant: InvitedParticipant) => void;
  dismissEndedNotice: () => void;
  subscribeCallEvents: (listener: CallLifecycleListener) => () => void;
}

const VoiceCallContext = createContext<VoiceCallContextValue | null>(null);

const CALL_STATUS_POLL_MS = 2_500;

export function VoiceCallProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const listenersRef = useRef<Set<CallLifecycleListener>>(new Set());
  const [isExpanded, setIsExpanded] = useState(false);
  const [activeCallStatus, setActiveCallStatus] = useState<CallStatus | null>(null);
  const [canInvite, setCanInvite] = useState(false);
  const [invitedParticipants, setInvitedParticipants] = useState<InvitedParticipant[]>([]);
  const [lastEndedCall, setLastEndedCall] = useState<EndedCallSummary | null>(null);
  const lastActiveCallIdRef = useRef<string | null>(null);

  const emitEvent = useCallback((event: "started" | "ended", callId: string | null) => {
    listenersRef.current.forEach((fn) => {
      try {
        fn(event, callId);
      } catch {
        // Un listener con error nunca debe interrumpir a los demás.
      }
    });
  }, []);

  const fetchCallMeta = useCallback(async (callId: string) => {
    try {
      const res = await fetch(`/api/voice/calls/${encodeURIComponent(callId)}`, { cache: "no-store" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success || !json.call) return null;
      return json.call as {
        id: string;
        status: CallStatus;
        direction: string;
        fromNumber: string;
        toNumber: string;
        canInvite: boolean;
      };
    } catch {
      return null;
    }
  }, []);

  const device = useVoiceDevice({
    enabled: Boolean(user),
    receiveIncoming: true,
    onCallStarted: () => {
      emitEvent("started", lastActiveCallIdRef.current);
    },
    onCallEnded: (endedCallId) => {
      setIsExpanded(false);
      setActiveCallStatus(null);
      setCanInvite(false);
      setInvitedParticipants([]);
      emitEvent("ended", endedCallId);

      // Consulta el desenlace real tras colgar para mostrar aviso claro si fue no_answer / busy / failed.
      if (endedCallId) {
        const inspect = async () => {
          const meta = await fetchCallMeta(endedCallId);
          if (
            meta &&
            meta.direction === CALL_DIRECTION.OUTBOUND &&
            (meta.status === CALL_STATUS.NO_ANSWER ||
              meta.status === CALL_STATUS.BUSY ||
              meta.status === CALL_STATUS.FAILED)
          ) {
            setLastEndedCall({
              id: meta.id,
              status: meta.status,
              toNumber: meta.toNumber,
              fromNumber: meta.fromNumber,
            });
          }
        };
        setTimeout(inspect, 800);
        setTimeout(inspect, 2600);
      }
    },
  });

  // Al iniciar una llamada o recibir una entrante, abre automáticamente la pantalla nativa completa.
  const activeCallId = device.active?.callId ?? null;
  const hasCallOrIncoming = Boolean(device.active || device.incoming);

  useEffect(() => {
    if (activeCallId && activeCallId !== lastActiveCallIdRef.current) {
      lastActiveCallIdRef.current = activeCallId;
      setInvitedParticipants([]);
      setLastEndedCall(null);
      setIsExpanded(true);
    } else if (device.incoming) {
      setIsExpanded(true);
    } else if (!hasCallOrIncoming) {
      lastActiveCallIdRef.current = null;
      setIsExpanded(false);
    }
  }, [activeCallId, device.incoming, hasCallOrIncoming]);

  // Sondeo ligero del estado real en servidor (`ringing` → `in_progress`) mientras la llamada vive.
  useEffect(() => {
    if (!activeCallId) {
      setActiveCallStatus(null);
      setCanInvite(false);
      return;
    }

    let cancelled = false;
    const poll = async () => {
      const meta = await fetchCallMeta(activeCallId);
      if (cancelled || !meta) return;
      setActiveCallStatus(meta.status);
      setCanInvite(Boolean(meta.canInvite));
    };

    poll();
    const timer = setInterval(poll, CALL_STATUS_POLL_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [activeCallId, fetchCallMeta]);

  const { acceptIncoming: rawAcceptIncoming } = device;
  const expand = useCallback(() => setIsExpanded(true), []);
  const minimize = useCallback(() => setIsExpanded(false), []);
  const dismissEndedNotice = useCallback(() => setLastEndedCall(null), []);
  const acceptIncomingAndExpand = useCallback(async () => {
    setIsExpanded(true);
    await rawAcceptIncoming();
  }, [rawAcceptIncoming]);

  const addInvitedParticipant = useCallback((participant: InvitedParticipant) => {
    setInvitedParticipants((prev) =>
      prev.some((p) => p.participantCallSid === participant.participantCallSid) ? prev : [...prev, participant]
    );
  }, []);

  const subscribeCallEvents = useCallback((listener: CallLifecycleListener) => {
    listenersRef.current.add(listener);
    return () => {
      listenersRef.current.delete(listener);
    };
  }, []);

  const value: VoiceCallContextValue = {
    phase: device.phase,
    error: device.error,
    active: device.active,
    incoming: device.incoming,
    speakerOn: device.speakerOn,
    activeCallStatus,
    canInvite,
    isExpanded,
    invitedParticipants,
    lastEndedCall,
    callLead: device.callLead,
    callTarget: device.callTarget,
    monitor: device.monitor,
    acceptIncoming: acceptIncomingAndExpand,
    rejectIncoming: device.rejectIncoming,
    hangup: device.hangup,
    toggleMute: device.toggleMute,
    toggleSpeaker: device.toggleSpeaker,
    sendDigits: device.sendDigits,
    expand,
    minimize,
    addInvitedParticipant,
    dismissEndedNotice,
    subscribeCallEvents,
  };

  return <VoiceCallContext.Provider value={value}>{children}</VoiceCallContext.Provider>;
}

export function useVoiceCall(): VoiceCallContextValue {
  const ctx = useContext(VoiceCallContext);
  if (!ctx) {
    throw new Error("useVoiceCall debe usarse dentro de VoiceCallProvider");
  }
  return ctx;
}
