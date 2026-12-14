"use client";

/* eslint-disable @typescript-eslint/no-explicit-any */
import { useCallback, useEffect, useState } from "react";
import { Msg } from "./msg";

const H = { "Content-Type": "application/json" };
const box = "rounded-xl border border-white/10 bg-[#141414] p-4 space-y-3";
const inp = "w-full px-3 py-2 rounded-lg bg-black/40 border border-white/10 text-sm";
const lab = "text-[11px] text-zinc-500 block space-y-1";
const ghost = "px-3 py-2 text-sm rounded-lg border border-white/10 active:scale-95 transition disabled:opacity-40";

async function api(url: string, body?: unknown) {
  const r = await fetch(url, body ? { method: "POST", headers: H, body: JSON.stringify(body) } : { cache: "no-store" });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || d.message || "HTTP " + r.status);
  return d;
}

const FIELDS: { k: string; label: string; hint: string }[] = [
  { k: "disconnect_count", label: "Contas por rodada (desconectar)", hint: "quantas saem juntas" },
  { k: "online_min", label: "Minutos online até desconectar", hint: "tempo que a conta fica conectada" },
  { k: "disconnect_gap_sec", label: "Intervalo entre desconexões (seg)", hint: "para não cair tudo de uma vez" },
  { k: "connect_count", label: "Contas por rodada (conectar)", hint: "quantas entram juntas" },
  { k: "offline_min", label: "Minutos offline até conectar", hint: "tempo que a conta fica desconectada" },
  { k: "connect_gap_sec", label: "Intervalo entre conexões (seg)", hint: "para não entrar tudo de uma vez" },
  { k: "max_online", label: "Máx. conectadas ao mesmo tempo", hint: "0 = sem limite" },
  { k: "start_online", label: "Começa com quantas conectadas", hint: "ao criar as contas (0 = todas offline)" },
  { k: "jitter_pct", label: "Variação aleatória (%)", hint: "sorteia ± nos tempos" },
];

