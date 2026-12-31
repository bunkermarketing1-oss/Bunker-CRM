"use client";

import { AlertTriangle, Sparkles } from "lucide-react";
import { useClientAiAssistant } from "@/hooks/useClientAiAssistant";
import { AiAssistantForm } from "@/components/clients/AiAssistantForm";

/** Pestaña "Asistente IA" de la ficha del cliente (solo admin). */
export function ClientAiAssistantPanel({ clientId }: { clientId: string }) {
  const { settings, aiConfigured, model, provider, loading, error, save } = useClientAiAssistant(clientId);

  return (
    <section className="p-5 rounded-2xl bg-white border border-[#E8E6DF] shadow-sm space-y-4">
      <div className="space-y-1">
        <h3 className="font-semibold text-sm text-[#1F1E1D] flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-[#D97757]" />
          Asistente de IA (fuera de horario y sin asesores en línea)
        </h3>
        <p className="text-[11px] text-[#716F6A]">
          Contesta automáticamente por <strong>WhatsApp, Instagram, Messenger y SMS</strong> a los leads de esta marca
          cuando escriben fuera del horario de atención o cuando ningún asesor está en turno. Solo usa la base de
          conocimiento cargada abajo y marca cada respuesta como &quot;IA&quot; en la bandeja.
        </p>
      </div>

      {settings && !aiConfigured && (
        <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-800 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 flex-shrink-0" />
          Falta configurar <code className="font-mono font-semibold">AI_API_KEY</code> (OpenAI) o{" "}
          <code className="font-mono font-semibold">GEMINI_API_KEY</code> (Google Gemini) en el servidor. Mientras
          tanto, cuando no haya asesores disponibles se enviará el mensaje de traspaso.
        </div>
      )}

      {loading && !settings && <div className="h-48 rounded-xl bg-[#FAF9F5] animate-pulse" />}
      {error && <p role="alert" className="text-xs text-red-700">{error}</p>}

      {/* La key reinicia el formulario con lo que devolvió el servidor al guardar. */}
      {settings && <AiAssistantForm key={settings.updatedAt ?? "new"} settings={settings} onSave={save} />}
      {settings && aiConfigured && (
        <p className="text-[10px] text-[#82807C]">
          Motor activo: {provider === "gemini" ? "Google Gemini" : "OpenAI"} · {model}
        </p>
      )}
    </section>
  );
}
