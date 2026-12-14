"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { CornerDownRight, Loader2, MessageSquare, Send, Trash2, Users, X } from "lucide-react";
import { PresenceAvatar, RoleBadge } from "./UserBadge";
import Community from "./Community";
import ProfileSheet from "./ProfileSheet";
import { timeAgo } from "./types";

type Post = { id: string; parent_id: string | null; text: string; created_at: string; name: string; avatar_url: string | null; role: string; online: number; mine: number };
export type Online = { count: number; users: { name: string; avatar_url: string | null }[] };

/** ForumVF: mural da comunidade com usuários online e respostas. */
export default function ForumVF({ online }: { online: Online }) {
  const [posts, setPosts] = useState<Post[]>([]);
  const [loading, setLoading] = useState(true);
  const [text, setText] = useState("");
  const [reply, setReply] = useState<Post | null>(null);
  const [err, setErr] = useState("");
  const [sending, setSending] = useState(false);
  const [showOnline, setShowOnline] = useState(false);
  const [view, setView] = useState<"mural" | "people">("mural");
  const [who, setWho] = useState("");
  const [bump, setBump] = useState(0);
  const [canMod, setCanMod] = useState(false);
  const [canDel, setCanDel] = useState(false);
  const box = useRef<HTMLTextAreaElement>(null);

  const load = useCallback(async () => {
    if (document.hidden) return;
    try {
      const r = await fetch("/api/forum", { cache: "no-store" });
      const d = await r.json();
      if (Array.isArray(d.posts)) setPosts(d.posts);
      setCanMod(!!d.can_mod);
      setCanDel(!!d.can_delete);
    } catch {
      /* próximo ciclo */
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
    const t = setInterval(load, 8000);
    return () => clearInterval(t);
  }, [load]);

  async function send() {
    const v = text.trim();
    if (!v || sending) return;
    setSending(true);
    setErr("");
    try {
      const r = await fetch("/api/forum", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: v, parent_id: reply?.id || null }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || "Falha ao publicar");
      setText("");
      setReply(null);
      if (d.post) setPosts((p) => [d.post, ...p.filter((x) => x.id !== d.post.id)]);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Falha ao publicar");
    } finally {
      setSending(false);
    }
  }

  async function remove(id: string) {
    setPosts((p) => p.filter((x) => x.id !== id && x.parent_id !== id));
    await fetch(`/api/forum?id=${encodeURIComponent(id)}`, { method: "DELETE" }).catch(() => {});
  }

  const roots = posts.filter((p) => !p.parent_id || !posts.some((x) => x.id === p.parent_id));
  const repliesOf = (id: string) => posts.filter((p) => p.parent_id === id).sort((a, b) => a.created_at.localeCompare(b.created_at));

  const item = (p: Post, nested = false) => (
    <div key={p.id} className={`flex gap-2.5 ${nested ? "pl-4 pt-2" : ""}`}>
      <button onClick={() => setWho(p.name)} aria-label={`Abrir perfil de ${p.name}`} className="self-start active:scale-95 transition">
        <PresenceAvatar src={p.avatar_url} online={!!p.online} role={p.role} dot="sm" className={nested ? "w-8 h-8" : "w-10 h-10"} />
      </button>
      <div className="min-w-0 flex-1">
        <p className="text-[13px]">
          <button onClick={() => setWho(p.name)} className="font-semibold hover:underline">@{p.name}</button>
          <RoleBadge role={p.role} className="ml-1.5 align-middle" />
          <span className="text-zinc-500 text-[11px]"> · {timeAgo(p.created_at)}</span>
        </p>
        <p className="text-sm text-zinc-200 whitespace-pre-wrap break-words">{p.text}</p>
        <div className="flex items-center gap-3 mt-1 text-[11px] text-zinc-500">
          {!nested && (
            <button onClick={() => { setReply(p); box.current?.focus(); }} className="flex items-center gap-1 hover:text-white">
              <CornerDownRight className="w-3 h-3" /> Responder
            </button>
          )}
          {!!p.mine || canMod ? (
            <button onClick={() => void remove(p.id)} className="flex items-center gap-1 hover:text-rose-300" aria-label="Apagar">
              <Trash2 className="w-3 h-3" /> {p.mine || canDel ? "Apagar" : "Ocultar"}
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );

  return (
    <section aria-label="Chat" className="space-y-4">
      <div className="flex items-center gap-2 px-1">
        <MessageSquare className="w-5 h-5 text-[color:var(--tech-accent)]" />
        <h1 className="text-xl font-semibold tracking-tight flex-1">Chat</h1>
        <button onClick={() => setShowOnline((v) => !v)} aria-expanded={showOnline} className="h-8 px-3 rounded-full bg-white/[0.05] ring-1 ring-white/10 text-xs font-medium flex items-center gap-1.5">
          <span className="relative w-2 h-2"><span className="live-ping absolute inset-0 rounded-full bg-emerald-400" /><span className="absolute inset-0 rounded-full bg-emerald-400" /></span>
          <Users className="w-3.5 h-3.5 text-zinc-400" /> {online.count} online
        </button>
      </div>

      <div className="flex p-1 rounded-full bg-white/[0.04] ring-1 ring-white/10" role="tablist">
        {([["mural", "Mural"], ["people", "Comunidade"]] as const).map(([id, label]) => (
          <button key={id} role="tab" aria-selected={view === id} onClick={() => setView(id)} className={`flex-1 h-9 rounded-full text-[13px] font-medium transition ${view === id ? "bg-white text-black" : "text-zinc-400 hover:text-white"}`}>{label}</button>
        ))}
      </div>

      {view === "people" && <Community onOpen={setWho} refreshKey={bump} />}

      {view === "mural" && (
        <>
      {showOnline && (
        <div className="rounded-2xl bg-white/[0.04] ring-1 ring-white/10 p-3 flex flex-wrap gap-2">
          {!online.users.length && <p className="text-xs text-zinc-500">Ninguém online agora.</p>}
          {online.users.map((u) => (
            <button key={u.name} onClick={() => setWho(u.name)} className="flex items-center gap-1.5 h-9 pl-1 pr-3 rounded-full bg-white/[0.05] text-xs active:scale-95 transition">
              <PresenceAvatar src={u.avatar_url} online role={undefined} dot="sm" className="w-7 h-7" /> @{u.name}
            </button>
          ))}
        </div>
      )}

      <div className="rounded-2xl bg-[color:var(--tech-surface)] ring-1 ring-white/[0.07] p-3 space-y-2">
        {reply && (
          <p className="flex items-center gap-1.5 text-[11px] text-zinc-400">
            <CornerDownRight className="w-3 h-3" /> Respondendo @{reply.name}
            <button onClick={() => setReply(null)} aria-label="Cancelar resposta" className="ml-auto"><X className="w-3.5 h-3.5" /></button>
          </p>
        )}
        <div className="flex items-end gap-2">
          <textarea
            ref={box}
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={600}
            rows={2}
            placeholder="Escreva algo para a comunidade…"
            aria-label="Nova mensagem no chat"
            className="flex-1 min-w-0 px-4 py-2.5 rounded-2xl bg-white/[0.04] ring-1 ring-white/10 text-[15px] outline-none resize-none focus:ring-pink-500/50 placeholder:text-zinc-600"
          />
          <button onClick={send} disabled={sending || !text.trim()} aria-label="Publicar" className="w-11 h-11 shrink-0 rounded-full bg-pink-600 flex items-center justify-center disabled:opacity-40">
            {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
          </button>
        </div>
        {err && <p className="text-xs text-rose-400">{err}</p>}
      </div>

      {loading ? (
        <div className="space-y-3">{Array.from({ length: 3 }).map((_, i) => <div key={i} className="h-16 rounded-2xl bg-white/[0.04] animate-pulse" />)}</div>
      ) : !roots.length ? (
        <p className="text-sm text-zinc-500 text-center py-16">Seja o primeiro a escrever.</p>
      ) : (
        <div className="space-y-3">
          {roots.map((p) => (
            <article key={p.id} className="rounded-2xl bg-white/[0.03] ring-1 ring-white/[0.06] p-3.5 space-y-1">
              {item(p)}
              {repliesOf(p.id).map((r) => item(r, true))}
            </article>
          ))}
        </div>
      )}
        </>
      )}

      {who && (
        <ProfileSheet
          name={who}
          onClose={() => setWho("")}
          onChanged={() => setBump((n) => n + 1)}
          onMention={(n) => {
            setView("mural");
            setText((t) => `${t}${t && !t.endsWith(" ") ? " " : ""}@${n} `);
            setTimeout(() => box.current?.focus(), 50);
          }}
        />
      )}
    </section>
  );
}
