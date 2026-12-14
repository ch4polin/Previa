"use client";

import type { Status } from "@/lib/roles";
import { useCallback, useEffect, useState } from "react";
import { Heart, MessageCircle, Search, Sparkles, X } from "lucide-react";
import { PresenceAvatar, RoleBadge, VerifiedMark } from "./UserBadge";
import { timeAgo } from "./types";
import DmInbox from "./DmInbox";

export type Member = { frame_id?: string | null; name: string; avatar_url: string | null; role: string; last_seen: string | null; online: number; status?: Status; verified?: number; likes: number; liked: number; likes_me?: number };

/** Comunidade: todos os membros, online primeiro. Toque para abrir o perfil e interagir. */
export default function Community({ onOpen, refreshKey }: { onOpen: (name: string) => void; refreshKey: number }) {
  const [users, setUsers] = useState<Member[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<"online" | "offline">("online");
  const [q, setQ] = useState("");
  const [inbox, setInbox] = useState(false);
  const [unread, setUnread] = useState(0);

  useEffect(() => {
    const poll = () => fetch("/api/dm?unread=1", { cache: "no-store" }).then((r) => r.json()).then((d) => setUnread(Number(d.unread || 0))).catch(() => {});
    void poll();
    const t = setInterval(poll, 10000);
    return () => clearInterval(t);
  }, [inbox]);

  const load = useCallback(async () => {
    if (document.hidden) return;
    try {
      const r = await fetch(`/api/community?filter=all&q=${encodeURIComponent(q.trim())}`, { cache: "no-store" });
      const d = await r.json();
      if (Array.isArray(d.users)) setUsers(d.users);
    } catch {
      /* próximo ciclo */
    } finally {
      setLoading(false);
    }
  }, [q]);

  useEffect(() => {
    const first = setTimeout(load, q ? 300 : 0);
    const t = setInterval(load, 15000);
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
  }, [load, refreshKey, q]);

  const onlineList = users.filter((u) => u.online);
  const offlineList = users.filter((u) => !u.online);
  const shown = filter === "online" ? onlineList : offlineList;

  return (
    <div className="space-y-3">
      <div className="relative">
        <Search className="w-4 h-4 absolute left-4 top-1/2 -translate-y-1/2 text-zinc-500" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar usuário" aria-label="Buscar usuário" className="w-full h-11 pl-11 pr-10 rounded-2xl bg-white/[0.04] ring-1 ring-white/10 text-[15px] outline-none focus:ring-pink-500/50 placeholder:text-zinc-600" />
        {q && (
          <button onClick={() => setQ("")} aria-label="Limpar" className="absolute right-3 top-1/2 -translate-y-1/2"><X className="w-4 h-4 text-zinc-400" /></button>
        )}
      </div>
      <button onClick={() => setInbox(true)} className="w-full h-11 rounded-2xl bg-white/[0.04] ring-1 ring-white/10 hover:bg-white/[0.07] flex items-center justify-center gap-2 text-sm font-medium">
        <MessageCircle className="w-4 h-4" /> Mensagens privadas
        {unread > 0 && <span className="min-w-5 h-5 px-1.5 rounded-full bg-[color:var(--tech-accent)] text-[#111214] text-[10px] font-bold flex items-center justify-center">{unread}</span>}
      </button>
      {inbox && <DmInbox onClose={() => setInbox(false)} />}
      <div className="flex p-1 rounded-full bg-white/[0.04] ring-1 ring-white/10" role="tablist">
        {([["online", "Online", onlineList.length], ["offline", "Offline", offlineList.length]] as const).map(([id, label, n]) => (
          <button key={id} role="tab" aria-selected={filter === id} onClick={() => setFilter(id)} className={`flex-1 h-9 rounded-full text-[13px] font-medium transition flex items-center justify-center gap-1.5 ${filter === id ? "bg-white text-black" : "text-zinc-400 hover:text-white"}`}>
            <span className={`w-2 h-2 rounded-full ${id === "online" ? "bg-emerald-400" : "bg-zinc-500"}`} />{label} · {n}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="grid grid-cols-3 gap-2.5">{Array.from({ length: 6 }).map((_, i) => <div key={i} className="h-32 rounded-2xl bg-white/[0.04] animate-pulse" />)}</div>
      ) : !shown.length ? (
        <p className="text-sm text-zinc-500 text-center py-14">{filter === "online" ? "Ninguém online agora." : "Nenhum usuário offline."}</p>
      ) : (
        <ul className="grid grid-cols-3 gap-2.5">
          {shown.map((u) => (
            <li key={u.name}>
              <button onClick={() => onOpen(u.name)} className={`relative w-full flex flex-col items-center gap-1.5 rounded-2xl ring-1 pt-7 pb-3 px-1.5 transition active:scale-95 hover:bg-white/[0.07] ${u.online ? "bg-white/[0.05] ring-emerald-400/20" : "bg-white/[0.02] ring-white/[0.06]"}`}>
                <RoleBadge role={u.role} className="absolute top-1 right-1 scale-[0.7] origin-top-right" />
                <PresenceAvatar src={u.avatar_url} online={!!u.online} status={u.status} role={u.role} frame={u.frame_id} className="w-14 h-14" />
                <span className={`mt-3 text-xs font-medium max-w-full truncate ${u.online ? "" : "text-zinc-400"}`}>@{u.name}{u.verified ? <VerifiedMark className="w-3 h-3 ml-0.5 -mt-0.5" /> : null}</span>
                {(u.status === "away" || u.status === "busy" || !u.online) && (
                  <span className="text-[10px] text-zinc-500">
                    {u.status === "away" ? <span className="text-orange-400">ausente</span> : u.status === "busy" ? <span className="text-rose-400">ocupado</span> : u.last_seen ? timeAgo(u.last_seen) : "offline"}
                  </span>
                )}
                <span className="absolute top-1 left-1.5 h-[13px] text-[10px] text-zinc-500 flex items-center gap-1 tabular-nums">
                  <Heart className={`w-2.5 h-2.5 ${u.liked ? "text-[color:var(--tech-accent)]" : ""}`} fill={u.liked ? "currentColor" : "none"} />{u.likes}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** "Descobrir": uma pessoa por vez. Curtir (e ser curtido de volta) gera Match; Pular passa para a próxima. */
function Discover({ users, loading, onOpen, reload }: { users: Member[]; loading: boolean; onOpen: (n: string) => void; reload: () => void }) {
  const [skipped, setSkipped] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [match, setMatch] = useState("");
  const left = users.filter((u) => !skipped.includes(u.name) && !u.liked);
  const cur = left[0];

  async function like() {
    if (!cur || busy) return;
    setBusy(true);
    try {
      const r = await fetch(`/api/community/${encodeURIComponent(cur.name)}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "like" }) });
      const d = await r.json().catch(() => ({}));
      if (r.ok && d.match) setMatch(cur.name);
      if (r.ok) setSkipped((x) => [...x, cur.name]);
    } finally {
      setBusy(false);
    }
  }

  if (loading) return <div className="h-80 rounded-3xl bg-white/[0.04] animate-pulse" />;
  if (!cur)
    return (
      <div className="text-center py-14 space-y-3">
        <p className="text-sm text-zinc-500">Você viu todo mundo por agora.</p>
        <button onClick={() => { setSkipped([]); reload(); }} className="h-9 px-4 rounded-full bg-white/[0.07] text-xs font-semibold">Buscar mais</button>
      </div>
    );
  return (
    <div className="space-y-4">
      <div className="relative rounded-3xl overflow-hidden ring-1 ring-white/10 bg-[color:var(--tech-surface)] p-6 flex flex-col items-center gap-3 text-center">
        {cur.likes_me ? <span className="absolute top-3 right-3 text-[10px] font-bold uppercase tracking-wider px-2 py-1 rounded-full bg-[color:var(--tech-accent)] text-[#111214]">Curtiu você</span> : null}
        <button onClick={() => onOpen(cur.name)} aria-label={`Abrir perfil de ${cur.name}`} className="active:scale-95 transition">
          <PresenceAvatar src={cur.avatar_url} online={!!cur.online} status={cur.status} role={cur.role} frame={cur.frame_id} dot="lg" className="w-36 h-36" />
        </button>
        <p className="font-semibold text-lg">@{cur.name}</p>
        <RoleBadge role={cur.role} />
        <p className={`text-xs ${cur.status === "away" ? "text-orange-400" : cur.status === "busy" ? "text-rose-400" : cur.online ? "text-emerald-400" : "text-zinc-500"}`}>{cur.status === "away" ? "Ausente" : cur.status === "busy" ? "Ocupado no chat" : cur.online ? "Online agora" : cur.last_seen ? `Visto ${timeAgo(cur.last_seen)} atrás` : "Offline"}</p>
        <p className="text-xs text-zinc-500 flex items-center gap-1"><Heart className="w-3 h-3" /> {cur.likes} curtidas</p>
      </div>
      <div className="flex items-center justify-center gap-5">
        <button onClick={() => setSkipped((x) => [...x, cur.name])} aria-label="Pular" className="w-14 h-14 rounded-full bg-white/[0.06] ring-1 ring-white/10 flex items-center justify-center active:scale-90 transition"><X className="w-6 h-6 text-zinc-300" /></button>
        <button onClick={like} disabled={busy} aria-label="Curtir" className="w-16 h-16 rounded-full bg-gradient-to-br from-[#e0a96a] to-[color:var(--tech-accent)] text-[#111214] flex items-center justify-center active:scale-90 transition disabled:opacity-50"><Heart className="w-7 h-7" fill="currentColor" /></button>
      </div>
      {match && (
        <div className="fixed inset-0 z-[79] bg-black/75 backdrop-blur-md flex items-center justify-center p-6" onClick={() => setMatch("")}>
          <div className="feed-in w-full max-w-xs rounded-[28px] bg-[color:var(--tech-surface)] ring-1 ring-[color:var(--tech-accent)]/50 p-7 text-center space-y-3">
            <Heart className="w-10 h-10 mx-auto text-[color:var(--tech-accent)] like-pop" fill="currentColor" />
            <p className="text-xl font-semibold">É um Match!</p>
            <p className="text-sm text-zinc-400">Você e @{match} se curtiram.</p>
            <button onClick={() => { const n = match; setMatch(""); onOpen(n); }} className="btn-primary w-full h-11 text-sm">Ver perfil</button>
          </div>
        </div>
      )}
    </div>
  );
}
