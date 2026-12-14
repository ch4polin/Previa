"use client";

/* eslint-disable @typescript-eslint/no-explicit-any */
import { useCallback, useEffect, useState } from "react";
import { Msg } from "./msg";
import { GeminiPanel } from "./panels";
import { RotativasPanel } from "./rotativas-panel";
import { DEFAULT_AGENT, PURE_ADVANCED, composePrompt } from "@/lib/default-training";

const H = { "Content-Type": "application/json" };
const box = "rounded-xl border border-white/10 bg-[#141414] p-4 space-y-3";
const inp = "w-full px-3 py-2 rounded-lg bg-black/40 border border-white/10 text-sm";
const lab = "text-[11px] text-zinc-500 block space-y-1";
const ghost = "px-3 py-2 text-sm rounded-lg border border-white/10 active:scale-95 transition disabled:opacity-40";

type Tab = "agents" | "accounts" | "rotativas" | "keys";
type Sub = "config" | "test";
const TABS: { id: Tab; label: string }[] = [
  { id: "agents", label: "Agentes" },
  { id: "accounts", label: "Contas" },
  { id: "rotativas", label: "Rotativas" },
  { id: "keys", label: "Keys" },
];
const SUBS: { id: Sub; label: string }[] = [
  { id: "config", label: "Configuração" },
  { id: "test", label: "Teste" },
];
const STATUS: Record<string, string> = { active: "Ativo", paused: "Pausado", inactive: "Inativo" };

async function api(url: string, body?: unknown) {
  const r = await fetch(url, body ? { method: "POST", headers: H, body: JSON.stringify(body) } : { cache: "no-store" });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || d.message || "HTTP " + r.status);
  return d;
}

