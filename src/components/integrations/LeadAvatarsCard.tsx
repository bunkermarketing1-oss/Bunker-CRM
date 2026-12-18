"use client";

import { ImageIcon, RefreshCw } from "lucide-react";
import { useLeadAvatars } from "@/hooks/useLeadAvatars";

/** Trae de Meta las fotos de perfil de los contactos de la marca y explica con franqueza si Meta no las entrega. */
export function LeadAvatarsCard({ clientId }: { clientId: string }) {
  const { summary, loading, error, run } = useLeadAvatars(clientId);

  return (
    <div className="p-4 rounded-2xl border border-[#E8E6DF] bg-white space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-bold text-[#121417] flex items-center gap-2">
          <ImageIcon className="w-4 h-4 text-amber-600" />
          Fotos de perfil de los contactos
        </p>
        <button
          type="button"
          onClick={run}
          disabled={loading}
          className="px-3 py-1.5 rounded-full bg-[#121417] text-white text-xs font-semibold flex items-center gap-1.5 hover:bg-black transition-colors cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
          {loading ? `Trayendo fotos… (${summary?.updated ?? 0})` : "Traer fotos"}
        </button>
      </div>

      {error && <p className="text-xs text-red-700">{error}</p>}

      {summary && (
        <div className="space-y-1.5 text-[11px] text-[#667085]">
          <p>
            Revisados: <b>{summary.checked}</b> · Fotos nuevas: <b className="text-emerald-700">{summary.updated}</b> · Sin foto en Meta:{" "}
            <b>{summary.withoutPhoto}</b> · Con error: <b className={summary.failed ? "text-red-700" : ""}>{summary.failed}</b>
          </p>
          {summary.remaining > 0 && <p>Quedan {summary.remaining} contactos sin foto: vuelve a pulsar para seguir.</p>}
          {summary.checked > 0 && summary.updated === 0 && summary.firstError && (
            <p className="text-amber-800 bg-amber-50 border border-amber-100 rounded-xl px-3 py-2">
              {/Advanced Access|does not have role/i.test(summary.firstError)
                ? "Meta solo entrega la foto de quienes tienen un rol en la app, hasta que apruebe el acceso avanzado a mensajes de Instagram (instagram_manage_messages). Cuando lo apruebe, vuelve a pulsar «Traer fotos». Los contactos de WhatsApp nunca traen foto."
                : `Meta no entregó ninguna foto: "${summary.firstError}". Posiblemente hay que reconectar Meta en Conexiones.`}
            </p>
          )}
          {summary.checked > 0 && summary.updated === 0 && !summary.firstError && summary.withoutPhoto > 0 && (
            <p className="text-amber-800 bg-amber-50 border border-amber-100 rounded-xl px-3 py-2">
              Meta respondió pero sin foto de estas personas. Posiblemente tienen la foto privada o Meta aún no comparte los
              perfiles con esta app.
            </p>
          )}
          {summary.checked === 0 && <p>Todos los contactos de Instagram y Messenger de esta marca ya tienen foto.</p>}
        </div>
      )}
    </div>
  );
}
