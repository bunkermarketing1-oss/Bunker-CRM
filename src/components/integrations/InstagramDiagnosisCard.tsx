"use client";

import { useState } from "react";
import { CheckCircle2, Copy, RefreshCw, Stethoscope, XCircle } from "lucide-react";
import { useInstagramDiagnosis } from "@/hooks/useInstagramDiagnosis";

/** Revisa con Meta por qué no llegan los mensajes de Instagram de la marca y lo explica en claro. */
export function InstagramDiagnosisCard({ clientId }: { clientId: string }) {
  const { diagnosis, loading, error, run } = useInstagramDiagnosis(clientId);
  const [copied, setCopied] = useState(false);

  const copyReport = async () => {
    if (!diagnosis) return;
    await navigator.clipboard.writeText(JSON.stringify(diagnosis, null, 2));
    setCopied(true);
  };

  const hasProblems = diagnosis?.accounts.some((account) => account.problems.length > 0) ?? false;

  return (
    <div className="p-4 rounded-2xl border border-[#E8E6DF] bg-white space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-bold text-[#121417] flex items-center gap-2">
          <Stethoscope className="w-4 h-4 text-pink-600" />
          Mensajes de Instagram
        </p>
        <div className="flex items-center gap-2">
          {diagnosis && hasProblems && (
            <button
              type="button"
              onClick={() => run(true)}
              disabled={loading}
              className="px-3 py-1.5 rounded-full border border-[#E2E5EB] text-xs font-semibold text-[#121417] hover:bg-[#F3F4F7] transition-colors cursor-pointer disabled:opacity-50"
            >
              Reparar suscripción
            </button>
          )}
          <button
            type="button"
            onClick={() => run(false)}
            disabled={loading}
            className="px-3 py-1.5 rounded-full bg-[#121417] text-white text-xs font-semibold flex items-center gap-1.5 hover:bg-black transition-colors cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            {loading ? "Revisando…" : "Diagnosticar"}
          </button>
        </div>
      </div>

      {error && <p className="text-xs text-red-700">{error}</p>}

      {diagnosis && (
        <div className="space-y-3">
          <p className="text-[11px] text-[#667085]">
            Mensajes de Instagram guardados en esta marca: <b>{diagnosis.instagramMessagesInCrm}</b>
          </p>
          {diagnosis.accounts.length === 0 && (
            <p className="text-xs text-[#667085]">Esta marca no tiene ninguna cuenta de Instagram asignada.</p>
          )}
          {diagnosis.accounts.map((account) => (
            <div key={account.igAccountId ?? account.account} className="space-y-1">
              <p className="text-xs font-semibold text-[#121417] flex items-center gap-1.5">
                {account.problems.length === 0 ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                ) : (
                  <XCircle className="w-3.5 h-3.5 text-red-600" />
                )}
                {account.account}
              </p>
              {account.problems.length === 0 ? (
                <p className="text-[11px] text-emerald-700 pl-5">Meta permite leer y recibir sus mensajes.</p>
              ) : (
                <ul className="pl-5 space-y-1 list-disc list-inside">
                  {account.problems.map((problem) => (
                    <li key={problem} className="text-[11px] text-[#B42318]">
                      {problem}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          ))}
          {diagnosis.notes?.map((note) => (
            <p key={note} className="text-[11px] text-amber-800 bg-amber-50 border border-amber-100 rounded-xl px-3 py-2">
              {note}
            </p>
          ))}
          <button
            type="button"
            onClick={copyReport}
            className="text-[11px] font-semibold text-[#667085] hover:text-[#121417] flex items-center gap-1.5 cursor-pointer"
          >
            <Copy className="w-3 h-3" />
            {copied ? "Informe copiado" : "Copiar informe completo"}
          </button>
        </div>
      )}
    </div>
  );
}
