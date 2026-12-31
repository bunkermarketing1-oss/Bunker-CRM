"use client";

import { useState } from "react";
import { AlertTriangle, Check, ChevronDown, Loader2, MessageCircle, Search } from "lucide-react";
import { useWhatsAppLineStatus } from "@/hooks/useWhatsAppLineStatus";
import type { WhatsAppLine, WhatsAppLinesResult } from "@/types/integrations";

/** Línea de WhatsApp ya vinculada, tal como la lista el modal. */
export interface LinkedWhatsAppLine {
  id: string;
  accountName: string;
  externalId: string | null;
  clientId: string | null;
  client?: { name: string } | null;
}

interface WhatsAppLinesPanelProps {
  lines: LinkedWhatsAppLine[];
  /** Marca a la que se vincula (null = portafolio de la agencia). */
  brandName: string | null;
  hasSavedToken: boolean;
  token: string;
  onTokenChange: (value: string) => void;
  onSearch: () => void;
  searching: boolean;
  searchResult: WhatsAppLinesResult | null;
  searchError: string | null;
  targetClientId: string;
  onLinkFound: (line: WhatsAppLine) => void;
  linkingId: string | null;
  manualId: string;
  onManualIdChange: (value: string) => void;
  onManualSubmit: () => void;
  manualSubmitting: boolean;
  onUnlink: (id: string, name: string) => void;
  unlinkingId: string | null;
  webhookUrl: string;
  verifyToken: string;
}

const QUALITY_LABEL: Record<string, { label: string; className: string }> = {
  GREEN: { label: "Calidad alta", className: "text-emerald-700" },
  YELLOW: { label: "Calidad media", className: "text-amber-700" },
  RED: { label: "Calidad baja", className: "text-rose-700" },
};

function CopyButton({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={() => {
        navigator.clipboard.writeText(value);
        setCopied(true);
        setTimeout(() => setCopied(false), 1800);
      }}
      className="px-2.5 py-1 rounded-lg bg-white hover:bg-slate-50 border border-slate-200 text-[11px] font-semibold text-slate-700 cursor-pointer"
    >
      {copied ? "Copiado" : label}
    </button>
  );
}

