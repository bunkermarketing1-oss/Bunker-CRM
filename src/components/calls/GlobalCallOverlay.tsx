"use client";

import React from "react";
import { useVoiceCall } from "@/context/VoiceCallContext";
import { NativeCallScreen } from "./NativeCallScreen";
import { MinimizedCallPill } from "./MinimizedCallPill";

/**
 * Capa global montada en AppShell: muestra la pantalla completa nativa de llamada
 * cuando está expandida o la cápsula flotante cuando el usuario minimiza para usar el CRM.
 */
export function GlobalCallOverlay() {
  const voice = useVoiceCall();

  if (!voice.active && !voice.incoming) return null;

  if (voice.isExpanded) {
    return (
      <NativeCallScreen
        phase={voice.phase}
        active={voice.active}
        incoming={voice.incoming}
        activeCallStatus={voice.activeCallStatus}
        canInvite={voice.canInvite}
        speakerOn={voice.speakerOn}
        invitedParticipants={voice.invitedParticipants}
        onMinimize={voice.minimize}
        onToggleMute={voice.toggleMute}
        onToggleSpeaker={voice.toggleSpeaker}
        onSendDigits={voice.sendDigits}
        onHangup={voice.hangup}
        onAcceptIncoming={voice.acceptIncoming}
        onRejectIncoming={voice.rejectIncoming}
        onInvited={voice.addInvitedParticipant}
      />
    );
  }

  return (
    <MinimizedCallPill
      phase={voice.phase}
      active={voice.active}
      incoming={voice.incoming}
      activeCallStatus={voice.activeCallStatus}
      onExpand={voice.expand}
      onToggleMute={voice.toggleMute}
      onHangup={voice.hangup}
      onAcceptIncoming={voice.acceptIncoming}
    />
  );
}
