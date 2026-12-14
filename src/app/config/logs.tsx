"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Download, FlaskConical, History, Loader2, Radio, RefreshCw, ShieldCheck, Trash2 } from "lucide-react";
import { SelfTestModal } from "./selftest-modal";
import { clearTestState, getTest, loadLastTest, restartTest, resumeTest, startTest, subscribeTest, type TState } from "./selftest-client";
import { Msg } from "./msg";

type Log = { id: number; ts: string; level: string; source: string; kind: string; path: string | null; message: string | null; detail: string | null; session: string | null; ms: number | null };
type Finding = { sev: "critico" | "aviso" | "info"; area: string; title: string; detail: string; fix?: string };
type Tech = {
  probes: { name: string; ok: boolean; ms: number; note: string }[];
  latency: { path: string; calls: number; p50: number; p95: number; p99: number; max: number }[];
  statusMix: { path: string; status: string; n: number }[];
  failedResources: { url: string; n: number }[];
  slowDb: { sql: string; n: number; max_ms: number }[];
  vitals: { path: string; n: number; lcp_p75: number; cls_max: number }[];
  devices: { label: string; n: number }[];
};
type Audit = { score: number; grade: string; at: string; findings: Finding[]; checks: { name: string; ok: boolean; note: string }[]; tech?: Tech };

const box = "rounded-xl border border-white/10 bg-[#141414] p-4 space-y-3";
const btn = "px-3 py-2 rounded-lg text-xs font-medium bg-white/5 ring-1 ring-white/10 hover:bg-white/10 active:scale-95 transition disabled:opacity-40 flex items-center gap-1.5";
const SEV = { critico: "text-red-300 bg-red-500/10 ring-red-500/30", aviso: "text-amber-300 bg-amber-500/10 ring-amber-500/30", info: "text-sky-300 bg-sky-500/10 ring-sky-500/30" };
const LVL = { error: "text-red-300", warn: "text-amber-300", info: "text-zinc-400" } as Record<string, string>;

