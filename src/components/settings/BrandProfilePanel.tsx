"use client";

import { useEffect, useState } from "react";
import { Building2, CheckCircle2, RefreshCw, Upload } from "lucide-react";
import Panel from "@/components/ui/Panel";
import { useBrandProfile, type BrandProfile } from "@/hooks/useBrandProfile";
import { resizeImageToLogo } from "@/lib/image-resize";

const FIELD_CLASS =
  "w-full bg-white dark:bg-[#181B22] border border-[#E2E5EB] dark:border-[#242A35] rounded-xl px-3 py-2 text-xs text-[#121417] dark:text-white focus:outline-none focus:border-amber-500 focus:ring-1 focus:ring-amber-500";
const LABEL_CLASS = "block text-xs font-semibold text-[#121417] dark:text-white mb-1";

/** Datos de la marca activa: logo, nombre y contacto. Cada marca tiene los suyos. */
export function BrandProfilePanel({ clientId }: { clientId: string }) {
  const { profile, loading, saving, error, save } = useBrandProfile(clientId);
  const [form, setForm] = useState<BrandProfile>(profile);
  const [message, setMessage] = useState<{ text: string; ok: boolean } | null>(null);

  useEffect(() => {
    setForm(profile);
    setMessage(null);
  }, [profile]);

  const update = (field: keyof BrandProfile, value: string) => setForm((current) => ({ ...current, [field]: value }));

  const handleLogo = async (file: File | undefined) => {
    if (!file) return;
    try {
      update("logoUrl", await resizeImageToLogo(file));
    } catch (err) {
      setMessage({ text: err instanceof Error ? err.message : "No se pudo cargar la imagen.", ok: false });
    }
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (form.name.trim().length < 2) {
      setMessage({ text: "El nombre de la marca es obligatorio.", ok: false });
      return;
    }
    const result = await save(form);
    setMessage(result.success ? { text: "Cambios guardados.", ok: true } : { text: result.error ?? "No se pudo guardar.", ok: false });
  };

  if (loading) {
    return (
      <div className="p-8 text-xs font-semibold text-[#8C929D] flex items-center justify-center gap-2">
        <RefreshCw className="w-4 h-4 animate-spin text-amber-500" />
        <span>Cargando datos de la marca…</span>
      </div>
    );
  }
  if (error) return <p className="p-6 text-xs text-red-700">{error}</p>;

  return (
    <Panel icon={Building2} title="Datos de la marca">
      <form onSubmit={handleSubmit} className="space-y-5 max-w-2xl">
        <div className="flex items-center gap-4">
          {form.logoUrl ? (
            <img src={form.logoUrl} alt="Logo de la marca" className="w-20 h-20 rounded-2xl object-cover border border-[#E2E5EB] bg-white shrink-0" />
          ) : (
            <div className="w-20 h-20 rounded-2xl bg-[#0F172A] text-amber-400 font-bold text-xl flex items-center justify-center shrink-0">
              {form.name ? form.name.slice(0, 2).toUpperCase() : "MA"}
            </div>
          )}
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <label className="px-3.5 py-1.5 rounded-full bg-white dark:bg-[#181B22] border border-[#E2E5EB] dark:border-[#242A35] text-xs font-semibold cursor-pointer inline-flex items-center gap-1.5 hover:bg-[#F3F4F7] dark:hover:bg-[#1E2229] transition-colors">
                <Upload className="w-3.5 h-3.5 text-amber-600" />
                <span>{form.logoUrl ? "Cambiar foto" : "Subir foto o logo"}</span>
                <input type="file" accept="image/*" className="hidden" onChange={(e) => handleLogo(e.target.files?.[0])} />
              </label>
              {form.logoUrl && (
                <button type="button" onClick={() => update("logoUrl", "")} className="text-xs font-semibold text-rose-600 hover:underline cursor-pointer">
                  Quitar
                </button>
              )}
            </div>
            <p className="text-[11px] text-[#8C929D]">Se reduce automáticamente para que la plataforma siga rápida.</p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className={LABEL_CLASS}>Nombre de la marca *</label>
            <input className={FIELD_CLASS} value={form.name} onChange={(e) => update("name", e.target.value)} required />
          </div>
          <div>
            <label className={LABEL_CLASS}>Razón social</label>
            <input className={FIELD_CLASS} value={form.companyName} onChange={(e) => update("companyName", e.target.value)} />
          </div>
          <div>
            <label className={LABEL_CLASS}>Giro del negocio</label>
            <input className={FIELD_CLASS} value={form.industry} onChange={(e) => update("industry", e.target.value)} />
          </div>
          <div>
            <label className={LABEL_CLASS}>Teléfono</label>
            <input className={FIELD_CLASS} value={form.phone} onChange={(e) => update("phone", e.target.value)} placeholder="+1 …" />
          </div>
          <div>
            <label className={LABEL_CLASS}>Correo</label>
            <input type="email" className={FIELD_CLASS} value={form.email} onChange={(e) => update("email", e.target.value)} />
          </div>
          <div>
            <label className={LABEL_CLASS}>Sitio web</label>
            <input className={FIELD_CLASS} value={form.website} onChange={(e) => update("website", e.target.value)} placeholder="https://" />
          </div>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2 rounded-full bg-[#121417] text-white dark:bg-white dark:text-[#121417] text-xs font-bold hover:opacity-90 transition-opacity cursor-pointer disabled:opacity-50"
          >
            {saving ? "Guardando…" : "Guardar cambios"}
          </button>
          {message && (
            <span className={`text-xs font-semibold flex items-center gap-1.5 ${message.ok ? "text-emerald-700" : "text-red-700"}`}>
              {message.ok && <CheckCircle2 className="w-3.5 h-3.5" />}
              {message.text}
            </span>
          )}
        </div>
      </form>
    </Panel>
  );
}