/** Agentes de IA: lista → agente (configuração e teste), contas e keys. */
export function AgentsPanel({ start = "agents" }: { start?: Tab }) {
  const [tab, setTab] = useState<Tab>(start);
  const [agents, setAgents] = useState<any[]>([]);
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<Sub>("config");
  const [models, setModels] = useState<string[]>([]);
  const [keyInfos, setKeyInfos] = useState<{ id: string; masked: string; agent_id: string | null }[]>([]);
  const [edit, setEdit] = useState<any | null>(null);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [testPrompt, setTestPrompt] = useState("Olá, quem é você?");
  const [testOut, setTestOut] = useState("");
  const [acc, setAcc] = useState<{ support_agent_id: string; linked: any[]; available: any[] }>({ support_agent_id: "", linked: [], available: [] });
  const [pick, setPick] = useState<string[]>([]);
  const [women, setWomen] = useState(3);
  const [men, setMen] = useState(2);
  const [supportId, setSupportId] = useState("");
  const [made, setMade] = useState<any[]>([]);
  const [personas, setPersonas] = useState<Record<string, string>>({});

  const loadAcc = useCallback(async (agentId: string) => {
    try {
      const d = await api("/api/admin/agent-accounts?agent_id=" + encodeURIComponent(agentId));
      setAcc(d);
      setPersonas(Object.fromEntries((d.linked || []).map((l: any) => [l.session_id, l.persona || ""])));
      setPick([]);
    } catch (e) {
      setMsg("Erro: " + (e as Error).message);
    }
  }, []);
  useEffect(() => { if (tab === "accounts") void loadAcc(edit?.id || ""); }, [tab, edit?.id, loadAcc]);

  const load = useCallback(async () => {
    try {
      const [a, g, sa] = await Promise.all([api("/api/admin/agents"), api("/api/admin/gemini"), api("/api/admin/agent-accounts")]);
      setSupportId(sa.support_agent_id || "");
      setAgents(a.agents || []);
      setKeyInfos(a.keyInfos || []);
      setModels(g.models || []);
      setEdit((cur: any) => (cur ? (a.agents || []).find((x: any) => x.id === cur.id) || null : cur));
    } catch (e) {
      setMsg("Erro: " + (e as Error).message);
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function run(fn: () => Promise<string | void>) {
    setBusy(true);
    try {
      const m = await fn();
      if (m) setMsg(m);
      await load();
    } catch (e) {
      setMsg("Erro: " + ((e as Error).message || "falha"));
    } finally {
      setBusy(false);
    }
  }

  const openAgent = (a: any) => {
    setEdit(a);
    setOpen(true);
    setView("config");
    setTestOut("");
    setMsg("");
  };
  const create = () => run(async () => {
    const d = await api("/api/admin/agents", { action: "create", name: name.trim(), status: "active", language: "", persona: "", rules: "", system_instructions: "", objective: "", personality: "", personality_id: null, behavior_config: JSON.stringify(PURE_ADVANCED) });
    setName("");
    openAgent(d.agent);
    return "Agente criado: " + d.agent.name;
  });
  const resetAll = () => {
    if (!confirm("Zerar TODA a IA? Apaga todos os agentes e solta as contas vinculadas. Sobra só o agente VIPFLIX vazio. As chaves Gemini ficam.")) return;
    void run(async () => {
      await api("/api/admin/agents", { action: "reset" });
      setEdit(null);
      return "IA zerada: só o agente VIPFLIX (vazio) permanece";
    });
  };
  const save = () => run(async () => {
    await api("/api/admin/agents", { action: "update", id: edit.id, name: edit.name, language: edit.language || "", persona: edit.persona || "", rules: edit.rules || "", system_instructions: edit.system_instructions || "", objective: edit.objective || "", personality: edit.personality || "", model: edit.model, api_key_id: edit.api_key_id || null, status: edit.status, behavior_config: edit.behavior_config || JSON.stringify(PURE_ADVANCED) });
    return "Agente salvo";
  });
  const toggle = (a: any) => run(async () => {
    const d = await api("/api/admin/agents", { action: "toggle", id: a.id });
    return `${a.name}: ${d.status === "active" ? "ativado" : "pausado"}`;
  });
  const remove = (a: any) => {
    if (!confirm(`Excluir o agente ${a.name}?`)) return;
    void run(async () => {
      await api("/api/admin/agents", { action: "delete", id: a.id });
      if (edit?.id === a.id) setEdit(null);
      return "Agente excluído";
    });
  };
  // Sem recarregar os agentes: testar não pode descartar alterações ainda não salvas.
  const runTest = async () => {
    setBusy(true);
    setTestOut("");
    try {
      const d = await api("/api/admin/agents", { action: "test", id: edit.id, prompt: testPrompt });
      setTestOut(d.text ? `[${d.model}]\n${d.text}` : d.error || JSON.stringify(d));
      setMsg(d.text ? "Resposta recebida" : "Erro: " + (d.error || "sem resposta"));
    } catch (e) {
      setMsg("Erro: " + (e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const accApi = (body: Record<string, unknown>, ok: (d: any) => string) => run(async () => {
    const d = await api("/api/admin/agent-accounts", { agent_id: edit?.id, ...body });
    await loadAcc(edit?.id || "");
    return ok(d);
  });
  const [prog, setProg] = useState<{ done: number; total: number } | null>(null);
  // Cria uma conta por vez para mostrar o andamento (ex.: 3/50) no botão.
  const createMany = () => {
    const total = Math.min(50, women + men);
    const plan = [...Array(Math.min(women, 50)).fill("f"), ...Array(Math.min(men, 50)).fill("m")].slice(0, total);
    void run(async () => {
      const all: any[] = [];
      setProg({ done: 0, total });
      try {
        for (let i = 0; i < plan.length; i++) {
          const d = await api("/api/admin/agent-accounts", { agent_id: edit?.id, action: "create_link", women: plan[i] === "f" ? 1 : 0, men: plan[i] === "m" ? 1 : 0 });
          all.push(...(d.accounts || []));
          setProg({ done: i + 1, total });
        }
      } finally {
        setProg(null);
        setMade(all);
        await loadAcc(edit?.id || "");
      }
      return `${all.length} conta(s) criada(s) e vinculada(s)`;
    });
  };
  const used = acc.linked.length;

  const picker = (
    <select className={inp} value={edit?.id || ""} onChange={(e) => setEdit(agents.find((a) => a.id === e.target.value) || null)}>
      <option value="">Escolha o agente…</option>
      {agents.map((a) => <option key={a.id} value={a.id}>{a.name} ({a.status})</option>)}
    </select>
  );
  const none = <p className="text-xs text-zinc-500">Escolha ou crie um agente na aba Agentes.</p>;
  const sec = (title: string, hint: string, children: React.ReactNode) => (
    <div className={box}>
      <div>
        <h3 className="text-sm font-semibold">{title}</h3>
        <p className="text-[11px] text-zinc-500">{hint}</p>
      </div>
      {children}
    </div>
  );

  const tabCls = (on: boolean) => `h-10 px-2 rounded-xl text-[13px] font-semibold truncate transition active:scale-95 ${on ? "bg-pink-600 text-white" : "bg-white/5 text-zinc-400 ring-1 ring-white/10"}`;
  const saveBtn = <button onClick={() => void save()} disabled={busy || !edit?.name?.trim()} className="btn-primary w-full px-3 py-3 text-sm rounded-xl">Salvar</button>;

  return (
    <section className="space-y-3">
      <div role="tablist" className="grid grid-cols-4 gap-1.5">
        {TABS.map((t) => (
          <button key={t.id} role="tab" aria-selected={tab === t.id} onClick={() => { setTab(t.id); if (t.id === "agents") setOpen(false); }} className={tabCls(tab === t.id)}>
            {t.label}
          </button>
        ))}
      </div>
      <Msg text={msg} />

      {tab === "agents" && !(open && edit) && (
        <div className={box}>
          <div className="flex gap-2">
            <input className={inp} placeholder="Nome do novo agente" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && name.trim() && void create()} />
            <button onClick={() => void create()} disabled={busy || !name.trim()} className="btn-primary px-4 py-2 text-sm rounded-lg shrink-0">Criar</button>
          </div>
          <div className="space-y-1.5 max-h-[55dvh] overflow-y-auto">
            {[...agents].sort((x, y) => (y.id === DEFAULT_AGENT.id ? 1 : 0) - (x.id === DEFAULT_AGENT.id ? 1 : 0)).map((a) => (
              <div key={a.id} className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-sm ${edit?.id === a.id ? "border-pink-500/40 bg-pink-600/10" : "border-white/10 bg-white/[0.02]"}`}>
                <button onClick={() => openAgent(a)} className="flex-1 min-w-0 text-left">
                  <span className="block font-medium truncate">{a.name}{a.id === supportId && <span className="ml-1.5 text-[9px] px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 align-middle">chat de suporte</span>}</span>
                  <span className="block text-[10px] text-zinc-500 truncate">{a.model} · {a.api_key_id ? `Key ${a.api_key_id}` : "sem key própria"} · {a.objective || "sem objetivo"}</span>
                </button>
                <span className={`text-[10px] ${a.status === "active" ? "text-emerald-400" : "text-zinc-500"}`}>{STATUS[a.status] || a.status}</span>
                <button onClick={() => void toggle(a)} disabled={busy} className="text-[11px] px-2 py-1 rounded-lg bg-white/5">{a.status === "active" ? "Pausar" : "Ativar"}</button>
                {a.id !== DEFAULT_AGENT.id && a.id !== supportId && (
                  <button
                    type="button"
                    onClick={() => remove(a)}
                    disabled={busy}
                    aria-label={`Excluir agente ${a.name}`}
                    title="Excluir este agente"
                    className="text-[11px] px-2 py-1 rounded-lg border border-red-500/30 text-red-300 bg-red-500/5 disabled:opacity-40"
                  >Excluir</button>
                )}
                <span aria-hidden className="text-zinc-600">›</span>
              </div>
            ))}
            {!agents.length && (
              <p className="text-xs text-zinc-500">Nenhum agente ainda. Crie o seu acima.</p>
            )}
          </div>
          <button onClick={resetAll} disabled={busy} className="w-full h-10 rounded-xl text-xs font-semibold border border-red-500/30 text-red-300 active:scale-95 transition disabled:opacity-40">Zerar IA (apagar agentes)</button>
        </div>
      )}

      {tab === "agents" && open && edit && (
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <button onClick={() => setOpen(false)} className={ghost}>‹ Voltar</button>
            <h2 className="flex-1 min-w-0 truncate text-sm font-semibold">{edit.name}</h2>
            <span className="text-[11px] text-zinc-500">{STATUS[edit.status] || edit.status}</span>
          </div>
          <div role="tablist" className="grid grid-cols-2 gap-1.5">
            {SUBS.map((t) => (
              <button key={t.id} role="tab" aria-selected={view === t.id} onClick={() => setView(t.id)} className={tabCls(view === t.id)}>{t.label}</button>
            ))}
          </div>

          {view === "config" && (
            <>
              {sec("Treinamento do agente", "Somente estes campos são enviados como instruções ao Gemini.", (
                <>
                  <label className={lab}>Idioma<input className={inp} value={edit.language || ""} onChange={(e) => setEdit({ ...edit, language: e.target.value })} placeholder="Ex.: português brasileiro (opcional)" /></label>
                  <label className={lab}>Persona<textarea className={inp + " min-h-[70px]"} value={edit.persona || ""} onChange={(e) => setEdit({ ...edit, persona: e.target.value })} placeholder="Quem a IA deve representar?" /></label>
                  <label className={lab}>Regras<textarea className={inp + " min-h-[90px]"} value={edit.rules || ""} onChange={(e) => setEdit({ ...edit, rules: e.target.value })} placeholder="Regras definidas por você (opcional)" /></label>
                  <label className={lab}>Objetivo<textarea className={inp + " min-h-[70px]"} value={edit.objective || ""} onChange={(e) => setEdit({ ...edit, objective: e.target.value })} placeholder="O que o agente deve fazer?" /></label>
                  <label className={lab}>Personalidade<textarea className={inp + " min-h-[70px]"} value={edit.personality || ""} onChange={(e) => setEdit({ ...edit, personality: e.target.value })} placeholder="Tom, estilo e jeito de se comunicar" /></label>
                  <label className={lab}>Treino<textarea className={inp + " min-h-[150px]"} value={edit.system_instructions || ""} onChange={(e) => setEdit({ ...edit, system_instructions: e.target.value })} placeholder="Conhecimentos e instruções adicionais definidos por você" /></label>
                </>
              ))}
              {sec("Prévia das instruções", "Este é o único system prompt enviado pelo VIPFLIX.", (
                <pre className="text-[11px] whitespace-pre-wrap text-zinc-300 bg-black/30 p-3 rounded-lg max-h-64 overflow-y-auto">{composePrompt(edit) || "Nenhuma instrução adicional. O Gemini recebe apenas a mensagem e o histórico da conversa."}</pre>
              ))}
              {sec("Funcionamento", "Modelo usado e situação do agente.", (
                <>
                  <label className={lab}>Modelo
                    <select className={inp} value={models.includes(edit.model) ? edit.model : models[0] || ""} onChange={(e) => setEdit({ ...edit, model: e.target.value })}>
                      {models.map((m) => <option key={m} value={m}>{m}</option>)}
                    </select>
                  </label>
                  <div className={lab}>
                    Key do agente {edit.api_key_id ? <span className="text-emerald-300">· conectada (ID {edit.api_key_id})</span> : <span className="text-zinc-500">· nenhuma (usa o pool)</span>}
                    <div className="flex gap-2 mt-1">
                      <select className={inp} value={edit.api_key_id || ""} onChange={(e) => setEdit({ ...edit, api_key_id: e.target.value || null })}>
                        <option value="">{keyInfos.some((k) => !k.agent_id) ? "Escolha uma key disponível…" : "Nenhuma key disponível"}</option>
                        {keyInfos.filter((k) => !k.agent_id || k.agent_id === edit.id).map((k) => <option key={k.id} value={k.id}>{k.masked} · ID {k.id}</option>)}
                      </select>
                      <button type="button" disabled={busy} onClick={() => run(async () => { await api("/api/admin/agents", { action: "update", id: edit.id, api_key_id: edit.api_key_id || null }); return edit.api_key_id ? "Key conectada" : "Key desconectada"; })} className="btn-primary px-3 text-xs rounded-lg shrink-0">{edit.api_key_id ? "Conectar" : "Desconectar"}</button>
                    </div>
                  </div>
                  <label className={lab}>Status
                    <select className={inp} value={edit.status} onChange={(e) => setEdit({ ...edit, status: e.target.value })}>
                      {Object.entries(STATUS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                    </select>
                  </label>
                </>
              ))}
              {saveBtn}
              {edit.id !== DEFAULT_AGENT.id && edit.id !== supportId && <button onClick={() => remove(edit)} disabled={busy} className="w-full h-10 rounded-xl text-xs font-semibold border border-red-500/30 text-red-300">Excluir agente</button>}
            </>
          )}

          {view === "test" && (
            <div className={box}>
              <p className="text-[11px] text-zinc-500">Usa o treino salvo. Salve antes de testar mudanças.</p>
              <textarea className={inp + " min-h-[70px]"} value={testPrompt} onChange={(e) => setTestPrompt(e.target.value)} />
              <button onClick={() => void runTest()} disabled={busy || !testPrompt.trim()} className="btn-primary px-4 py-2 text-sm rounded-lg">Testar resposta</button>
              {testOut && <pre className="text-xs whitespace-pre-wrap text-zinc-300 bg-black/30 p-3 rounded-lg max-h-60 overflow-y-auto">{testOut}</pre>}
            </div>
          )}
        </div>
      )}

      {tab === "accounts" && (
        <div className="space-y-3">
          <div className={box}>
            <h3 className="text-sm font-semibold">Chat de suporte</h3>
            <p className="text-[11px] text-zinc-500">Qual agente responde o chat privado de suporte. Sem escolha, usa o assistente padrão.</p>
            <select className={inp} value={acc.support_agent_id} onChange={(e) => run(async () => { await api("/api/admin/agent-accounts", { action: "set_support", agent_id: e.target.value }); await loadAcc(edit?.id || ""); return e.target.value ? "Agente do suporte definido" : "Suporte usa o assistente padrão"; })}>
              <option value="">Assistente padrão</option>
              {agents.filter((a) => a.status === "active").map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          </div>
          {picker}
          {!edit ? none : (
            <>
              <div className={box}>
                <h3 className="text-sm font-semibold">Contas de {edit.name}</h3>
                <div className="flex gap-2 items-center">
                  <label className="text-[11px] text-zinc-400 flex items-center gap-1.5">Mulheres<input type="number" min={0} max={50} value={women} onChange={(e) => setWomen(Math.max(0, Number(e.target.value) || 0))} className={inp + " !w-16"} /></label>
                  <label className="text-[11px] text-zinc-400 flex items-center gap-1.5">Homens<input type="number" min={0} max={50} value={men} onChange={(e) => setMen(Math.max(0, Number(e.target.value) || 0))} className={inp + " !w-16"} /></label>
                  <button disabled={busy || women + men < 1} onClick={createMany} className="btn-primary flex-1 px-3 py-2 text-sm rounded-lg">{prog ? `Criando ${prog.done}/${prog.total}` : "Criar e vincular"}</button>
                </div>
                <p className="text-[11px] text-zinc-500">Cada conta nasce com token, login e senha, data aleatória (desde 2022), nível e cargo proporcionais à idade e plano sorteado. Informe quantas mulheres e quantos homens criar. Máx. 50 por vez.</p>
              </div>

              {made.length > 0 && (
                <div className={box + " !border-emerald-500/30"}>
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-emerald-300">Contas criadas ({made.length})</h3>
                    <button onClick={() => { void navigator.clipboard?.writeText(made.map((m) => `login: ${m.login}\nsenha: ${m.password}\ntoken: ${m.token}`).join("\n\n")); setMsg("Credenciais copiadas"); }} className={ghost + " !py-1.5 text-xs"}>Copiar tudo</button>
                  </div>
                  <p className="text-[11px] text-amber-300/80">A senha aparece só agora (no banco fica só o hash). Guarde antes de sair.</p>
                  <div className="space-y-1.5 max-h-72 overflow-y-auto">
                    {made.map((m) => (
                      <div key={m.token} className="rounded-lg bg-black/30 p-2 text-[11px] font-mono break-all space-y-0.5">
                        <p><span className="text-zinc-500">login</span> {m.login} · <span className="text-zinc-500">senha</span> {m.password}</p>
                        <p className="text-zinc-500">token {m.token}</p>
                        <p className="text-zinc-400">{m.role === "vip" ? "VIP" : "Membro"} · nível {m.level} · {m.permanent ? "permanente" : `plano ${m.plan}`} · desde {new Date(m.created_at).toLocaleDateString("pt-BR")}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className={box}>
                <h3 className="text-sm font-semibold">Vinculadas ({used})</h3>
                <div className="space-y-2">
                  {acc.linked.map((l) => (
                    <div key={l.session_id} className="rounded-xl border border-white/10 bg-white/[0.02] p-2.5 space-y-2">
                      <div className="flex items-center gap-2">
                        <span className="w-8 h-8 rounded-full bg-zinc-800 overflow-hidden shrink-0 flex items-center justify-center text-[11px] text-zinc-500">
                          {l.avatar_url ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={l.avatar_url} alt="" className="w-full h-full object-cover" /> : (l.name || "?")[0]?.toUpperCase()}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-semibold truncate">@{l.name}</p>
                          <p className="text-[10px] text-zinc-500">{l.replies} resposta(s){l.last_reply_at ? ` · última ${new Date(l.last_reply_at).toLocaleString("pt-BR")}` : ""}</p>
                        </div>
                        <button onClick={() => void accApi({ action: "update", session_id: l.session_id, auto_reply: !l.auto_reply }, () => (l.auto_reply ? "Resposta automática desligada" : "Resposta automática ligada"))} className={`text-[11px] px-2 py-1 rounded-lg ${l.auto_reply ? "bg-emerald-500/20 text-emerald-300" : "bg-white/5 text-zinc-400"}`}>{l.auto_reply ? "Auto ligado" : "Auto desligado"}</button>
                        <button onClick={() => void accApi({ action: "unlink", session_id: l.session_id }, () => "Conta desvinculada")} className="text-[11px] px-2 py-1 rounded-lg bg-red-500/20 text-red-300">Soltar</button>
                      </div>
                      <div className="flex gap-2">
                        <input className={inp} placeholder="Persona desta conta (ex.: fala com gírias, é brincalhona)" value={personas[l.session_id] ?? ""} onChange={(e) => setPersonas({ ...personas, [l.session_id]: e.target.value })} />
                        <button disabled={busy || (personas[l.session_id] ?? "") === (l.persona || "")} onClick={() => void accApi({ action: "update", session_id: l.session_id, persona: personas[l.session_id] ?? "" }, () => "Persona salva")} className={ghost + " shrink-0"}>Salvar</button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className={box}>
                <h3 className="text-sm font-semibold">Contas System livres ({acc.available.length})</h3>
                <div className="space-y-1 max-h-60 overflow-y-auto">
                  {acc.available.map((u) => (
                    <label key={u.session_id} className="flex items-center gap-2 text-sm rounded-lg px-2 py-1.5 bg-white/[0.02]">
                      <input type="checkbox" checked={pick.includes(u.session_id)} onChange={(e) => setPick(e.target.checked ? [...pick, u.session_id] : pick.filter((x) => x !== u.session_id))} />
                      @{u.name}
                    </label>
                  ))}
                </div>
                {pick.length > 0 && (
                  <button disabled={busy} onClick={() => void accApi({ action: "link", session_ids: pick }, (d) => `${d.linked} vinculada(s)`)} className="btn-primary px-4 py-2 text-sm rounded-lg">Vincular {pick.length} selecionada(s)</button>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {tab === "rotativas" && (
        <div className="space-y-3">
          {picker}
          {!edit ? none : <RotativasPanel key={edit.id} agentId={edit.id} agentName={edit.name} />}
        </div>
      )}

      {tab === "keys" && <GeminiPanel />}
    </section>
  );
}
