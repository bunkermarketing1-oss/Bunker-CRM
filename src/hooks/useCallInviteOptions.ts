"use client";

import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { useActiveClientId } from "@/hooks/useActiveClientId";

export interface InviteTeamMember {
  id: string;
  name: string;
  email: string;
  role: string;
  clientName: string | null;
}

export interface InviteContactLead {
  id: string;
  name: string;
  phone: string;
  companyName: string | null;
}

export interface InvitedParticipant {
  participantCallSid: string;
  label: string;
  detail: string | null;
  kind: "team" | "contact";
}

export interface InvitePayload {
  userId?: string;
  leadId?: string;
  phone?: string;
  name?: string;
}

/**
 * Carga administradores/asesores y contactos con teléfono respetando la marca activa
 * y envía invitaciones en 3 vías vía `POST /api/voice/calls/[id]/invite`.
 */
export function useCallInviteOptions(isOpen: boolean) {
  const { user } = useAuth();
  const activeClientId = useActiveClientId();
  const [teamMembers, setTeamMembers] = useState<InviteTeamMember[]>([]);
  const [leads, setLeads] = useState<InviteContactLead[]>([]);
  const [loading, setLoading] = useState(false);
  const [invitingKey, setInvitingKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen || !user) return;
    let cancelled = false;
    setLoading(true);
    setError(null);

    const clientQuery = !user.isClientUser && activeClientId ? `?clientId=${encodeURIComponent(activeClientId)}` : "";
    const leadsQuery = !user.isClientUser && activeClientId
      ? `?hasPhone=true&clientId=${encodeURIComponent(activeClientId)}`
      : "?hasPhone=true";

    Promise.all([
      fetch(`/api/users${clientQuery}`, { cache: "no-store" })
        .then((r) => r.json())
        .catch(() => ({ success: false })),
      fetch(`/api/leads${leadsQuery}`, { cache: "no-store" })
        .then((r) => r.json())
        .catch(() => ({ success: false })),
    ])
      .then(([usersJson, leadsJson]) => {
        if (cancelled) return;
        if (usersJson?.success && Array.isArray(usersJson.users)) {
          const filtered = usersJson.users
            .filter((u: { id: string; isActive?: boolean }) => u.id !== user.id && u.isActive !== false)
            .map((u: { id: string; name: string; email: string; role: string; client?: { name?: string } | null }) => ({
              id: u.id,
              name: u.name,
              email: u.email,
              role: u.role,
              clientName: u.client?.name ?? null,
            }));
          setTeamMembers(filtered);
        }
        if (leadsJson?.success && Array.isArray(leadsJson.leads)) {
          const validLeads = leadsJson.leads
            .filter((l: { normalizedPhone?: string | null; phone?: string | null }) => Boolean(l.normalizedPhone || l.phone))
            .map((l: { id: string; name: string; normalizedPhone?: string | null; phone?: string | null; companyName?: string | null }) => ({
              id: l.id,
              name: l.name,
              phone: l.normalizedPhone || l.phone || "",
              companyName: l.companyName ?? null,
            }));
          setLeads(validLeads);
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, user, activeClientId]);

  const invite = useCallback(
    async (
      callId: string,
      payload: InvitePayload,
      key: string
    ): Promise<{ ok: boolean; participant?: InvitedParticipant; error?: string }> => {
      setInvitingKey(key);
      setError(null);
      try {
        const res = await fetch(`/api/voice/calls/${encodeURIComponent(callId)}/invite`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        const json = await res.json().catch(() => ({}));
        if (!res.ok || !json.success) {
          const msg = json.error || "No se pudo invitar a la llamada.";
          setError(msg);
          return { ok: false, error: msg };
        }
        return { ok: true, participant: json.participant as InvitedParticipant };
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Error de red al invitar.";
        setError(msg);
        return { ok: false, error: msg };
      } finally {
        setInvitingKey(null);
      }
    },
    []
  );

  const clearError = useCallback(() => setError(null), []);

  return { teamMembers, leads, loading, invitingKey, error, clearError, invite };
}
