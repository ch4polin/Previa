"use client";

import { useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { CheckCircle2, Loader2, TriangleAlert, X, XCircle } from "lucide-react";
import type { TState } from "./selftest-client";

export function SelfTestModal({ state: t, onClose, onRestart }: { state: TState; onClose: () => void; onRestart: () => void }) {
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [t.steps.length]);
  const total = Math.max(t.phases.length, 1);
  const pct = t.done ? 100 : Math.round((t.phase / total) * 100);
  const fails = t.steps.filter((s) => !s.ok).length;
  const warns = t.steps.filter((s) => s.ok && s.warn).length;
  return createPortal(
    <div className="fixed inset-0 z-[100] bg-black/70 flex items-end sm:items-center justify-center sm:p-4" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label="Testar sistema" onClick={(e) => e.stopPropagation()} className="w-full sm:max-w-xl h-[85dvh] flex flex-col rounded-t-2xl sm:rounded-2xl bg-[#141414] ring-1 ring-white/10 text-white">
        <div className="p-3 space-y-2 border-b border-white/10">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">Testar sistema {t.label && <span className="text-zinc-500 font-normal">· {t.label}</span>}</h2>
            <button onClick={onClose} aria-label="Fechar" className="p-1"><X className="w-4 h-4" /></button>
          </div>
          <div className="h-2 rounded-full bg-white/10 overflow-hidden"><div className={`h-full transition-all ${fails ? "bg-red-500" : "bg-emerald-500"}`} style={{ width: `${pct}%` }} /></div>
          <p className="text-[11px] text-zinc-400">
            {t.running ? `Rodando em segundo plano — fase ${Math.min(t.phase + 1, total)} de ${total}: ${t.phases[t.phase] || "iniciando…"}` : t.done ? "Finalizado" : "Pronto"}
            {" · "}{t.steps.length} etapa(s) · <span className="text-red-300">{fails} falha(s)</span> · <span className="text-amber-300">{warns} aviso(s)</span>
          </p>
          {t.done && (
            <div className={`rounded-lg px-3 py-2 text-xs ${t.error ? "bg-red-500/15 text-red-200" : fails ? "bg-amber-500/15 text-amber-200" : "bg-emerald-500/15 text-emerald-200"}`}>
              <b>{t.error ? "Teste interrompido" : "Teste concluído"}</b>
              {t.summary && <> — {t.summary.ok} ok, {t.summary.warn} aviso(s), {t.summary.fail} falha(s) em {Math.round(t.summary.ms / 1000)} s. Tudo foi registrado permanentemente no log do sistema (tipo "selftest") e os dados de teste foram apagados.</>}
              {t.error && <> {t.error}</>}
            </div>
          )}
        </div>
        <div className="flex-1 overflow-y-auto divide-y divide-white/5">
          {!t.steps.length && <p className="p-4 text-xs text-zinc-500">Preparando…</p>}
          {t.steps.map((s, i) => (
            <div key={i} className="px-3 py-2 flex gap-2 text-xs">
              {!s.ok ? <XCircle className="w-4 h-4 shrink-0 text-red-400" /> : s.warn ? <TriangleAlert className="w-4 h-4 shrink-0 text-amber-400" /> : <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />}
              <div className="min-w-0 flex-1">
                <p className={!s.ok ? "text-red-200" : "text-zinc-200"}>{s.name}</p>
                {s.note && <p className={`break-words ${!s.ok ? "text-red-300/80" : "text-zinc-500"}`}>{s.note}</p>}
              </div>
              {s.ms > 0 && <span className="text-zinc-600 shrink-0">{s.ms} ms</span>}
            </div>
          ))}
          {t.running && <div className="px-3 py-3 text-xs text-zinc-500 flex items-center gap-2"><Loader2 className="w-3.5 h-3.5 animate-spin" /> Executando…</div>}
          <div ref={end} />
        </div>
        <div className="p-3 border-t border-white/10 flex justify-between gap-2">
          <button onClick={onClose} className="px-3 py-2 rounded-lg text-xs bg-white/5 ring-1 ring-white/10">{t.running ? "Continuar em segundo plano" : "Fechar"}</button>
          {!t.running && <button onClick={onRestart} className="px-3 py-2 rounded-lg text-xs bg-emerald-600/30 text-emerald-200 ring-1 ring-emerald-500/30">Testar de novo</button>}
        </div>
      </div>
    </div>,
    document.body
  );
}
