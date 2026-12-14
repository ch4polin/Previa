"use client";
import { useCallback, useEffect, useState } from "react";
import { Database, RefreshCw, Cloud, AlertTriangle, CheckCircle2, Save, ShieldCheck, Plug } from "lucide-react";

type TableInfo = { name: string; records: number };
type SbState = { configured: boolean; url?: string; token_hint?: string; connection_error?: string };
type CfStep = { step: number; name: string; ok: boolean; ms: number; detail?: string; http?: number; path?: string; rawError?: string };
type CfState = {
  configured: boolean; connected?: boolean; missing?: string[]; message?: string; error?: string; hint?: string;
  database?: { id: string; name: string; fileSize: number | null };
  databaseName?: string; tables: TableInfo[]; readOnly?: boolean; steps?: CfStep[];
};
const fmt = (n: number) => new Intl.NumberFormat("pt-BR").format(n);
const card = "rounded-xl border border-white/10 bg-[#141414] p-4 space-y-3";

type PanelSection = "supabase-connection" | "cloudflare-connection" | "cloudflare-database";
export function DatabasePanel({ section }: { section: PanelSection }) {
  const [sb, setSb] = useState<SbState | null>(null);
  const [sbForm, setSbForm] = useState({ url: "", token: "" });
  const [cf, setCf] = useState<CfState | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  const loadSupabase = useCallback(async () => {
    setBusy(true); setMessage("");
    try {
      const r = await fetch("/api/admin/supabase", { cache: "no-store" });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
      setSb(j);
      if (j.configured && j.url) setSbForm((current) => ({ ...current, url: current.url || j.url }));
    } catch (e) { setMessage(e instanceof Error ? e.message : "Falha ao consultar conexão Supabase."); }
    finally { setBusy(false); }
  }, []);

  const loadCloudflare = useCallback(async () => {
    setBusy(true); setMessage("");
    try {
      const r = await fetch("/api/admin/database/cloudflare", { cache: "no-store" });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
      setCf(j);
    } catch (e) { setMessage(e instanceof Error ? e.message : "Falha ao consultar Cloudflare."); }
    finally { setBusy(false); }
  }, []);

  const wipeAll = useCallback(async () => {
    const conf = window.prompt('Apaga TODOS os registros do D1 e arquivos dos buckets (conexões ficam). Digite ZERAR VIPFLIX para confirmar.');
    if (conf !== 'ZERAR VIPFLIX') return;
    setBusy(true); setMessage('');
    try {
      const r = await fetch('/api/admin/database', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirmation: 'ZERAR VIPFLIX' }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok && r.status !== 207) throw new Error(j.error || j.message || `HTTP ${r.status}`);
      setMessage(j.message || (j.ok ? 'Dados limpos.' : 'Limpeza parcial.'));
      await loadCloudflare();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Falha ao limpar registros.');
    } finally {
      setBusy(false);
    }
  }, [loadCloudflare]);

  useEffect(() => {
    if (section === "supabase-connection") void loadSupabase();
    if (section === "cloudflare-connection" || section === "cloudflare-database") void loadCloudflare();
  }, [section, loadSupabase, loadCloudflare]);

  async function saveSupabase() {
    setBusy(true); setMessage("");
    try {
      const r = await fetch("/api/admin/supabase", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url: sbForm.url, token: sbForm.token }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
      setSbForm((current) => ({ url: current.url, token: "" }));
      setMessage("Conexão Supabase validada e salva.");
      await loadSupabase();
    } catch (e) { setMessage(e instanceof Error ? e.message : "Falha ao salvar conexão Supabase."); }
    finally { setBusy(false); }
  }

  async function disconnectSupabase() {
    if (!window.confirm("Desconectar o Supabase? Os arquivos permanecem no projeto.")) return;
    setBusy(true);
    try {
      const r = await fetch("/api/admin/supabase", { method: "DELETE" });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
      setSb({ configured: false }); setMessage("Conexão Supabase removida do VIPFLIX.");
    } catch (e) { setMessage(e instanceof Error ? e.message : "Falha ao desconectar."); }
    finally { setBusy(false); }
  }

  const status = (ok: boolean) => <span className={`inline-flex items-center gap-1 text-xs ${ok ? "text-emerald-300" : "text-amber-300"}`}>{ok ? <CheckCircle2 className="w-3.5 h-3.5"/> : <AlertTriangle className="w-3.5 h-3.5"/>}{ok ? "Conectado" : "Indisponível"}</span>;

  if (section === "supabase-connection") return <section className="space-y-4 text-white">
    <div className="flex items-center justify-between gap-3"><div><h1 className="text-lg font-semibold flex items-center gap-2"><Plug className="w-5 h-5 text-sky-400"/> Conexões e API · Supabase</h1><p className="text-xs text-zinc-500 mt-1">Configure aqui a conexão com o Supabase Storage. O gerenciamento dos arquivos fica em Buckets.</p></div><button onClick={() => void loadSupabase()} disabled={busy} className="px-3 py-2 rounded-lg bg-white/5 text-xs flex items-center gap-2"><RefreshCw className={`w-4 h-4 ${busy ? "animate-spin" : ""}`}/> Atualizar</button></div>
    <div className={card}><h2 className="font-semibold flex items-center gap-2"><Cloud className="w-4 h-4 text-sky-400"/> API Supabase Storage</h2>{sb ? status(sb.configured && !sb.connection_error) : <p className="text-xs text-zinc-500">Consultando conexão…</p>}{sb?.configured && <p className="text-xs text-zinc-400 break-all">Projeto: {sb.url} · token {sb.token_hint || "configurado"}</p>}{sb?.connection_error && <p className="text-xs text-amber-300">{sb.connection_error}</p>}<input value={sbForm.url} onChange={(e) => setSbForm({ ...sbForm, url: e.target.value })} placeholder="URL do projeto (https://xxxx.supabase.co)" className="w-full rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-sm"/><input type="password" value={sbForm.token} onChange={(e) => setSbForm({ ...sbForm, token: e.target.value })} placeholder={sb?.configured ? "Novo token (vazio mantém o atual)" : "Token de API do Supabase"} className="w-full rounded-lg border border-white/10 bg-black/40 px-3 py-2 text-sm"/><div className="flex flex-wrap gap-2"><button onClick={() => void saveSupabase()} disabled={busy || !sbForm.url.trim() || (!sbForm.token.trim() && !sb?.configured)} className="rounded-lg bg-orange-500 px-4 py-2 text-sm font-semibold text-black disabled:opacity-40"><Save className="mr-2 inline h-4 w-4"/>{busy ? "Salvando…" : sb?.configured ? "Atualizar conexão" : "Conectar Supabase"}</button>{sb?.configured && <button onClick={() => void disconnectSupabase()} disabled={busy} className="rounded-lg bg-white/5 px-4 py-2 text-sm">Desconectar</button>}</div><p className="text-[11px] text-zinc-500">Esta conexão é exclusiva do Storage. Não representa uma conexão SQL do Supabase.</p></div>
    {message && <div role="status" className="rounded-lg bg-white/5 border border-white/10 p-3 text-xs">{message}</div>}
  </section>;

  if (section === "cloudflare-connection") return <section className="space-y-4 text-white">
    <div className="flex items-center justify-between gap-3"><div><h1 className="text-lg font-semibold flex items-center gap-2"><Plug className="w-5 h-5 text-orange-400"/> Conexões e API · Cloudflare</h1><p className="text-xs text-zinc-500 mt-1">Credenciais de acesso à conta Cloudflare e ao D1.</p></div><button onClick={() => void loadCloudflare()} disabled={busy} className="px-3 py-2 rounded-lg bg-white/5 text-xs flex items-center gap-2"><RefreshCw className={`w-4 h-4 ${busy ? "animate-spin" : ""}`}/> Testar conexão</button></div>
    <div className={card}><h2 className="font-semibold flex items-center gap-2"><ShieldCheck className="w-4 h-4 text-emerald-300"/> Configuração segura do Worker</h2><p className="text-xs text-zinc-400">O token Cloudflare deve ser cadastrado como Secret no Worker. Ele nunca deve ser salvo no navegador nem exposto na interface.</p><ol className="list-decimal pl-5 space-y-2 text-xs text-zinc-300"><li>Abra Cloudflare → Workers & Pages → Worker do VIPFLIX.</li><li>Entre em Settings → Variables and Secrets.</li><li>Adicione os segredos abaixo e publique uma nova versão.</li></ol><div className="rounded-lg bg-black/30 p-3 space-y-2 font-mono text-xs"><p>CLOUDFLARE_API_TOKEN</p><p>CLOUDFLARE_ACCOUNT_ID</p><p className="text-zinc-500">CLOUDFLARE_D1_DATABASE_ID (opcional)</p></div><p className="text-[11px] text-zinc-500">Use API Token restrito à conta correta com permissão D1 Read. Não use Global API Key. O ID do banco pode ser localizado na página do D1.</p>{cf && <div className="border-t border-white/10 pt-3">{status(!!cf.connected)}{cf.error && <p className="text-xs text-red-300 mt-2">{cf.error}</p>}{cf.hint && <p className="text-xs text-amber-200 mt-2">{cf.hint}</p>}{cf.missing?.map((v) => <p key={v} className="text-xs text-amber-200 font-mono">Falta configurar: {v}</p>)}{cf.database && <p className="text-xs text-zinc-400 mt-2">D1 detectado: {cf.database.name}</p>}</div>}</div>
    {cf?.steps && cf.steps.length > 0 && (
      <div className={card}>
        <h2 className="font-semibold">Diagnóstico detalhado da API</h2>
        <div className="space-y-2">
          {cf.steps.map((s) => (
            <div key={s.step} className={`rounded-lg border p-3 text-xs space-y-1 ${s.ok ? "border-emerald-500/30 bg-emerald-500/5" : "border-red-500/30 bg-red-500/5"}`}>
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium">{s.step}. {s.name}</span>
                <span className={s.ok ? "text-emerald-300" : "text-red-300"}>{s.ok ? "OK" : "FALHA"}{s.ms ? ` · ${s.ms}ms` : ""}{s.http ? ` · HTTP ${s.http}` : ""}</span>
              </div>
              {s.detail && <p className="text-zinc-300 break-all whitespace-pre-wrap">{s.detail}</p>}
              {s.path && <p className="text-zinc-500 font-mono break-all">{s.path}</p>}
              {s.rawError && <pre className="text-[10px] text-red-200/80 overflow-x-auto whitespace-pre-wrap break-all max-h-32">{s.rawError}</pre>}
            </div>
          ))}
        </div>
      </div>
    )}
    {message && <div role="status" className="rounded-lg bg-white/5 border border-white/10 p-3 text-xs">{message}</div>}
  </section>;

  return <section className="space-y-4 text-white">
    <div className="flex items-center justify-between gap-3"><div><h1 className="text-lg font-semibold flex items-center gap-2"><Database className="w-5 h-5 text-orange-400"/> Banco de dados · Cloudflare D1</h1><p className="text-xs text-zinc-500 mt-1">Informações reais do banco principal do VIPFLIX: identificação, tabelas e quantidade de registros.</p></div><button onClick={() => void loadCloudflare()} disabled={busy} className="px-3 py-2 rounded-lg bg-white/5 text-xs flex items-center gap-2"><RefreshCw className={`w-4 h-4 ${busy ? "animate-spin" : ""}`}/> Atualizar</button></div>
    <div className={card}><h2 className="font-semibold">Estado do Cloudflare D1</h2>{cf ? status(!!cf.connected) : <p className="text-xs text-zinc-500">Consultando banco…</p>}{cf?.database && <div className="rounded-lg bg-black/20 p-3 text-xs space-y-1"><p>Banco: <b>{cf.database.name}</b></p><p className="text-zinc-400 break-all">ID: {cf.database.id}</p>{cf.database.fileSize !== null && <p className="text-zinc-400">Tamanho: {fmt(cf.database.fileSize)} bytes</p>}</div>}{cf?.message && <p className="text-xs text-amber-300">{cf.message}</p>}{cf?.error && <p className="text-xs text-red-300">{cf.error}</p>}{cf?.missing?.map((v) => <p key={v} className="text-xs text-amber-200">Configuração ausente: {v}</p>)}</div>
    <div className={card}><h2 className="font-semibold">Tabelas e registros</h2>{cf?.connected ? <div className="divide-y divide-white/5">{cf.tables.map((t) => <div key={t.name} className="py-2 flex items-center justify-between gap-2 text-xs"><span className="text-zinc-300 break-all">{t.name}</span><span className="tabular-nums text-zinc-400">{fmt(t.records)} registros</span></div>)}</div> : <p className="text-xs text-zinc-500">As informações aparecerão após configurar e validar a conexão em Conexões e API → Cloudflare.</p>}{cf?.readOnly && <p className="text-[11px] text-emerald-300">Consulta somente leitura. Nenhum registro é alterado.</p>}</div>
    <div className={card}>
      <h2 className="font-semibold text-red-300">Limpar registros (TCC)</h2>
      <p className="text-xs text-zinc-500">Apaga dados do D1 e arquivos dos buckets Supabase. Mantém conexões e estrutura das tabelas. Após limpar, um visitante pode gerar novo teste de 5 minutos.</p>
      <button type="button" disabled={busy || !cf?.connected} onClick={() => void wipeAll()} className="px-3 py-2 rounded-lg bg-red-600/80 hover:bg-red-500 text-xs font-semibold disabled:opacity-40">
        {busy ? "Limpando…" : "Limpar todos os registros"}
      </button>
    </div>
    {message && <div role="status" className="rounded-lg bg-white/5 border border-white/10 p-3 text-xs">{message}</div>}
  </section>;
}