export function RotativasPanel({ agentId, agentName }: { agentId: string; agentName: string }) {
  const [cfg, setCfg] = useState<any>(null);
  const [accounts, setAccounts] = useState<any[]>([]);
  const [women, setWomen] = useState(3);
  const [men, setMen] = useState(2);
  const [prog, setProg] = useState<{ done: number; total: number } | null>(null);
  const [made, setMade] = useState<any[]>([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");

  const load = useCallback(async () => {
    try {
      const r = await api("/api/admin/agent-rotation?agent_id=" + encodeURIComponent(agentId));
      setCfg((cur: any) => cur || r.config);
      setAccounts(r.accounts || []);
    } catch (e) {
      setMsg("Erro: " + (e as Error).message);
    }
  }, [agentId]);
  useEffect(() => { setCfg(null); setMade([]); void load(); }, [load]);
  useEffect(() => { const t = setInterval(() => { void api("/api/admin/agent-rotation?agent_id=" + encodeURIComponent(agentId)).then((r) => setAccounts(r.accounts || [])).catch((e) => setMsg("Erro ao atualizar rotação: " + ((e as Error).message || "falha"))); }, 15000); return () => clearInterval(t); }, [agentId]);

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

  const createMany = () => {
    const total = Math.min(50, women + men);
    const plan = [...Array(Math.min(women, 50)).fill("f"), ...Array(Math.min(men, 50)).fill("m")].slice(0, total);
    void run(async () => {
      const all: any[] = [];
      setProg({ done: 0, total });
      try {
        for (let i = 0; i < plan.length; i++) {
          const d = await api("/api/admin/agent-rotation", { action: "create_link", agent_id: agentId, women: plan[i] === "f" ? 1 : 0, men: plan[i] === "m" ? 1 : 0 });
          all.push(...(d.accounts || []));
          setProg({ done: i + 1, total });
        }
      } finally {
        setProg(null);
        setMade(all);
      }
      return `${all.length} conta(s) rotativa(s) criada(s) e vinculada(s)`;
    });
  };

  const saveCfg = (next: any) => run(async () => {
    const d = await api("/api/admin/agent-rotation", { action: "save_config", agent_id: agentId, config: next });
    setCfg(d.config);
    return next.enabled ? "Rotação ligada" : "Configuração salva";
  });

  const online = accounts.filter((a) => a.rot_online).length;
  const when = (iso: string | null) => (iso ? new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : "-");

  return (
    <section className="space-y-3">
      <Msg text={msg} />
      <div className={box}>
        <div className="flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold">Contas rotativas de {agentName}</h3>
            <p className="text-[11px] text-zinc-500">As contas entram e saem do ar em rodadas, sem ficar online o tempo todo.</p>
          </div>
          {cfg && (
            <button disabled={busy} onClick={() => void saveCfg({ ...cfg, enabled: !cfg.enabled })} className={`text-[11px] px-3 py-1.5 rounded-lg shrink-0 ${cfg.enabled ? "bg-emerald-500/20 text-emerald-300" : "bg-white/5 text-zinc-400"}`}>{cfg.enabled ? "Ligada" : "Desligada"}</button>
          )}
        </div>
        {cfg && (
          <>
            <div className="grid grid-cols-2 gap-2">
              {FIELDS.map((f) => (
                <label key={f.k} className={lab}>
                  {f.label}
                  <input type="number" min={0} className={inp} value={cfg[f.k]} onChange={(e) => setCfg({ ...cfg, [f.k]: e.target.value === "" ? "" : Number(e.target.value) })} />
                  <span className="text-[10px] text-zinc-600">{f.hint}</span>
                </label>
              ))}
            </div>
            <button disabled={busy} onClick={() => void saveCfg(cfg)} className="btn-primary w-full px-3 py-3 text-sm rounded-xl">Salvar configuração</button>
          </>
        )}
      </div>

      {(
        <div className={box}>
          <h3 className="text-sm font-semibold">Criar contas rotativas</h3>
          <div className="flex gap-2 items-center">
            <label className="text-[11px] text-zinc-400 flex items-center gap-1.5">Mulheres<input type="number" min={0} max={50} value={women} onChange={(e) => setWomen(Math.max(0, Number(e.target.value) || 0))} className={inp + " !w-16"} /></label>
            <label className="text-[11px] text-zinc-400 flex items-center gap-1.5">Homens<input type="number" min={0} max={50} value={men} onChange={(e) => setMen(Math.max(0, Number(e.target.value) || 0))} className={inp + " !w-16"} /></label>
            <button disabled={busy || women + men < 1} onClick={createMany} className="btn-primary flex-1 px-3 py-2 text-sm rounded-lg">{prog ? `Criando ${prog.done}/${prog.total}` : "Criar e vincular"}</button>
          </div>
          <p className="text-[11px] text-zinc-500">Mesma criação das contas normais, vinculadas ao agente. Com a rotação ligada, seguem os horários configurados; desligada, ficam no modo normal da IA. Máx. 50 por vez.</p>
        </div>
      )}

      {made.length > 0 && (
        <div className={box + " !border-emerald-500/30"}>
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-emerald-300">Contas criadas ({made.length})</h3>
            <button onClick={() => { void navigator.clipboard?.writeText(made.map((m) => `login: ${m.login}\nsenha: ${m.password}\ntoken: ${m.token}`).join("\n\n")); setMsg("Credenciais copiadas"); }} className={ghost + " !py-1.5 text-xs"}>Copiar tudo</button>
          </div>
          <p className="text-[11px] text-amber-300/80">A senha aparece só agora (no banco fica só o hash). Guarde antes de sair.</p>
        </div>
      )}

      <div className={box}>
        <h3 className="text-sm font-semibold">Rotativas ({accounts.length}) · online agora {online}</h3>
        <div className="space-y-1.5">
          {accounts.map((l) => (
            <div key={l.session_id} className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.02] p-2.5">
              <span className="w-8 h-8 rounded-full bg-zinc-800 overflow-hidden shrink-0 flex items-center justify-center text-[11px] text-zinc-500">
                {l.avatar_url ? /* eslint-disable-next-line @next/next/no-img-element */ <img src={l.avatar_url} alt="" className="w-full h-full object-cover" /> : (l.name || "?")[0]?.toUpperCase()}
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold truncate">@{l.name}</p>
                <p className="text-[10px] text-zinc-500">{l.rot_online ? "desconecta" : "conecta"} às {when(l.rot_next_at)}</p>
              </div>
              <span className={`text-[11px] px-2 py-1 rounded-lg ${l.rot_online ? "bg-emerald-500/20 text-emerald-300" : "bg-white/5 text-zinc-400"}`}>{l.rot_online ? "Online" : "Offline"}</span>
              <button disabled={busy} onClick={() => void run(async () => { await api("/api/admin/agent-rotation", { action: "unlink", session_id: l.session_id }); return "Conta desvinculada"; })} className="text-[11px] px-2 py-1 rounded-lg bg-red-500/20 text-red-300">Soltar</button>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
