"use client";

import { useState } from "react";
import { ImageIcon, Stethoscope, X } from "lucide-react";
import ActionMenu, { type ActionMenuItem } from "@/components/ui/ActionMenu";
import { InstagramDiagnosisCard } from "@/components/integrations/InstagramDiagnosisCard";
import { LeadAvatarsCard } from "@/components/integrations/LeadAvatarsCard";

type Tool = "instagram" | "avatars";

/** Herramienta abierta de la marca. El menú va en la barra de acciones y el resultado debajo, por eso el estado se comparte. */
export function useBrandTool() {
  const [tool, setTool] = useState<Tool | null>(null);
  return { tool, setTool };
}

type BrandToolState = ReturnType<typeof useBrandTool>;

/** Menú "⋯" con las herramientas de la marca: revisar Instagram y traer fotos de perfil. */
export function BrandToolsMenu({ state }: { state: BrandToolState }) {
  const { tool, setTool } = state;
  const items: ActionMenuItem[] = [
    { key: "instagram", label: "Revisar mensajes de Instagram", icon: Stethoscope, onSelect: () => setTool("instagram") },
    { key: "avatars", label: "Traer fotos de perfil", icon: ImageIcon, onSelect: () => setTool("avatars") },
  ];

  return (
    <div className="flex items-center gap-2">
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
  );
}

/** Resultado de la herramienta elegida. Solo se muestra esa, para no llenar la pantalla de tarjetas. */
export function BrandToolPanel({ clientId, state }: { clientId: string; state: BrandToolState }) {
  if (state.tool === "instagram") return <InstagramDiagnosisCard key={`ig-${clientId}`} clientId={clientId} />;
  if (state.tool === "avatars") return <LeadAvatarsCard key={`av-${clientId}`} clientId={clientId} />;
  return null;
}