/** Pestaña de WhatsApp: números conectados con su estado real en Meta y un flujo guiado para conectar otro. */
export function WhatsAppLinesPanel(props: WhatsAppLinesPanelProps) {
  const checks = useWhatsAppLineStatus(props.lines.map((l) => l.id));
  const [connectOpen, setConnectOpen] = useState(props.lines.length === 0);
  const canSearch = !props.searching && (props.token.trim().length > 0 || props.hasSavedToken);
  const scope = props.brandName ? `de ${props.brandName}` : "de la agencia";

  return (
    <div className="space-y-5">
      <div>
        <h3 className="text-sm font-semibold text-slate-900">WhatsApp Business</h3>
        <p className="text-xs text-slate-500 mt-0.5">
          Recibe y responde mensajes desde la Bandeja de Entrada. Cada número pertenece a una sola marca.
        </p>
      </div>

      {/* Números conectados */}
      <section className="space-y-2">
        <div className="flex items-center justify-between">
          <h4 className="text-xs font-semibold text-slate-700">Números conectados {scope}</h4>
          <span className="text-[11px] text-slate-400">{props.lines.length}</span>
        </div>

        {props.lines.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-200 bg-slate-50/60 px-4 py-6 text-center">
            <p className="text-xs font-medium text-slate-700">Aún no hay números conectados</p>
            <p className="text-[11px] text-slate-500 mt-1">Conecta el primero con los pasos de abajo.</p>
          </div>
        ) : (
          props.lines.map((line) => {
            const check = checks[line.id];
            const status = check?.state === "done" ? check.status : null;
            const problem = check?.state === "failed" ? check.error : status && !status.ok ? status.error : null;
            const quality = status?.qualityRating ? QUALITY_LABEL[status.qualityRating] : null;
            return (
              <div key={line.id} className="rounded-2xl border border-slate-200 bg-white px-4 py-3.5 shadow-2xs">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-[#25D366] flex items-center justify-center shrink-0">
                    <MessageCircle className="w-4 h-4 text-white" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-slate-900 truncate">{status?.displayPhone || line.accountName}</p>
                    <p className="text-[11px] text-slate-500 truncate">
                      {Array.from(new Set([status?.verifiedName, line.client?.name].filter(Boolean))).join(" · ") || "Línea de WhatsApp Business"}
                    </p>
                  </div>

                  {!check || check.state === "checking" ? (
                    <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-500">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      Verificando con Meta
                    </span>
                  ) : problem ? (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-700 bg-rose-50 border border-rose-200 px-2.5 py-1 rounded-full">
                      <AlertTriangle className="w-3 h-3" />
                      Revisar
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-full">
                      <Check className="w-3 h-3" />
                      Conectado
                    </span>
                  )}
                </div>

                {problem && <p className="mt-2.5 rounded-xl bg-rose-50 border border-rose-100 px-3 py-2 text-[11px] leading-relaxed text-rose-800">{problem}</p>}

                {!problem && status?.warnings && status.warnings.length > 0 && (
                  <div className="mt-2.5 rounded-xl bg-amber-50 border border-amber-200/80 px-3 py-2 text-[11px] leading-relaxed text-amber-900 space-y-1">
                    {status.warnings.map((w, i) => (
                      <p key={i}>{w}</p>
                    ))}
                  </div>
                )}

                <div className="mt-3 flex items-center justify-between text-[11px] text-slate-500">
                  <span>
                    ID del número {line.externalId || "—"}
                    {quality && <span className={`ml-2 font-medium ${quality.className}`}>{quality.label}</span>}
                  </span>
                  <button
                    type="button"
                    onClick={() => props.onUnlink(line.id, status?.displayPhone || line.accountName)}
                    disabled={props.unlinkingId === line.id}
                    className="font-medium text-slate-500 hover:text-rose-600 hover:underline cursor-pointer disabled:opacity-50"
                  >
                    {props.unlinkingId === line.id ? "Desvinculando..." : "Desvincular"}
                  </button>
                </div>
              </div>
            );
          })
        )}
      </section>

      {/* Conectar otro número */}
      <section className="rounded-2xl border border-slate-200 bg-white">
        <button
          type="button"
          onClick={() => setConnectOpen((open) => !open)}
          className="w-full flex items-center justify-between px-4 py-3 cursor-pointer"
        >
          <span className="text-xs font-semibold text-slate-900">Conectar un número</span>
          <ChevronDown className={`w-4 h-4 text-slate-400 transition-transform ${connectOpen ? "rotate-180" : ""}`} />
        </button>

        {connectOpen && (
          <div className="px-4 pb-4 space-y-4 border-t border-slate-100 pt-4">
            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                1. Token permanente de Meta
              </label>
              <p className="text-[11px] text-slate-500 mb-2">
                Meta → Usuarios del sistema → Generar token, con vencimiento «Nunca» y los permisos whatsapp_business_messaging y whatsapp_business_management.
              </p>
              <div className="flex gap-2">
                <input
                  type="password"
                  name="wa-access-token"
                  autoComplete="new-password"
                  placeholder={props.hasSavedToken ? "Ya hay un token guardado, déjalo vacío para usarlo" : "Pega el token (empieza con EAA)"}
                  value={props.token}
                  onChange={(e) => props.onTokenChange(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-[#25D366] focus:bg-white transition-all"
                />
                <button
                  type="button"
                  onClick={props.onSearch}
                  disabled={!canSearch}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold shrink-0 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                >
                  {props.searching ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
                  Buscar números
                </button>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-600 mb-1">2. Elige el número</label>

              {props.searchError && <p className="text-[11px] text-rose-700">{props.searchError}</p>}
              {props.searchResult?.tokenError && (
                <p className="text-[11px] text-rose-700">Meta no aceptó el token: {props.searchResult.tokenError} Genera uno nuevo y pégalo arriba.</p>
              )}

              {props.searchResult && !props.searchResult.tokenError && props.searchResult.lines.length === 0 && (
                <p className="text-[11px] leading-relaxed text-slate-600">
                  Meta no entregó la lista de números con este token, algo normal con tokens de usuario del sistema. Pega abajo el ID del número: se verifica con Meta antes de guardar.
                </p>
              )}

              {props.searchResult && !props.searchResult.tokenError && props.searchResult.lines.length > 0 && (
                <div className="space-y-1.5">
                  {!props.searchResult.tokenIsPermanent && (
                    <p className="text-[11px] text-amber-700">Este token vence. Para que el envío no se corte, usa uno permanente.</p>
                  )}
                  {props.searchResult.lines.map((line) => {
                    const linkedHere = Boolean(line.linkedClientId && line.linkedClientId === props.targetClientId);
                    const linkedElsewhere = Boolean(line.linkedClientId && line.linkedClientId !== props.targetClientId);
                    return (
                      <div key={line.phoneNumberId} className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 px-3 py-2.5">
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-slate-900 truncate">{line.displayPhone}</p>
                          <p className="text-[11px] text-slate-500 truncate">
                            {[line.verifiedName, line.wabaName].filter(Boolean).join(" · ") || "Línea de WhatsApp"}
                          </p>
                        </div>
                        {linkedHere ? (
                          <span className="text-[11px] font-medium text-emerald-700">Ya conectada</span>
                        ) : linkedElsewhere ? (
                          <span className="text-[11px] text-slate-500">En {line.linkedClientName ?? "otra marca"}</span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => props.onLinkFound(line)}
                            disabled={props.linkingId === line.phoneNumberId}
                            className="px-3 py-1.5 rounded-xl bg-[#25D366] hover:bg-[#20ba59] text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
                          >
                            {props.linkingId === line.phoneNumberId ? "Conectando..." : "Conectar"}
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="mt-2 flex gap-2">
                <input
                  type="text"
                  inputMode="numeric"
                  name="wa-phone-number-id"
                  autoComplete="off"
                  placeholder="O pega el ID del número de teléfono (15 dígitos)"
                  value={props.manualId}
                  onChange={(e) => props.onManualIdChange(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-[#25D366] focus:bg-white transition-all"
                />
                <button
                  type="button"
                  onClick={props.onManualSubmit}
                  disabled={props.manualSubmitting || !props.manualId.trim() || (!props.token.trim() && !props.hasSavedToken)}
                  className="px-4 py-2 rounded-xl bg-[#25D366] hover:bg-[#20ba59] text-white text-xs font-semibold shrink-0 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                >
                  {props.manualSubmitting ? "Conectando..." : "Conectar"}
                </button>
              </div>
              <p className="text-[11px] text-slate-500 mt-1.5">
                El ID está en WhatsApp Manager → Números de teléfono → tu número. No es el «Identificador» de la cuenta.
              </p>
            </div>
          </div>
        )}
      </section>

      {/* Webhook: se configura una sola vez en Meta */}
      <details className="rounded-2xl border border-slate-200 bg-slate-50/60 px-4 py-3 text-[11px]">
        <summary className="cursor-pointer font-semibold text-slate-600">Webhook de Meta (se configura una sola vez)</summary>
        <div className="mt-3 space-y-2 text-slate-600">
          <p>
            En Meta → tu app → WhatsApp → Configuración, pega estos dos datos y suscribe el campo <strong>messages</strong>. No son el token de acceso.
          </p>
          <div className="flex flex-wrap gap-1.5">
            <CopyButton label="Copiar URL del webhook" value={props.webhookUrl} />
            <CopyButton label="Copiar token de verificación" value={props.verifyToken} />
          </div>
        </div>
      </details>
    </div>
  );
}