export function LogsPanel() {
  const [logs, setLogs] = useState<Log[]>([]);
  const [audit, setAudit] = useState<Audit | null>(null);
  const [level, setLevel] = useState("");
  const [kind, setKind] = useState("");
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");
  const [live, setLive] = useState(false);
  const logsRef = useRef<Log[]>([]);
  const [test, setTest] = useState<TState>(getTest());
  const [testOpen, setTestOpen] = useState(false);

  const load = useCallback(async () => {
    const p = new URLSearchParams({ limit: "300" });
    if (level) p.set("level", level);
    if (kind) p.set("kind", kind);
    if (q.trim()) p.set("q", q.trim());
    const r = await fetch("/api/admin/logs?" + p, { cache: "no-store" });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || "Falha ao carregar logs");
    setLogs(d.logs || []);
  }, [level, kind, q]);

  async function run<T>(name: string, fn: () => Promise<T>, ok: string) {
    setBusy(name);
    try {
      await fn();
      setMsg(ok);
    } catch (e) {
      setMsg("Erro: " + ((e as Error).message || "falha"));
    } finally {
      setBusy("");
    }
  }

  const doAudit = () =>
    run("audit", async () => {
      const r = await fetch("/api/admin/logs", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "audit" }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || "Falha na auditoria");
      setAudit(d.audit);
      await load();
    }, "Auditoria concluída");

  const clear = () => {
    if (!confirm("Limpar todos os logs? Auditoria e teste salvos também serão apagados.")) return;
    void run("clear", async () => {
      const r = await fetch("/api/admin/logs", { method: "DELETE" });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || "Falha ao limpar");
      setLogs([]);
      setAudit(null);
      clearTestState();
      await load();
    }, "Logs limpos");
  };

  const download = () =>
    run("md", async () => {
      const r = await fetch("/api/admin/logs?format=md", { cache: "no-store" });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || "Falha ao gerar .md");
      const url = URL.createObjectURL(await r.blob());
      const a = document.createElement("a");
      a.href = url;
      a.download = `vipflix-log-${new Date().toISOString().slice(0, 10)}.md`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    }, "Log .md baixado");

  // Tempo real: a cada 2 s busca só o que chegou depois do último id e coloca no topo
  useEffect(() => {
    if (!live) return;
    let stop = false;
    const tick = async () => {
      if (stop || document.hidden) return;
      try {
        const last = logsRef.current[0]?.id || 0;
        const p = new URLSearchParams({ limit: "200", after: String(last) });
        if (level) p.set("level", level);
        if (kind) p.set("kind", kind);
        if (q.trim()) p.set("q", q.trim());
        const r = await fetch("/api/admin/logs?" + p, { cache: "no-store" });
        const d = await r.json().catch(() => ({}));
        if (r.ok && d.logs?.length) setLogs((old) => [...d.logs, ...old].slice(0, 600));
      } catch { /* tenta de novo no próximo ciclo */ }
    };
    const t = setInterval(tick, 2000);
    return () => { stop = true; clearInterval(t); };
  }, [live, level, kind, q]);

  useEffect(() => {
    load().catch((e) => setMsg("Erro: " + e.message));
  }, [load]);

  // Auditoria salva: volta sozinha depois de atualizar a página
  useEffect(() => {
    fetch("/api/admin/logs?report=audit&limit=1", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => { if (d.reports?.[0]?.data) setAudit((a) => a || d.reports[0].data); })
      .catch(() => {});
  }, []);

  useEffect(() => {
    let was = getTest().running;
    const off = subscribeTest((t) => {
      setTest(t);
      if (was && !t.running && t.done) {
        setMsg(t.error ? "Teste interrompido: " + t.error : `Teste concluído — ${t.summary?.fail ?? 0} falha(s), ${t.summary?.warn ?? 0} aviso(s)`);
        load().catch(() => {});
      }
      was = t.running;
    });
    void resumeTest().then(() => { if (!getTest().running && !getTest().steps.length) void loadLastTest(); });
    return off;
  }, [load]);

  logsRef.current = logs;
  const tone = !audit ? "text-zinc-400" : audit.score >= 8 ? "text-emerald-400" : audit.score >= 5 ? "text-amber-400" : "text-red-400";

  return (
    <div className="space-y-4">
      <div className={box}>
        <div className="flex flex-wrap items-center gap-2">
          <button onClick={() => { setTestOpen(true); if (!test.running) void startTest("full"); }} className={btn + " !bg-emerald-600/30 !text-emerald-200"}>
            {test.running ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <FlaskConical className="w-3.5 h-3.5" />} {test.running ? `Testando ${Math.min(test.phase + 1, Math.max(test.phases.length, 1))}/${test.phases.length || "…"}` : "Testar sistema"}
          </button>
          <button onClick={() => { setTestOpen(true); if (!test.running) void startTest("video"); }} disabled={test.running} className={btn + " !bg-sky-600/30 !text-sky-200"}>
            <FlaskConical className="w-3.5 h-3.5" /> Vídeo teste
          </button>
          <button onClick={doAudit} disabled={!!busy} className={btn + " !bg-pink-600/30"}>
            {busy === "audit" ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <ShieldCheck className="w-3.5 h-3.5" />} Auditar agora
          </button>
          <button onClick={() => run("load", load, "Logs atualizados")} disabled={!!busy} className={btn}>
            <RefreshCw className={`w-3.5 h-3.5 ${busy === "load" ? "animate-spin" : ""}`} /> Atualizar
          </button>
          <button onClick={() => setLive((v) => !v)} className={btn + (live ? " !bg-emerald-600/30 !text-emerald-300" : "")}>
            <Radio className={`w-3.5 h-3.5 ${live ? "animate-pulse" : ""}`} /> {live ? "Ao vivo: ligado" : "Ao vivo"}
          </button>
          <button onClick={clear} disabled={!!busy} className={btn + " !text-red-300"}>
            <Trash2 className="w-3.5 h-3.5" /> Limpar log
          </button>
          <button onClick={() => { void loadLastTest().then((ok) => { if (ok) setTestOpen(true); else setMsg("Nenhum teste salvo ainda"); }); }} disabled={test.running} className={btn}>
            <History className="w-3.5 h-3.5" /> Último teste
          </button>
          <button onClick={download} disabled={!!busy} className={btn}>
            {busy === "md" ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />} Baixar log .md
          </button>
        </div>
        <Msg text={msg} />
      </div>

      {testOpen && <SelfTestModal state={test} onClose={() => setTestOpen(false)} onRestart={() => void restartTest()} />}

      {audit && (
        <div className={box}>
          <div className="flex items-center gap-4">
            <div className={`text-5xl font-bold tabular-nums ${tone}`}>{audit.score.toFixed(1)}<span className="text-lg text-zinc-500">/10</span></div>
            <div>
              <p className={`font-semibold ${tone}`}>{audit.grade}</p>
              <p className="text-[11px] text-zinc-500">{audit.findings.length} achado(s) · {new Date(audit.at).toLocaleString("pt-BR")} · salvo permanentemente</p>
            </div>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
            {audit.checks.map((c) => (
              <div key={c.name} className="text-[11px] rounded-lg bg-black/30 px-2 py-1.5">
                <span className={c.ok ? "text-emerald-400" : "text-red-400"}>{c.ok ? "●" : "●"}</span> {c.name}
                <span className="block text-zinc-500 truncate">{c.note}</span>
              </div>
            ))}
          </div>
          {audit.tech && (
            <div className="space-y-2 text-[11px]">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                {audit.tech.probes.map((p) => (
                  <div key={p.name} className="rounded-lg bg-black/30 px-2 py-1.5">
                    <span className={p.ok ? "text-emerald-400" : "text-red-400"}>●</span> {p.name} <span className="text-zinc-500">{p.ms} ms</span>
                    <span className="block text-zinc-500 break-words">{p.note}</span>
                  </div>
                ))}
              </div>
              {audit.tech.latency.length > 0 && (
                <div className="rounded-lg bg-black/30 p-2 overflow-x-auto font-mono">
                  <p className="text-zinc-400 mb-1">Latência (ms) — p50 / p95 / p99</p>
                  {audit.tech.latency.slice(0, 10).map((l) => (
                    <div key={l.path} className="flex justify-between gap-3 whitespace-nowrap"><span className="text-zinc-300">{l.path}</span><span className={l.p95 > 3000 ? "text-amber-300" : "text-zinc-500"}>{l.p50} / {l.p95} / {l.p99} ({l.calls}x)</span></div>
                  ))}
                </div>
              )}
              {audit.tech.failedResources.length > 0 && (
                <div className="rounded-lg bg-black/30 p-2 break-all"><p className="text-zinc-400 mb-1">Recursos que falharam</p>{audit.tech.failedResources.map((r) => <div key={r.url} className="text-amber-300">{r.n}x {r.url}</div>)}</div>
              )}
              <p className="text-zinc-500">O relatório .md traz tudo: percentis, status, horas, sessões, consultas lentas, vitals, aparelhos e o contexto de cada erro.</p>
            </div>
          )}
          <div className="space-y-1.5">
            {audit.findings.length === 0 && <p className="text-xs text-emerald-300">Nenhum problema encontrado.</p>}
            {audit.findings.map((f, i) => (
              <div key={i} className={`rounded-lg ring-1 px-3 py-2 text-xs ${SEV[f.sev]}`}>
                <p className="font-semibold">[{f.sev}] {f.area} — {f.title}</p>
                <p className="opacity-80">{f.detail}</p>
                {f.fix && <p className="opacity-70">Correção: {f.fix}</p>}
              </div>
            ))}
          </div>
        </div>
      )}

      <div className={box}>
        <div className="flex flex-wrap gap-2">
          <select value={level} onChange={(e) => setLevel(e.target.value)} className="px-2 py-1.5 rounded-lg bg-black/40 border border-white/10 text-xs">
            <option value="">Todos os níveis</option><option value="error">Erros</option><option value="warn">Avisos</option><option value="info">Info</option>
          </select>
          <select value={kind} onChange={(e) => setKind(e.target.value)} className="px-2 py-1.5 rounded-lg bg-black/40 border border-white/10 text-xs">
            <option value="">Todos os tipos</option>
            {["fetch", "click", "dead-click", "nav", "error", "promise", "console", "resource", "visibility", "audit", "db", "perf", "env", "network", "selftest"].map((k) => <option key={k} value={k}>{k}</option>)}
          </select>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar texto/rota" className="flex-1 min-w-32 px-3 py-1.5 rounded-lg bg-black/40 border border-white/10 text-xs" />
        </div>
        <div className="max-h-[55dvh] overflow-y-auto space-y-1 font-mono text-[11px]">
          {logs.length === 0 && <p className="text-zinc-500">Sem registros.</p>}
          {logs.map((l) => (
            <div key={l.id} className="rounded-md bg-black/30 px-2 py-1 break-words">
              <span className="text-zinc-600">{new Date(l.ts).toLocaleTimeString("pt-BR")}</span>{" "}
              <span className={LVL[l.level] || ""}>{l.level}</span> <span className="text-sky-300">{l.kind}</span>{" "}
              <span className="text-zinc-500">{l.path}</span> {l.message}
              {l.ms != null && <span className="text-zinc-600"> {l.ms}ms</span>}
              {l.detail && <div className="text-zinc-500 whitespace-pre-wrap">{l.detail}</div>}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
