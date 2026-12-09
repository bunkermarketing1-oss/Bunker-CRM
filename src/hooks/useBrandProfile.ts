"use client";

import { useCallback, useEffect, useState } from "react";
import { emitClientsUpdated } from "@/hooks/useClientOptions";

export interface BrandProfile {
  name: string;
  companyName: string;
  industry: string;
  email: string;
  phone: string;
  website: string;
  logoUrl: string;
}

const EMPTY_PROFILE: BrandProfile = { name: "", companyName: "", industry: "", email: "", phone: "", website: "", logoUrl: "" };

/** Datos editables de una marca (nombre, logo, contacto). Guardar avisa al resto de la app para que muestre el cambio. */
export function useBrandProfile(clientId: string) {
  const [profile, setProfile] = useState<BrandProfile>(EMPTY_PROFILE);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    // Al cambiar de marca no debe quedar ni un instante el formulario de la anterior.
    setProfile(EMPTY_PROFILE);
    setLoading(true);
    setError(null);
    fetch(`/api/clients/${clientId}`)
      .then((res) => res.json())
      .then((json) => {
        if (cancelled) return;
        if (!json.success) {
          setError(json.error || "No se pudo cargar la información de la marca.");
          return;
        }
        const client = json.client;
        setProfile({
          name: client.name || "",
          companyName: client.companyName || "",
          industry: client.industry || "",
          email: client.email || "",
          phone: client.phone || "",
          website: client.website || "",
          logoUrl: client.logoUrl || "",
        });
      })
      .catch(() => !cancelled && setError("No se pudo cargar la información de la marca."))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [clientId]);

  const save = useCallback(
    async (next: BrandProfile): Promise<{ success: boolean; error?: string }> => {
      setSaving(true);
      try {
        const res = await fetch(`/api/clients/${clientId}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...next, logoUrl: next.logoUrl || null }),
        });
        const json = await res.json();
        if (!json.success) return { success: false, error: json.error || "No se pudieron guardar los cambios." };
        setProfile(next);
        emitClientsUpdated();
        return { success: true };
      } catch {
        return { success: false, error: "No se pudieron guardar los cambios. Revisa tu conexión." };
      } finally {
        setSaving(false);
      }
    },
    [clientId]
  );

  return { profile, loading, saving, error, save };
}
