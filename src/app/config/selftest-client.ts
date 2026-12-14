"use client";

// Executor do "Testar sistema" no navegador: vive fora dos componentes, então continua em segundo plano
// mesmo se o modal for fechado. Cada fase é uma chamada ao servidor; o progresso é publicado aos ouvintes.
export type TStep = { phase: string; name: string; ok: boolean; warn?: boolean; ms: number; note: string };
export type TState = {
  running: boolean; done: boolean; label: string; phases: string[]; phase: number; steps: TStep[];
  summary?: { label: string; total: number; ok: number; warn: number; fail: number; ms: number; failures: string[] };
  error?: string;
};

const KEY = "vf-selftest-run";
let st: TState = { running: false, done: false, label: "", phases: [], phase: 0, steps: [] };
const subs = new Set<(s: TState) => void>();
let runId = "";
let loop = false;

const emit = (p: Partial<TState>) => { st = { ...st, ...p }; subs.forEach((f) => f(st)); };
export const getTest = () => st;
export const subscribeTest = (f: (s: TState) => void) => { subs.add(f); return () => { subs.delete(f); }; };

async function api(body: unknown) {
  const r = await fetch("/api/admin/selftest", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || `HTTP ${r.status}`);
  return d;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
// Em segundo plano (outra tela, bloqueio do celular) o navegador congela a rede: espera a aba voltar.
const whenVisible = () => (typeof document === "undefined" || !document.hidden ? Promise.resolve() : new Promise<void>((res) => {
  const f = () => { if (!document.hidden) { document.removeEventListener("visibilitychange", f); res(); } };
  document.addEventListener("visibilitychange", f);
}));
const transient = (e: unknown) => e instanceof TypeError || /failed to fetch|network|load failed|HTTP (502|503|504|522|524)/i.test(e instanceof Error ? e.message : String(e));

async function phaseCall(i: number) {
  for (let attempt = 0; ; attempt++) {
    await whenVisible();
    try { return await api({ action: "phase", id: runId, index: i }); }
    catch (e) {
      // Última fase já concluída no servidor (resposta perdida): o teste terminou, o resultado está salvo.
      if (/execução não encontrada/.test(e instanceof Error ? e.message : "") && i === st.phases.length - 1) return { steps: [], done: true, summary: undefined, missing: true };
      if (!transient(e) || attempt >= 6) throw e;
      emit({ steps: [...st.steps, { phase: st.phases[i] || "Execução", name: "Conexão interrompida (aba em segundo plano?) — tentando de novo", ok: true, warn: true, ms: 0, note: `tentativa ${attempt + 1} de 6` }] });
      await sleep(2000 * (attempt + 1));
    }
  }
}

async function drive(from: number) {
  if (loop) return;
  loop = true;
  try {
    for (let i = from; i < st.phases.length; i++) {
      emit({ phase: i });
      try { localStorage.setItem(KEY, JSON.stringify({ id: runId, next: i })); } catch { /* sem armazenamento */ }
      const d = await phaseCall(i);
      emit({ steps: [...st.steps, ...d.steps], phase: i + 1, ...(d.done ? { summary: d.summary } : {}) });
    }
    try { localStorage.removeItem(KEY); } catch { /* ok */ }
    emit({ running: false, done: true });
    if (!st.summary) await loadLastTest(true); // resposta da última fase se perdeu: carrega o resultado salvo
  } catch (e) {
    const msg = e instanceof Error ? e.message : "falha";
    emit({ error: msg, steps: [...st.steps, { phase: "Execução", name: "Teste interrompido", ok: false, ms: 0, note: msg }] });
    try { await api({ action: "abort", id: runId }); emit({ steps: [...st.steps, { phase: "Execução", name: "Limpeza de emergência feita", ok: true, ms: 0, note: "dados de teste removidos" }] }); } catch { /* tenta no próximo teste */ }
    try { localStorage.removeItem(KEY); } catch { /* ok */ }
    emit({ running: false, done: true });
  } finally {
    loop = false;
  }
}

let lastMode: "full" | "video" = "full";
export const restartTest = () => startTest(lastMode);

export async function startTest(mode: "full" | "video" = "full") {
  if (st.running) return;
  lastMode = mode;
  emit({ running: true, done: false, label: "", phases: [], phase: 0, steps: [], summary: undefined, error: undefined });
  try {
    const d = await api({ action: "start", mode });
    runId = d.id;
    emit({ label: d.label, phases: d.phases });
    void drive(0);
  } catch (e) {
    emit({ running: false, done: true, error: e instanceof Error ? e.message : "falha ao iniciar" });
  }
}

export const clearTestState = () => { if (!st.running) emit({ running: false, done: false, label: "", phases: [], phase: 0, steps: [], summary: undefined, error: undefined }); };

/** Carrega do banco o último teste salvo (sobrevive a recarga da página). */
export async function loadLastTest(force = false): Promise<boolean> {
  if (st.running || (loop && !force)) return false;
  try {
    const r = await fetch("/api/admin/logs?report=selftest&limit=1", { cache: "no-store" });
    const d = await r.json().catch(() => ({}));
    const x = d.reports?.[0]?.data as { label: string; phases: string[]; phase: number; steps: TStep[]; done: boolean; summary?: TState["summary"]; error?: string | null } | undefined;
    if (!x || st.running || (loop && !force)) return false;
    emit({ running: false, done: true, label: x.label, phases: x.phases || [], phase: x.phase || 0, steps: x.steps || [], summary: x.summary || undefined, error: x.error || undefined });
    return true;
  } catch { return false; }
}

/** Se a página foi recarregada ou o app ficou em segundo plano no meio do teste, continua de onde parou (o estado fica salvo no servidor). */
export async function resumeTest() {
  if (st.running || loop) return;
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || "null") as { id: string; next: number } | null;
    if (!saved?.id) return;
    const r = await fetch(`/api/admin/selftest?run=${encodeURIComponent(saved.id)}`, { cache: "no-store" });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || `HTTP ${r.status}`);
    if (!d.run) { localStorage.removeItem(KEY); await loadLastTest(); return; } // já terminou ou foi limpo
    runId = saved.id;
    lastMode = d.run.mode === "video" ? "video" : "full";
    emit({ running: true, done: false, label: d.run.label, phases: d.run.phases, phase: d.run.phase, steps: [...d.run.steps, { phase: "Execução", name: "Teste retomado após voltar à tela", ok: true, warn: true, ms: 0, note: `continuando da fase ${d.run.phase + 1}` }], summary: undefined, error: undefined });
    void drive(d.run.phase);
  } catch { emit({ running: false }); }
}
