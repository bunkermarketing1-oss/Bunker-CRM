"use client";

import { useState } from "react";
import { ImageIcon, Stethoscope, X } from "lucide-react";
import ActionMenu, { type ActionMenuItem } from "@/components/ui/ActionMenu";
import { InstagramDiagnosisCard } from "@/components/integrations/InstagramDiagnosisCard";
import { LeadAvatarsCard } from "@/components/integrations/LeadAvatarsCard";

type Tool = "instagram" | "avatars";

/**
 * Herramientas de una marca agrupadas en un solo menú "⋯": revisar Instagram y traer fotos de perfil. Solo se muestra
 * la herramienta elegida, para no llenar la pantalla de tarjetas y botones que se usan de vez en cuando.
 */
export function BrandConnectionTools({ clientId }: { clientId: string }) {
  const [tool, setTool] = useState<Tool | null>(null);

  const items: ActionMenuItem[] = [
    { key: "instagram", label: "Revisar mensajes de Instagram", icon: Stethoscope, onSelect: () => setTool("instagram") },
    { key: "avatars", label: "Traer fotos de perfil", icon: ImageIcon, onSelect: () => setTool("avatars") },
  ];

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-end gap-2">
        {tool && (
          <button
            type="button"
            onClick={() => setTool(null)}
            className="text-[11px] font-semibold text-[#8C929D] hover:text-[#121417] flex items-center gap-1 cursor-pointer"
          >
            <X className="w-3 h-3" />
            Cerrar
          </button>
        )}
        <span className="text-[11px] font-semibold text-[#8C929D]">Herramientas</span>
        <ActionMenu items={items} title="Herramientas de la marca" />
      </div>

      {tool === "instagram" && <InstagramDiagnosisCard key={`ig-${clientId}`} clientId={clientId} />}
      {tool === "avatars" && <LeadAvatarsCard key={`av-${clientId}`} clientId={clientId} />}
    </div>
  );
}
