"use client";

import { Msg } from "./msg";
import { useCallback, useEffect, useRef, useState } from "react";
import { Plus, Trash2, Save, Send, Check, XCircle } from "lucide-react";
import { brl, finalPrice } from "@/lib/plans";

const H = { "Content-Type": "application/json" };
const box = "rounded-xl border border-white/10 bg-[#141414] p-4 space-y-3";
const inp = "w-full px-3 py-2 rounded-lg bg-black/40 border border-white/10 text-sm";
const err = (e: unknown) => (e instanceof Error ? e.message : String(e));
const fmt = (s?: string | null) => (s ? new Date(s.includes("T") ? s : s.replace(" ", "T") + "Z").toLocaleString("pt-BR") : "—");

/* ───────────── Gateway / SyncPay ───────────── */
type Pay = { id: string; plan_id: string; amount: number; status: string; payer_name: string; created_at: string; paid_at: string | null };

export function GatewayPanel() {
  const [f, setF] = useState({ client_id: "", client_secret: "", base_url: "" });
  const [info, setInfo] = useState<{ configured: boolean; secret_set: boolean; webhook_url: string; client_hint: string; secret_hint: string }>({ configured: false, secret_set: false, webhook_url: "", client_hint: "", secret_hint: "" });
  const [editing, setEditing] = useState(false);
  const [test, setTest] = useState("");
  const [pays, setPays] = useState<Pay[]>([]);
  const [msg, setMsg] = useState("");

  const load = useCallback(async () => {
    const r = await fetch("/api/admin/gateway");
    const d = await r.json();
    if (!r.ok) return setMsg(d.error || "Erro");
    setF((x) => ({ ...x, client_id: d.client_id, base_url: d.base_url }));
    setInfo({ configured: d.configured, secret_set: d.secret_set, webhook_url: d.webhook_url, client_hint: d.client_hint, secret_hint: d.secret_hint });
    setPays(d.payments || []);
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  async function save() {
    setMsg("");
    try {
      const r = await fetch("/api/admin/gateway", { method: "POST", headers: H, body: JSON.stringify(f) });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error);
      setF((x) => ({ ...x, client_secret: "" }));
      setMsg("Chaves salvas.");
      setEditing(false);
      void load();
    } catch (e) {
      setMsg("Erro: " + err(e));
    }
  }

  async function runTest() {
    setTest("Testando...");
    const r = await fetch("/api/admin/gateway", { method: "POST", headers: H, body: JSON.stringify({ test: true }) });
    const d = await r.json();
    setTest(d.ok ? "Conexão OK com a SyncPay." : "Falhou: " + (d.error || "erro"));
  }

  const connected = info.configured && !editing;
  return (
    <section className="space-y-4">
      <div className={box}>
        <h2 className="text-sm font-semibold flex items-center gap-2">
          SyncPay — chaves da API
          {info.configured && <span className="text-[10px] px-2 py-0.5 rounded-full bg-green-600/20 text-green-300">Conectado</span>}
        </h2>
        {connected && (
          <>
            <p className="text-xs text-zinc-400">Client ID {info.client_hint} • Secret {info.secret_hint} — salvos no banco.</p>
            <div className="flex gap-2">
              <button onClick={runTest} className="text-xs px-3 py-1.5 rounded-lg border border-white/10">Testar conexão</button>
              <button onClick={() => setEditing(true)} className="text-xs px-3 py-1.5 rounded-lg border border-white/10">Trocar chaves</button>
            </div>
            {test && <p className="text-xs text-pink-300">{test}</p>}
            <div className="text-xs text-zinc-400 break-all">Webhook: <span className="text-pink-300">{info.webhook_url}</span></div>
          </>
        )}
        {!connected && <>
        <input className={inp} placeholder="Client ID" value={f.client_id} onChange={(e) => setF({ ...f, client_id: e.target.value })} />
        <input className={inp} type="password" placeholder={info.secret_set ? "Client Secret (salvo — preencha só para trocar)" : "Client Secret"} value={f.client_secret} onChange={(e) => setF({ ...f, client_secret: e.target.value })} />
        <input className={inp} placeholder="URL base da API" value={f.base_url} onChange={(e) => setF({ ...f, base_url: e.target.value })} />
        <div className="text-xs text-zinc-400 break-all">
          Webhook (já enviado em cada cobrança): <span className="text-pink-300">{info.webhook_url}</span>
        </div>
        <div className="text-xs text-zinc-500">
        </div>
        <button onClick={save} className="btn-primary px-4 py-2 text-sm rounded-lg flex items-center gap-2">
          <Save className="w-4 h-4" /> {info.configured ? "Atualizar chaves" : "Conectar"}
        </button>
        </>}
        <Msg text={msg} className="text-xs text-pink-300" />
      </div>
      <PlansEditor />
      <div className={box}>
        <h2 className="text-sm font-semibold">Pagamentos recentes</h2>
        {!pays.length && <p className="text-xs text-zinc-500">Nenhum pagamento ainda.</p>}
        {pays.map((p) => (
          <div key={p.id} className="flex items-center justify-between text-xs border-b border-white/5 pb-2">
            <span>
              {p.payer_name} • {p.plan_id} • {brl(p.amount)}
              <span className="block text-zinc-500">{fmt(p.created_at)}</span>
            </span>
            <span className={p.status === "paid" ? "text-green-400" : "text-zinc-400"}>{p.status === "paid" ? "pago" : "pendente"}</span>
          </div>
        ))}
      </div>
    </section>
  );
}

/* ───────────── Checklist (grátis) ───────────── */
type CardT = { id: string; title: string; text: string | null; media_url: string | null; media_type: string; link_url?: string | null; is_active: boolean };
type Req = { id: string; status: string; created_at: string; session_id: string; ip: string | null; days: number | null };

export function ChecklistPanel() {
  const [cards, setCards] = useState<CardT[]>([]);
  const [reqs, setReqs] = useState<Req[]>([]);
  const [f, setF] = useState({ title: "", text: "", media_url: "", media_type: "image", link_url: "" });
  const [days, setDays] = useState(30);
  const [sending, setSending] = useState(false);
  const [msg, setMsg] = useState("");

  const load = useCallback(async () => {
    const r = await fetch("/api/admin/checklist");
    const d = await r.json();
    if (!r.ok) return setMsg(d.error || "Erro");
    setCards(d.cards || []);
    setReqs(d.requests || []);
  }, []);
  useEffect(() => {
    void load();
    const t = setInterval(load, 10000);
    return () => clearInterval(t);
  }, [load]);

  // Envia o arquivo do aparelho para o carimbo Checklist e preenche a mídia do card
  async function uploadMedia(file: File) {
    setSending(true);
    setMsg("Enviando mídia…");
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("target", "checklist");
      const r = await fetch("/api/admin/upload", { method: "POST", body: fd });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || `HTTP ${r.status}`);
      setF((x) => ({ ...x, media_url: d.url, media_type: d.type === "video" ? "video" : "image" }));
      setMsg("Mídia enviada.");
    } catch (e) {
      setMsg("Erro: " + err(e));
    } finally {
      setSending(false);
    }
  }

  async function call(method: string, body?: unknown, qs = "") {
    const r = await fetch("/api/admin/checklist" + qs, { method, headers: H, body: body ? JSON.stringify(body) : undefined });
    const d = await r.json();
    if (!r.ok) setMsg("Erro: " + (d.error || r.status));
    await load();
  }

  return (
    <section className="space-y-4">
      <div className={box}>
        <h2 className="text-sm font-semibold flex items-center gap-2">
          <Plus className="w-4 h-4 text-pink-400" /> Novo card (etapa)
        </h2>
        <input className={inp} placeholder="Título (ex.: Siga no Instagram)" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
        <textarea className={inp} rows={3} placeholder="Texto da etapa" value={f.text} onChange={(e) => setF({ ...f, text: e.target.value })} />
        <div className="flex gap-2">
          <input className={inp} placeholder="URL da mídia (imagem ou vídeo) — opcional" value={f.media_url} onChange={(e) => setF({ ...f, media_url: e.target.value })} />
          <select className="px-3 py-2 rounded-lg bg-black/40 border border-white/10 text-sm" value={f.media_type} onChange={(e) => setF({ ...f, media_type: e.target.value })}>
            <option value="image">Imagem</option>
            <option value="video">Vídeo</option>
          </select>
        </div>
        <label className={`block text-center text-sm px-3 py-2 rounded-lg border border-dashed border-white/20 cursor-pointer ${sending ? "opacity-50 pointer-events-none" : ""}`}>
          {sending ? "Enviando…" : "Enviar imagem ou vídeo do aparelho"}
          <input
            type="file"
            accept="image/*,video/*"
            className="hidden"
            disabled={sending}
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) void uploadMedia(file);
            }}
          />
        </label>
        <input className={inp} placeholder="Link de redirecionamento (ex.: Instagram) — botão com o título" value={f.link_url} onChange={(e) => setF({ ...f, link_url: e.target.value })} />
        <button
          onClick={async () => {
            if (!f.title.trim()) return setMsg("Informe o título");
            await call("POST", f);
            setF({ title: "", text: "", media_url: "", media_type: "image", link_url: "" });
          }}
          disabled={sending}
          className="btn-primary px-4 py-2 text-sm rounded-lg disabled:opacity-50"
        >
          Adicionar card
        </button>
        <Msg text={msg} className="text-xs text-pink-300" />
      </div>

      <div className={box}>
        <h2 className="text-sm font-semibold">Cards ({cards.length})</h2>
        {cards.map((c, i) => (
          <div key={c.id} className="flex items-center gap-3 text-sm border-b border-white/5 pb-2">
            <span className="flex-1 min-w-0">
              <b>Etapa {i + 1}:</b> {c.title}
              <span className="block text-xs text-zinc-500 truncate">{c.text}</span>
              {c.media_url && <span className="block text-xs text-zinc-500 truncate">{c.media_type}: {c.media_url}</span>}
              {c.link_url && <span className="block text-xs text-sky-400/80 truncate">→ {c.link_url}</span>}
            </span>
            <button onClick={() => call("PATCH", { id: c.id, is_active: !c.is_active })} className="text-xs px-2 py-1 rounded border border-white/10">
              {c.is_active ? "Ativo" : "Oculto"}
            </button>
            <button onClick={() => confirm("Excluir card?") && call("DELETE", undefined, `?id=${c.id}`)} aria-label="Excluir">
              <Trash2 className="w-4 h-4 text-red-400" />
            </button>
          </div>
        ))}
      </div>

      <div className={box}>
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold">Pedidos grátis (liberação manual)</h2>
          <label className="text-xs text-zinc-400 flex items-center gap-2">
            Dias
            <input type="number" min={1} className="w-16 px-2 py-1 rounded bg-black/40 border border-white/10" value={days} onChange={(e) => setDays(Number(e.target.value))} />
          </label>
        </div>
        {!reqs.length && <p className="text-xs text-zinc-500">Nenhum pedido.</p>}
        {reqs.map((r) => (
          <div key={r.id} className="flex items-center gap-2 text-xs border-b border-white/5 pb-2">
            <span className="flex-1 min-w-0">
              {r.ip || "—"} • token {r.session_id?.slice(0, 8)}
              <span className="block text-zinc-500">{fmt(r.created_at)} • {r.status}{r.days ? ` (${r.days}d)` : ""}</span>
            </span>
            {r.status === "pending" && (
              <>
                <button onClick={() => call("PATCH", { request_id: r.id, action: "approve", days })} className="px-2 py-1 rounded bg-green-600/30 text-green-300 flex items-center gap-1">
                  <Check className="w-3.5 h-3.5" /> Liberar
                </button>
                <button onClick={() => call("PATCH", { request_id: r.id, action: "reject" })} className="px-2 py-1 rounded bg-red-600/20 text-red-300 flex items-center gap-1">
                  <XCircle className="w-3.5 h-3.5" /> Recusar
                </button>
              </>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}

/* ───────────── Chat em tempo real ───────────── */
type Conv = { session_id: string; last_at: string; last_text: string; last_sender: string; plan: string | null; expires_at: string | null; permanent: number | null };
type Msg = { id: string; sender: "user" | "admin"; text: string; created_at: string };

export function ChatPanel() {
  const [convs, setConvs] = useState<Conv[]>([]);
  const [sid, setSid] = useState("");
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [text, setText] = useState("");
  const last = useRef("");

  useEffect(() => {
    const pull = async () => {
      const r = await fetch("/api/admin/chat", { cache: "no-store" }).catch(() => null);
      if (r?.ok) setConvs((await r.json()).conversations || []);
    };
    void pull();
    const t = setInterval(pull, 3000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    if (!sid) return;
    last.current = "";
    setMsgs([]);
    let stop = false;
    const pull = async () => {
      const r = await fetch(`/api/admin/chat?sid=${sid}&after=${encodeURIComponent(last.current)}`, { cache: "no-store" }).catch(() => null);
      if (!r?.ok || stop) return;
      const list: Msg[] = (await r.json()).messages || [];
      if (list.length) {
        last.current = list[list.length - 1].created_at;
        setMsgs((m) => [...m, ...list.filter((x) => !m.some((y) => y.id === x.id))]);
      }
    };
    void pull();
    const t = setInterval(pull, 2000);
    return () => {
      stop = true;
      clearInterval(t);
    };
  }, [sid]);

  async function resetPass() {
    if (!sid || !confirm("Gerar senha provisória para este token e enviar no chat?")) return;
    const r = await fetch("/api/admin/password", { method: "POST", headers: H, body: JSON.stringify({ sid }) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) alert(d.error || "Erro ao redefinir");
  }

  async function send() {
    const v = text.trim();
    if (!v || !sid) return;
    setText("");
    await fetch("/api/admin/chat", { method: "POST", headers: H, body: JSON.stringify({ sid, text: v }) });
  }

  return (
    <section className="grid md:grid-cols-[280px_1fr] gap-4">
      <div className={`${box} max-h-[70dvh] overflow-y-auto`}>
        <h2 className="text-sm font-semibold">Conversas (token do usuário)</h2>
        {!convs.length && <p className="text-xs text-zinc-500">Nenhuma mensagem ainda.</p>}
        {convs.map((c) => (
          <button key={c.session_id} onClick={() => setSid(c.session_id)} className={`w-full text-left rounded-lg border p-2 text-xs ${sid === c.session_id ? "border-pink-500/50 bg-pink-600/10" : "border-white/10"}`}>
            <span className="font-mono text-pink-300">{c.session_id.slice(0, 8)}</span>
            <span className="text-zinc-500"> • {c.permanent ? "permanente" : c.plan || "—"}</span>
            <span className={`block truncate ${c.last_sender === "user" ? "text-white" : "text-zinc-500"}`}>{c.last_text}</span>
          </button>
        ))}
      </div>
      <div className={box}>
        {!sid ? (
          <p className="text-xs text-zinc-500">Selecione uma conversa.</p>
        ) : (
          <>
            <div className="flex items-start gap-2">
              <p className="flex-1 text-xs text-zinc-500 break-all">Token: {sid}</p>
              <button onClick={resetPass} className="shrink-0 text-[11px] px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/15">Redefinir senha</button>
            </div>
            <div className="h-80 overflow-y-auto space-y-2 text-sm">
              {msgs.map((m) => (
                <div key={m.id} className={`px-3 py-2 rounded-xl max-w-[85%] whitespace-pre-wrap break-words ${m.sender === "admin" ? "ml-auto bg-pink-600/30" : "bg-white/5"}`}>
                  {m.text}
                </div>
              ))}
            </div>
            <div className="flex gap-2">
              <input className={inp} placeholder="Responder..." value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === "Enter" && send()} />
              <button onClick={send} className="p-2 rounded-lg bg-pink-600" aria-label="Enviar">
                <Send className="w-4 h-4" />
              </button>
            </div>
          </>
        )}
      </div>
    </section>
  );
}

/* ───────────── Planos e descontos ───────────── */
type PlanRow = { id: string; label: string; days: number | null; price: number; discount_percent: number; is_active: boolean };

function PlansEditor() {
  const [plans, setPlans] = useState<PlanRow[]>([]);
  const [msg, setMsg] = useState("");
  const load = useCallback(async () => {
    const r = await fetch("/api/admin/plans");
    const d = await r.json();
    if (r.ok) setPlans(d.plans || []);
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  const edit = (id: string, patch: Partial<PlanRow>) => setPlans((l) => l.map((p) => (p.id === id ? { ...p, ...patch } : p)));

  async function save(p: PlanRow, position: number) {
    setMsg("");
    const r = await fetch("/api/admin/plans", { method: "POST", headers: H, body: JSON.stringify({ ...p, position }) });
    const d = await r.json();
    setMsg(r.ok ? `"${p.label}" salvo.` : "Erro: " + d.error);
    void load();
  }

  async function add() {
    const r = await fetch("/api/admin/plans", { method: "POST", headers: H, body: JSON.stringify({ label: "Novo plano", price: 10, days: 30, position: plans.length + 1 }) });
    if (r.ok) void load();
  }

  async function del(id: string) {
    if (!confirm("Excluir plano?")) return;
    await fetch(`/api/admin/plans?id=${id}`, { method: "DELETE" });
    void load();
  }

  const n = "px-2 py-1.5 rounded bg-black/40 border border-white/10 text-sm w-full";
  return (
    <div className={box}>
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold">Planos e descontos</h2>
        <button onClick={add} className="text-xs px-3 py-1.5 rounded-lg border border-white/10 flex items-center gap-1">
          <Plus className="w-3.5 h-3.5" /> Plano
        </button>
      </div>
      <p className="text-xs text-zinc-500">Dias vazio ou 0 = permanente. O desconto (%) aparece no botão do plano com o preço antigo riscado.</p>
      {plans.map((p, i) => (
        <div key={p.id} className="grid grid-cols-2 sm:grid-cols-[1.4fr_80px_90px_80px_auto] gap-2 items-end border-b border-white/5 pb-3">
          <label className="text-[11px] text-zinc-500 col-span-2 sm:col-span-1">Nome
            <input className={n} value={p.label} onChange={(e) => edit(p.id, { label: e.target.value })} />
          </label>
          <label className="text-[11px] text-zinc-500">Dias
            <input className={n} type="number" min={0} value={p.days ?? 0} onChange={(e) => edit(p.id, { days: Number(e.target.value) || null })} />
          </label>
          <label className="text-[11px] text-zinc-500">Preço (R$)
            <input className={n} type="number" min={0} step="0.01" value={p.price} onChange={(e) => edit(p.id, { price: Number(e.target.value) })} />
          </label>
          <label className="text-[11px] text-zinc-500">Desconto %
            <input className={n} type="number" min={0} max={100} value={p.discount_percent} onChange={(e) => edit(p.id, { discount_percent: Number(e.target.value) })} />
          </label>
          <div className="flex items-center gap-2 col-span-2 sm:col-span-1">
            <span className="text-xs text-pink-300 whitespace-nowrap">{brl(finalPrice(p.price, p.discount_percent))}</span>
            <button onClick={() => edit(p.id, { is_active: !p.is_active })} className="text-xs px-2 py-1 rounded border border-white/10">{p.is_active ? "Ativo" : "Oculto"}</button>
            <button onClick={() => save(p, i + 1)} className="p-1.5 rounded bg-pink-600" aria-label="Salvar"><Save className="w-4 h-4" /></button>
            <button onClick={() => del(p.id)} aria-label="Excluir"><Trash2 className="w-4 h-4 text-red-400" /></button>
          </div>
        </div>
      ))}
      <Msg text={msg} className="text-xs text-pink-300" />
    </div>
  );
}

/* ───────────── Rodapé da landing ───────────── */
export function FooterEditor() {
  const [v, setV] = useState("");
  const [msg, setMsg] = useState("");
  useEffect(() => {
    fetch("/api/admin/kv")
      .then((r) => r.json())
      .then((d) => setV(d.footer_text ?? "OnlyFans - Privacy - FatalFans - Fansly - XVideos RED"))
      .catch(() => {});
  }, []);
  async function save() {
    const r = await fetch("/api/admin/kv", { method: "POST", headers: H, body: JSON.stringify({ footer_text: v }) });
    setMsg(r.ok ? "Rodapé salvo." : "Erro ao salvar");
  }
  return (
    <div className={box}>
      <h2 className="text-sm font-semibold">Texto do rodapé</h2>
      <input className={inp} value={v} maxLength={300} onChange={(e) => setV(e.target.value)} />
      <button onClick={save} className="btn-primary px-4 py-2 text-sm rounded-lg flex items-center gap-2">
        <Save className="w-4 h-4" /> Salvar rodapé
      </button>
      <Msg text={msg} className="text-xs text-pink-300" />
    </div>
  );
}

/* ───────────── Usuários (perfil por token) ───────────── */
type U = {
  session_id: string; name: string; role: string; verified?: number; source: string | null; created_at: string;
  avatar_url?: string | null; last_seen?: string | null; chat_at?: string | null;
  ip: string | null; plan: string | null; expires_at: string | null; permanent: number | null;
  likes: number; comments: number; views: number; completed: number; paid: number;
};
type Detail = {
  comments: { id: string; media_id: string; text: string; is_hidden: boolean; created_at: string }[];
  payments: { plan_id: string; amount: number; status: string; created_at: string }[];
  views: { media_id: string; views: number; completed: number; max_percent: number; watch_seconds: number }[];
};
type ChatMsg = { id: string; sender: string; text: string; created_at: string };
const ROLES = { visitor: "Visitante", member: "Membro", vip: "VIP", support: "Suporte", mod: "Moderador", admin: "ADM", staff: "Suporte" } as Record<string, string>;
const ONLINE_MS = 5 * 60 * 1000;
function isOnline(u: U) {
  const t = u.chat_at || u.last_seen;
  if (!t) return false;
  const ms = Date.parse(t.includes("T") ? t : t.replace(" ", "T") + "Z");
  return Number.isFinite(ms) && Date.now() - ms < ONLINE_MS;
}
function sessLabel(u: U) {
  if (u.permanent) return "permanente";
  if (u.expires_at && new Date(u.expires_at) > new Date()) return "até " + fmt(u.expires_at);
  return "expirado";
}

export function UsersPanel() {
  const [tab, setTab] = useState<"users" | "system">("users");
  const [users, setUsers] = useState<U[]>([]);
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState<"all" | "online" | "offline">("all");
  const [sel, setSel] = useState<U | null>(null);
  const [det, setDet] = useState<Detail | null>(null);
  const [chatSid, setChatSid] = useState<string | null>(null);
  const [chatMsgs, setChatMsgs] = useState<ChatMsg[]>([]);
  const [chatText, setChatText] = useState("");
  const [days, setDays] = useState(30);
  const [mins, setMins] = useState(10);
  const [msg, setMsg] = useState("");
  const [creating, setCreating] = useState(false);
  const [newHandle, setNewHandle] = useState("");
  const [showTime, setShowTime] = useState(false);
  const [upBusy, setUpBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const chatLast = useRef("");

  const load = useCallback(async () => {
    const r = await fetch("/api/admin/users");
    const d = await r.json();
    if (!r.ok) return setMsg(d.error || "Erro");
    setUsers(d.users || []);
  }, []);
  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    if (!chatSid) return;
    chatLast.current = "";
    setChatMsgs([]);
    let stop = false;
    const pull = async () => {
      const r = await fetch(`/api/admin/chat?sid=${chatSid}&after=${encodeURIComponent(chatLast.current)}`, { cache: "no-store" }).catch(() => null);
      if (!r?.ok || stop) return;
      const list: ChatMsg[] = (await r.json()).messages || [];
      if (list.length) {
        chatLast.current = list[list.length - 1].created_at;
        setChatMsgs((m) => [...m, ...list.filter((x) => !m.some((y) => y.id === x.id))]);
      }
    };
    void pull();
    const t = setInterval(pull, 2000);
    return () => { stop = true; clearInterval(t); };
  }, [chatSid]);

  const open = useCallback(async (u: U) => {
    setSel(u);
    setDet(null);
    const r = await fetch(`/api/admin/users?sid=${u.session_id}`);
    if (r.ok) setDet(await r.json());
  }, []);

  async function act(body: Record<string, unknown>) {
    setMsg("");
    const r = await fetch("/api/admin/users", { method: "PATCH", headers: H, body: JSON.stringify(body) });
    const d = await r.json();
    if (!r.ok) setMsg("Erro: " + d.error);
    else setMsg("OK");
    await load();
    if (sel) {
      const r2 = await fetch(`/api/admin/users?sid=${sel.session_id}`);
      if (r2.ok) setDet(await r2.json());
    }
  }

  async function removeUsers(body: { sid?: string; all?: "users" | "system" }) {
    setMsg("");
    const r = await fetch("/api/admin/users", { method: "DELETE", headers: H, body: JSON.stringify(body) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) setMsg("Erro: " + (d.error || "falha"));
    else { setMsg(`Apagado: ${d.removed ?? 0} usuário(s)`); setSel(null); setDet(null); }
    await load();
  }
  function delOne(u: U) {
    if (confirm(`Apagar @${u.name} e todos os posts dele? Não dá para desfazer.`)) void removeUsers({ sid: u.session_id });
  }
  function clearAll(which: "users" | "system") {
    const n = users.filter((u) => ((u.source || "") === "system") === (which === "system")).length;
    if (!n) return setMsg("Nenhum usuário para limpar.");
    const t = prompt(`Apagar ${n} usuário(s) e todos os posts deles? Não dá para desfazer. Digite LIMPAR para confirmar.`);
    if (t === "LIMPAR") void removeUsers({ all: which });
  }

  async function sendChat() {
    const v = chatText.trim();
    if (!v || !chatSid) return;
    setChatText("");
    await fetch("/api/admin/chat", { method: "POST", headers: H, body: JSON.stringify({ sid: chatSid, text: v }) });
  }

  async function createSys() {
    const handle = newHandle.trim().replace(/\s+/g, "");
    if (handle.length < 2) return setMsg("Nome curto");
    setCreating(true);
    try {
      const r = await fetch("/api/admin/users", {
        method: "POST",
        headers: H,
        body: JSON.stringify({ name: handle, role: "member", source: "system", permanent: true, verified: true }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Falha");
      setNewHandle("");
      setMsg("Conta System criada · id " + (d.token || "").replace(/-/g, "").slice(0, 8));
      await load();
      setTab("system");
      if (d.user) {
        const u = { ...d.user, likes: 0, comments: 0, views: 0, completed: 0, paid: 0, ip: null } as U;
        setSel(u);
      }
    } catch (e) {
      setMsg("Erro: " + err(e));
    } finally {
      setCreating(false);
    }
  }

  async function squeeze(file: File): Promise<Blob> {
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, 512 / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * k);
    c.height = Math.round(bmp.height * k);
    c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
    return await new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("imagem inválida"))), "image/jpeg", 0.85));
  }

  async function uploadAvatar(file: File | undefined) {
    if (!file || !sel) return;
    setUpBusy(true);
    setMsg("");
    try {
      const blob = await squeeze(file);
      const fd = new FormData();
      fd.append("sid", sel.session_id);
      fd.append("file", new File([blob], "avatar.jpg", { type: "image/jpeg" }));
      const r = await fetch("/api/admin/user-avatar", { method: "POST", body: fd });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || "Falha no envio");
      setSel({ ...sel, avatar_url: d.avatar_url });
      setMsg("Foto atualizada");
      await load();
    } catch (e) {
      setMsg("Erro: " + err(e));
    } finally {
      setUpBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  async function downloadDados() {
    if (!sel) return;
    const r = await fetch(`/api/admin/users?sid=${sel.session_id}&dados=1`, { cache: "no-store" });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) return setMsg("Erro: " + (d.error || "falha"));
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(d, null, 2)], { type: "application/json" }));
    a.download = `dados-${d.login || sel.session_id.slice(0, 8)}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  async function resetPassword() {
    if (!sel || !confirm("Definir uma senha provisória para este usuário?")) return;
    const r = await fetch("/api/admin/password", { method: "POST", headers: H, body: JSON.stringify({ sid: sel.session_id }) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) return setMsg("Erro: " + (d.error || "falha"));
    setMsg("Senha provisória: " + d.password + " (também enviada no chat)");
  }

  const list = users.filter((u) => {
    if (tab === "system") {
      if ((u.source || "") !== "system") return false;
    } else {
      if ((u.source || "") === "system") return false;
    }
    if (q && !(u.name + u.session_id + (u.ip || "")).toLowerCase().includes(q.toLowerCase())) return false;
    if (tab === "users") {
      if (filter === "online") return isOnline(u);
      if (filter === "offline") return !isOnline(u);
    }
    return true;
  });
  const online = list.filter(isOnline);
  const offline = list.filter((u) => !isOnline(u));

  function Row({ u }: { u: U }) {
    const on = isOnline(u);
    const tid = (u.session_id || "").replace(/-/g, "").slice(0, 8);
    return (
      <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.03] px-2 py-1.5">
        <button onClick={() => open(u)} className="flex items-center gap-2 min-w-0 flex-1 text-left active:scale-[0.99] transition">
          <div className="relative shrink-0">
            <div className="w-9 h-9 rounded-full bg-zinc-800 overflow-hidden ring-1 ring-white/10">
              {u.avatar_url ? <img src={u.avatar_url} alt="" className="w-full h-full object-cover" /> : <span className="w-full h-full flex items-center justify-center text-[11px] text-zinc-500">{(u.name||"?")[0]?.toUpperCase()}</span>}
            </div>
            <span className={`absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full ring-2 ring-[#0b0b0b] ${on ? "bg-emerald-400" : "bg-zinc-600"}`} />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1">
              <span className="font-semibold text-sm truncate">@{u.name}</span>
              {u.verified ? <span className="text-sky-400 text-[10px]">✔</span> : null}
              <span className="text-[10px] px-1 py-0.5 rounded-full bg-white/5 text-zinc-400 shrink-0">{ROLES[u.role] || u.role}</span>
            </div>
            <div className="flex items-center gap-1.5 text-[10px] text-zinc-500">
              <span className="font-mono">{tid}</span>
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); void navigator.clipboard.writeText(u.session_id); }}
                className="px-1 py-0.5 rounded bg-white/5 hover:bg-white/10 text-[9px]"
              >copiar</button>
              <span className="truncate">· {sessLabel(u)}</span>
            </div>
          </div>
        </button>
        <button
          onClick={() => setChatSid(u.session_id)}
          className="shrink-0 h-8 px-2.5 rounded-lg bg-pink-600/30 text-pink-200 text-[11px] font-semibold active:scale-95"
          aria-label="Chat"
        >
          Chat
        </button>
        <button
          onClick={() => delOne(u)}
          className="shrink-0 h-8 px-2.5 rounded-lg bg-red-600/30 text-red-300 text-[11px] font-semibold active:scale-95"
          aria-label="Apagar usuário"
        >
          Apagar
        </button>
      </div>
    );
  }

  return (
    <section className="space-y-3 h-full flex flex-col min-h-0">
      <div className="flex gap-2 p-1 rounded-2xl bg-black/40 border border-white/10 shrink-0">
        <button onClick={() => setTab("users")} className={`flex-1 py-2 rounded-xl text-xs font-semibold active:scale-95 ${tab === "users" ? "bg-pink-600/30 text-pink-200" : "text-zinc-400"}`}>Usuários</button>
        <button onClick={() => setTab("system")} className={`flex-1 py-2 rounded-xl text-xs font-semibold active:scale-95 ${tab === "system" ? "bg-violet-600/30 text-violet-200" : "text-zinc-400"}`}>System</button>
      </div>

      {tab === "users" ? (
        <>
          <input className={inp + " shrink-0"} placeholder="Buscar…" value={q} onChange={(e) => setQ(e.target.value)} />
          <div className="flex gap-1.5 shrink-0">
            {(["all", "online", "offline"] as const).map((f) => (
              <button key={f} onClick={() => setFilter(f)} className={`px-2.5 py-1 rounded-full text-[11px] border active:scale-95 ${filter === f ? "bg-emerald-600/25 border-emerald-500/40 text-emerald-200" : "border-white/10 text-zinc-400"}`}>
                {f === "all" ? "Todos" : f === "online" ? "Online" : "Offline"}
              </button>
            ))}
          </div>
          <button onClick={() => clearAll("users")} className="shrink-0 py-2 rounded-xl bg-red-600/25 text-red-300 text-xs font-semibold active:scale-95">Limpar usuários</button>
          <div className="flex-1 min-h-0 overflow-y-auto space-y-1.5 pr-0.5">
            {filter !== "offline" && online.map((u) => <Row key={u.session_id} u={u} />)}
            {filter !== "online" && offline.map((u) => <Row key={u.session_id} u={u} />)}
            {!list.length && <p className="text-xs text-zinc-500 p-3">Nenhum usuário.</p>}
          </div>
        </>
      ) : (
        <div className="space-y-3 flex-1 min-h-0 flex flex-col">
          <div className="flex gap-2 shrink-0">
            <input className={inp + " flex-1"} placeholder="Nick da conta System" value={newHandle} onChange={(e) => setNewHandle(e.target.value)} />
            <button disabled={creating || newHandle.trim().length < 2} onClick={() => void createSys()} className="btn-primary px-3 py-2 text-sm rounded-xl active:scale-95 disabled:opacity-40 shrink-0">
              {creating ? "…" : "Criar"}
            </button>
          </div>
          <button onClick={() => clearAll("system")} className="shrink-0 py-2 rounded-xl bg-red-600/25 text-red-300 text-xs font-semibold active:scale-95">Limpar usuários</button>
          <div className="flex-1 min-h-0 overflow-y-auto space-y-1.5">
            {list.map((u) => <Row key={u.session_id} u={u} />)}
            {!list.length && <p className="text-xs text-zinc-500 p-2">Nenhum system user. Crie acima (token real).</p>}
          </div>
        </div>
      )}

      <Msg text={msg} className="text-xs text-pink-300 shrink-0" />

      {sel && (
        <div className="fixed inset-0 z-[80] bg-black/70 backdrop-blur-md flex items-end sm:items-center justify-center p-3" onClick={() => setSel(null)}>
          <div onClick={(e) => e.stopPropagation()} className="w-full max-w-md max-h-[88dvh] overflow-y-auto rounded-[24px] bg-[#141414] ring-1 ring-white/10 p-4 space-y-3">
            <div className="flex items-start gap-3">
              <button type="button" onClick={() => fileRef.current?.click()} disabled={upBusy} title="Trocar foto" className="relative w-16 h-16 rounded-full bg-zinc-800 overflow-hidden ring-2 ring-white/10 shrink-0 active:scale-95 transition">
                {sel.avatar_url ? <img src={sel.avatar_url} alt="" className="w-full h-full object-cover" /> : <span className="w-full h-full flex items-center justify-center text-lg text-zinc-500">{(sel.name||"?")[0]?.toUpperCase()}</span>}
                <span className="absolute inset-x-0 bottom-0 bg-black/60 text-[9px] text-zinc-200 py-0.5">{upBusy ? "…" : "trocar"}</span>
              </button>
              <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => void uploadAvatar(e.target.files?.[0])} />
              <div className="min-w-0 flex-1">
                <h2 className="font-semibold truncate">@{sel.name}{sel.verified ? " ✔" : ""}</h2>
                <p className="text-[11px] text-zinc-500">{ROLES[sel.role]} · {sessLabel(sel)}</p>
                <p className="text-[10px] text-zinc-600 mt-1 flex items-center gap-1.5 flex-wrap">
                  <span className="font-mono">ID {sel.session_id.replace(/-/g, "").slice(0, 8)}</span>
                  <button type="button" className="px-1.5 py-0.5 rounded bg-white/10 text-[9px]" onClick={() => void navigator.clipboard.writeText(sel.session_id)}>copiar token</button>
                </p>
                <p className="text-[10px] text-zinc-600">desde {fmt(sel.created_at)}{sel.source ? ` · ${sel.source}` : ""}</p>
              </div>
              <button onClick={() => { setChatSid(sel.session_id); setSel(null); }} className="text-xs px-2.5 py-1.5 rounded-lg bg-pink-600/30 text-pink-200 shrink-0">Chat</button>
              <button onClick={() => setSel(null)} className="w-8 h-8 rounded-full bg-white/5 shrink-0">✕</button>
            </div>
            <div className="grid grid-cols-4 gap-2 text-center text-xs">
              <div className="rounded-xl bg-white/[0.04] py-2"><div className="font-semibold">{sel.likes}</div><div className="text-zinc-500 text-[10px]">♥</div></div>
              <div className="rounded-xl bg-white/[0.04] py-2"><div className="font-semibold">{sel.comments}</div><div className="text-zinc-500 text-[10px]">💬</div></div>
              <div className="rounded-xl bg-white/[0.04] py-2"><div className="font-semibold">{sel.views}</div><div className="text-zinc-500 text-[10px]">👁</div></div>
              <div className="rounded-xl bg-white/[0.04] py-2"><div className="font-semibold">{sel.completed}</div><div className="text-zinc-500 text-[10px]">▶</div></div>
            </div>
            <div className="flex flex-wrap gap-2 text-xs">
              <select value={sel.role} onChange={(e) => act({ sid: sel.session_id, action: "role", role: e.target.value })} className="px-2 py-1.5 rounded-lg bg-black/40 border border-white/10">
                {Object.entries(ROLES).filter(([k]) => k !== "staff").map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </select>
              <button onClick={() => act({ sid: sel.session_id, action: "verify", verified: !sel.verified })} className="px-2 py-1.5 rounded-lg border border-white/10">{sel.verified ? "✔ Verificado" : "Verificar"}</button>
              <button onClick={() => { const n = prompt("Nome", sel.name); if (n) void act({ sid: sel.session_id, action: "rename", name: n }); }} className="px-2 py-1.5 rounded-lg border border-white/10">Renomear</button>
              <button onClick={() => { const n = prompt("Bio", ""); if (n !== null) void act({ sid: sel.session_id, action: "bio", bio: n }); }} className="px-2 py-1.5 rounded-lg border border-white/10">Bio</button>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <button onClick={() => setShowTime((v) => !v)} aria-label="Controle de tempo" title="Controle de tempo" className={`h-8 w-8 rounded-lg border flex items-center justify-center active:scale-95 ${showTime ? "bg-green-600/30 border-green-500/40 text-green-300" : "border-white/10 text-zinc-300"}`}>
                <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></svg>
              </button>
              <button onClick={() => void downloadDados()} className="px-2 py-1.5 rounded-lg border border-white/10">Dados</button>
              <button onClick={() => void resetPassword()} className="px-2 py-1.5 rounded-lg border border-white/10">Redefinir senha</button>
              <button onClick={() => confirm("Revogar?") && act({ sid: sel.session_id, action: "revoke" })} className="px-2 py-1.5 rounded-lg bg-red-600/30 text-red-300">Revogar</button>
            </div>
            {showTime && (
              <div className="flex flex-wrap items-center gap-2 text-xs rounded-xl bg-white/[0.03] border border-white/10 p-2">
                <p className="w-full text-[10px] text-zinc-500">Tempo da conta · {sessLabel(sel)}</p>
                <input type="number" min={1} className="w-14 px-2 py-1.5 rounded-lg bg-black/40 border border-white/10" value={days} onChange={(e) => setDays(Number(e.target.value))} />
                <button onClick={() => act({ sid: sel.session_id, action: "grant", days })} className="px-2 py-1.5 rounded-lg bg-green-600/30 text-green-300">+ dias</button>
                <input type="number" min={10} step={10} className="w-14 px-2 py-1.5 rounded-lg bg-black/40 border border-white/10" value={mins} onChange={(e) => setMins(Math.max(10, Math.round(Number(e.target.value) / 10) * 10 || 10))} />
                <button onClick={() => act({ sid: sel.session_id, action: "minutes", minutes: mins })} className="px-2 py-1.5 rounded-lg bg-green-600/30 text-green-300">+ min</button>
                <button onClick={() => act({ sid: sel.session_id, action: "permanent" })} className="px-2 py-1.5 rounded-lg bg-blue-600/30 text-blue-300">Permanente</button>
              </div>
            )}
            <Msg text={msg} className="text-[11px] text-pink-300" />
            {det && (
              <div className="text-xs space-y-2 border-t border-white/10 pt-2">
                <p className="text-zinc-500">Pagamentos: {det.payments.length || "nenhum"}</p>
                <p className="text-zinc-500">Views: {det.views.length} · Comentários: {det.comments.length}</p>
              </div>
            )}
          </div>
        </div>
      )}

      {chatSid && (
        <div className="fixed inset-0 z-[85] bg-black/70 backdrop-blur-md flex items-end sm:items-center justify-center p-3" onClick={() => setChatSid(null)}>
          <div onClick={(e) => e.stopPropagation()} className="w-full max-w-md h-[70dvh] flex flex-col rounded-[24px] bg-[#141414] ring-1 ring-white/10 overflow-hidden">
            <div className="flex items-center gap-2 px-4 py-3 border-b border-white/10 shrink-0">
              <h3 className="text-sm font-semibold flex-1 truncate">Chat · {users.find((u) => u.session_id === chatSid)?.name || chatSid.slice(0, 8)}</h3>
              <button onClick={() => setChatSid(null)} className="w-8 h-8 rounded-full bg-white/5">✕</button>
            </div>
            <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-2 text-sm">
              {chatMsgs.map((m) => (
                <div key={m.id} className={`px-3 py-2 rounded-2xl max-w-[85%] whitespace-pre-wrap break-words ${m.sender === "admin" ? "ml-auto bg-pink-600/30" : "bg-white/5"}`}>
                  {m.text.startsWith("IMG::") ? <img src={m.text.slice(5)} alt="" className="max-h-40 rounded-lg" /> : m.text}
                </div>
              ))}
              {!chatMsgs.length && <p className="text-xs text-zinc-500 text-center py-8">Nenhuma mensagem.</p>}
            </div>
            <div className="flex gap-2 p-3 border-t border-white/10 shrink-0">
              <input className={inp + " flex-1"} value={chatText} onChange={(e) => setChatText(e.target.value)} onKeyDown={(e) => e.key === "Enter" && void sendChat()} placeholder="Responder…" />
              <button onClick={() => void sendChat()} className="px-3 rounded-lg bg-pink-600 text-sm font-semibold active:scale-95">Enviar</button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

/* ───────────── Status do que está salvo ───────────── */
type Health = {
  d1: { ok: boolean; error?: string; counts?: Record<string, number> };
  profile?: { name: string; photo: boolean; footer: boolean };
  syncpay: { configured: boolean; hint: string };
  supabase: { configured: boolean; url: string; bucket: string };
};

export function HealthPanel() {
  const [h, setH] = useState<Health | null>(null);
  useEffect(() => {
    fetch("/api/admin/health").then((r) => r.json()).then(setH).catch(() => {});
  }, []);
  if (!h) return null;
  const c = h.d1.counts || {};
  const rows: [string, boolean, string][] = [
    ["Banco D1", h.d1.ok, h.d1.ok ? "conectado" : h.d1.error || "erro"],
    ["Supabase", h.supabase.configured, h.supabase.configured ? `${h.supabase.url} • bucket ${h.supabase.bucket || "não escolhido"}` : "não conectado"],
    ["SyncPay", h.syncpay.configured, h.syncpay.configured ? `chave ${h.syncpay.hint}` : "não conectado"],
    ["Perfil da landing", !!h.profile?.name, h.profile ? `${h.profile.name} • foto ${h.profile.photo ? "salva" : "não definida"} • rodapé ${h.profile.footer ? "salvo" : "padrão"}` : "—"],
    ["Conteúdo salvo", true, `${c.media ?? 0} mídias • ${c.categories ?? 0} categorias • ${c.cards ?? 0} cards • ${c.plans ?? 0} planos • ${c.users ?? 0} usuários • ${c.paid ?? 0} pagos`],
  ];
  return (
    <div className={box}>
      <h2 className="text-sm font-semibold">Status das configurações</h2>
      {rows.map(([l, ok, d]) => (
        <div key={l} className="flex items-start gap-2 text-xs">
          <span className={ok ? "text-green-400" : "text-red-400"}>●</span>
          <span className="font-medium w-36 shrink-0">{l}</span>
          <span className="text-zinc-400 break-all">{d}</span>
        </div>
      ))}
    </div>
  );
}

/* ───────────── Moderação do ForumVF ───────────── */
type FPost = { id: string; name: string | null; text: string; created_at: string; is_hidden: number };

export function ForumPanel() {
  const [posts, setPosts] = useState<FPost[]>([]);
  const load = useCallback(async () => {
    const r = await fetch("/api/admin/forum", { cache: "no-store" }).catch(() => null);
    if (r?.ok) setPosts((await r.json()).posts || []);
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  async function restore(p: FPost) {
    await fetch("/api/admin/forum", { method: "POST", headers: H, body: JSON.stringify({ id: p.id, hidden: false }) });
    void load();
  }
  async function del(p: FPost) {
    if (!confirm("Apagar de vez esta mensagem e as respostas dela?")) return;
    await fetch(`/api/admin/forum?id=${encodeURIComponent(p.id)}`, { method: "DELETE" });
    void load();
  }
  return (
    <section className={box}>
      <h2 className="text-sm font-semibold">ForumVF — moderação</h2>
      {!posts.length && <p className="text-xs text-zinc-500">Nenhuma mensagem.</p>}
      {posts.map((p) => (
        <div key={p.id} className={`flex items-start gap-2 rounded-lg border border-white/10 p-2 text-xs ${p.is_hidden ? "opacity-50" : ""}`}>
          <div className="flex-1 min-w-0">
            <span className="text-pink-300">@{p.name || "?"}</span>
            <span className="text-zinc-500"> • {new Date(p.created_at).toLocaleString("pt-BR")}</span>
            <p className="whitespace-pre-wrap break-words">{p.text}</p>
          </div>
          {!!p.is_hidden && <button onClick={() => restore(p)} className="shrink-0 px-2 py-1 rounded bg-white/10 text-zinc-200 active:scale-95">Restaurar</button>}
          <button onClick={() => del(p)} className="shrink-0 px-2 py-1 rounded bg-red-600/30 text-red-200 active:scale-95">Apagar</button>
        </div>
      ))}
    </section>
  );
}

/* ───────────── Publicações: posts, stories e comentários (apagar de vez) ───────────── */
type SItem = { id: string; name: string | null; text: string; media_url?: string | null; media_type?: string | null; created_at: string; is_hidden: number };
const SKINDS = [
  { id: "posts", label: "Posts" },
  { id: "stories", label: "Stories" },
  { id: "comments", label: "Comentários" },
] as const;

export function SocialPanel() {
  const [kind, setKind] = useState<(typeof SKINDS)[number]["id"]>("posts");
  const [items, setItems] = useState<SItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const r = await fetch(`/api/admin/social?kind=${kind}`, {
        cache: "no-store",
        headers: { "Cache-Control": "no-cache" },
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(data.error || `Falha ao carregar (${r.status})`);
      setItems(Array.isArray(data.items) ? data.items : []);
    } catch (e) {
      setItems([]);
      setError(e instanceof Error ? e.message : "Não foi possível carregar as publicações.");
    } finally {
      setLoading(false);
    }
  }, [kind]);
  useEffect(() => {
    void load();
  }, [load]);
  async function del(it: SItem) {
    if (!confirm("Apagar de vez? Não dá para desfazer.")) return;
    await fetch(`/api/admin/social?kind=${kind}&id=${encodeURIComponent(it.id)}`, { method: "DELETE" });
    void load();
  }
  return (
    <section className={box}>
      <h2 className="text-sm font-semibold">Mídias do site — apagar</h2>
      <div className="flex gap-2">
        {SKINDS.map((k) => (
          <button key={k.id} onClick={() => setKind(k.id)} className={`px-3 py-1 rounded text-xs active:scale-95 ${kind === k.id ? "bg-pink-500/20 text-pink-200" : "bg-white/5 text-zinc-400"}`}>{k.label}</button>
        ))}
      </div>
      {loading && <p className="text-xs text-zinc-400">Carregando publicações…</p>}
      {!!error && <div className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-200">Erro ao carregar mídias: {error} <button onClick={() => void load()} className="ml-2 underline">Tentar novamente</button></div>}
      {!loading && !error && !items.length && <p className="text-xs text-zinc-500">Nenhuma publicação encontrada nesta seção.</p>}
      {items.map((it) => (
        <div key={it.id} className={`flex items-start gap-2 rounded-lg border border-white/10 p-2 text-xs ${it.is_hidden ? "opacity-50" : ""}`}>
          {!!it.media_url && (
            <span className="w-20 h-20 shrink-0 rounded-lg overflow-hidden bg-white/[0.04]">
              {it.media_type === "video" ? (
                <video src={it.media_url} muted playsInline preload="metadata" className="w-full h-full object-cover" />
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={it.media_url} alt="" loading="lazy" className="w-full h-full object-cover" />
              )}
            </span>
          )}
          <div className="flex-1 min-w-0">
            <span className="text-pink-300">@{it.name || "?"}</span>
            <span className="text-zinc-500"> • {new Date(it.created_at).toLocaleString("pt-BR")}{it.is_hidden ? " • oculto" : ""}</span>
            {!!it.text && <p className="whitespace-pre-wrap break-words">{it.text}</p>}
          </div>
          <button onClick={() => del(it)} className="shrink-0 px-2 py-1 rounded bg-red-600/30 text-red-200 active:scale-95">Apagar</button>
        </div>
      ))}
    </section>
  );
}

/* ───────────── IA / Gemini (suporte identificado) ───────────── */
export function GeminiPanel() {
  const [keysText, setKeysText] = useState("");
  const [enabled, setEnabled] = useState(false);
  const [model, setModel] = useState("gemini-3.5-flash-lite");
  const [models, setModels] = useState<string[]>([]);
  const [masked, setMasked] = useState<string[]>([]);
  const [keyIds, setKeyIds] = useState<string[]>([]);
  const [owners, setOwners] = useState<(string | null)[]>([]);
  const [count, setCount] = useState(0);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [testOut, setTestOut] = useState("");

  const load = useCallback(async () => {
    const r = await fetch("/api/admin/gemini", { cache: "no-store" });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) return setMsg(d.error || "Erro ao carregar");
    setEnabled(!!d.enabled);
    setModel(d.model || "gemini-3.5-flash-lite");
    setModels(d.models || []);
    setMasked(d.keys || []);
    setKeyIds(d.key_ids || []);
    setOwners(d.owners || []);
    setCount(d.count || 0);
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  async function validate(replace: boolean) {
    setBusy(true);
    setMsg("");
    try {
      const r = await fetch("/api/admin/gemini", {
        method: "POST",
        headers: H,
        body: JSON.stringify({ action: "validate", keys: keysText, replace }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Falha");
      setMsg(`${d.validCount} válida(s) · total ${d.totalKeys}` + (d.invalid?.length ? ` · ${d.invalid.length} inválida(s)` : ""));
      setKeysText("");
      await load();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Erro");
    } finally {
      setBusy(false);
    }
  }

  async function saveFlags() {
    setBusy(true);
    setMsg("");
    try {
      const r = await fetch("/api/admin/gemini", {
        method: "POST",
        headers: H,
        body: JSON.stringify({ action: "save", enabled, model }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Falha");
      setMsg("Configuração salva");
      await load();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Erro");
    } finally {
      setBusy(false);
    }
  }

  async function test() {
    setBusy(true);
    setTestOut("");
    try {
      const r = await fetch("/api/admin/gemini", {
        method: "POST",
        headers: H,
        body: JSON.stringify({ action: "test", prompt: "Olá, como funciona a prévia de 5 minutos?" }),
      });
      const d = await r.json();
      setTestOut(d.text || d.error || JSON.stringify(d));
    } catch (e) {
      setTestOut(e instanceof Error ? e.message : "Erro");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-4">
      <div className={box}>
        <h2 className="text-sm font-semibold">Assistente IA (Gemini)</h2>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} />
          Ativar respostas automáticas no chat de suporte
        </label>
        <label className="text-[11px] text-zinc-500 block">
          Modelo
          <select className={inp} value={model} onChange={(e) => setModel(e.target.value)}>
            {(models.length ? models : ["gemini-3.5-flash-lite"]).map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        </label>
        <button onClick={saveFlags} disabled={busy} className="btn-primary px-3 py-2 text-sm rounded-lg">
          Salvar opções
        </button>
      </div>

      <div className={box}>
        <h2 className="text-sm font-semibold">API keys Gemini (banco D1)</h2>
        <p className="text-xs text-zinc-500">Persistidas em app_kv. Sem limite — quantas quiser. Uma por linha; valida e grava só as válidas.</p>
        <p className="text-sm font-semibold text-emerald-300">{count} key{count === 1 ? "" : "s"} no pool</p>
        {masked.length > 0 && (
          <ul className="text-[11px] text-zinc-400 space-y-0.5 max-h-28 overflow-y-auto font-mono">
            {masked.map((k, i) => <li key={i}>#{i + 1} {k}{keyIds[i] ? ` · ID ${keyIds[i]}` : ""} · {owners[i] ? `agente ${owners[i]}` : "livre"}</li>)}
          </ul>
        )}
        <textarea
          className={inp + " min-h-[100px] font-mono text-xs"}
          placeholder="AIza...&#10;AIza..."
          value={keysText}
          onChange={(e) => setKeysText(e.target.value)}
        />
        <div className="flex flex-wrap gap-2">
          <button onClick={() => validate(false)} disabled={busy || !keysText.trim()} className="btn-primary px-3 py-2 text-sm rounded-lg">
            Validar e adicionar
          </button>
          <button onClick={() => validate(true)} disabled={busy || !keysText.trim()} className="px-3 py-2 text-sm rounded-lg border border-white/10">
            Substituir pool
          </button>
          <button
            onClick={async () => {
              if (!confirm("Limpar todas as keys?")) return;
              await fetch("/api/admin/gemini", { method: "POST", headers: H, body: JSON.stringify({ action: "clear" }) });
              await load();
            }}
            className="px-3 py-2 text-sm rounded-lg border border-red-500/30 text-red-300"
          >
            Limpar keys
          </button>
          <button onClick={test} disabled={busy || count < 1} className="px-3 py-2 text-sm rounded-lg border border-white/10">
            Testar resposta
          </button>
        </div>
        <Msg text={msg} className="text-xs text-pink-300" />
        {testOut && <pre className="text-xs whitespace-pre-wrap rounded-lg bg-black/40 p-3 border border-white/10">{testOut}</pre>}
      </div>
    </section>
  );
}
