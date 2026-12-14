"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { AtSign, Check, Clock, FileText, Hand, Heart, Loader2, MessageSquare, Send, UserCheck, UserPlus, Users, X } from "lucide-react";
import DirectChat from "./DirectChat";
import { useProfileData } from "./ProfileView";
import { MaxBadge, PresenceAvatar, RoleBadge, VerifiedMark } from "./UserBadge";
import { timeAgo } from "./types";
import { MAX_LEVEL, ROLES, roleOf } from "@/lib/roles";

type Act = "like" | "wave" | "friend_add" | "friend_accept" | "friend_remove";

/** Anel de progresso do nível (SVG). */
function LevelRing({ level, pct }: { level: number; pct: number }) {
  const r = 19;
  const c = 2 * Math.PI * r;
  return (
    <span className="relative w-12 h-12 shrink-0 flex items-center justify-center">
      <svg viewBox="0 0 48 48" className="absolute inset-0 -rotate-90" aria-hidden="true">
        <defs>
          <linearGradient id="lvring" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#f3d08a" />
            <stop offset="1" stopColor="#c47b38" />
          </linearGradient>
        </defs>
        <circle cx="24" cy="24" r={r} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth="4" />
        <circle cx="24" cy="24" r={r} fill="none" stroke="url(#lvring)" strokeWidth="4" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - pct / 100)} />
      </svg>
      <span className={`relative font-bold tabular-nums ${level >= 100 ? "text-[12px]" : "text-sm"}`}>{level}</span>
    </span>
  );
}

/** Cartão de outro usuário: cabe na tela, sem rolagem nem arrasto lateral. */
export default function ProfileSheet({ name, onClose, onMention, onChanged }: { name: string; onClose: () => void; onMention?: (name: string) => void; onChanged?: () => void }) {
  const [dm, setDm] = useState(false);
  const { p, setP, err } = useProfileData(name);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState("");
  const [confirmRemove, setConfirmRemove] = useState(false);

  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [onClose]);

  // Trava a página por trás enquanto o cartão está aberto
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, []);

  async function act(action: Act) {
    if (!p || busy) return;
    setBusy(action);
    setMsg("");
    try {
      const r = await fetch(`/api/community/${encodeURIComponent(name)}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || "Falha");
      if (action === "like") setP({ ...p, liked: d.liked, match: !!d.match || (p.match && d.liked), stats: { ...p.stats, likes: d.likes } });
      else if (action === "wave") setMsg(`Você acenou para @${p.name}`);
      else {
        setP({ ...p, friend: d.friend, friends: d.friends });
        if (d.friend === "outgoing") setMsg("Pedido de amizade enviado");
        else if (d.friend === "friends") setMsg(`Você e @${p.name} agora são amigos`);
      }
      setConfirmRemove(false);
      onChanged?.();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Falha");
    } finally {
      setBusy("");
    }
  }

  const btn = "h-11 rounded-2xl text-[13px] font-semibold flex items-center justify-center gap-1.5 transition active:scale-[0.97] disabled:opacity-40";
  const round = "absolute top-3 w-9 h-9 rounded-full bg-black/50 backdrop-blur-md ring-1 ring-white/10 flex items-center justify-center";
  const pct = p ? Math.min(100, Math.round((p.into / Math.max(1, p.need)) * 100)) : 0;
  const halo = ROLES[roleOf(p?.role)].ring;

  return createPortal(
    <div onClick={(e) => e.stopPropagation()}>
      <div className="fixed inset-0 z-[78] bg-black/70 backdrop-blur-md flex items-center justify-center p-4 overflow-hidden touch-none overscroll-none" onClick={onClose}>
        <div role="dialog" aria-modal="true" aria-label={`Perfil de ${name}`} onClick={(e) => e.stopPropagation()} className="feed-in relative w-full max-w-sm overflow-hidden bg-[color:var(--tech-surface)] rounded-[28px] ring-1 ring-white/10 shadow-2xl shadow-black/70">
          {/* Capa */}
          <div className="relative aspect-[5/2] bg-gradient-to-br from-pink-600/30 via-zinc-800 to-violet-600/20">
            {p?.banner_url && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={p.banner_url} alt="" draggable={false} className="w-full h-full object-cover" />
            )}
            <svg className="absolute inset-0 w-full h-full opacity-[0.07]" aria-hidden="true">
              <defs><pattern id="pdots" width="14" height="14" patternUnits="userSpaceOnUse"><circle cx="1.5" cy="1.5" r="1.2" fill="#fff" /></pattern></defs>
              <rect width="100%" height="100%" fill="url(#pdots)" />
            </svg>
            <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-[color:var(--tech-surface)] to-transparent" />
          </div>
          <button onClick={onClose} aria-label="Fechar" className={`${round} right-3`}><X className="w-4 h-4" /></button>
          {!p ? (
            <div className="flex justify-center py-12">{err ? <p className="text-sm text-zinc-400">{err}</p> : <Loader2 className="w-5 h-5 animate-spin text-zinc-500" />}</div>
          ) : (
            <>
              {!p.self && (
                <button onClick={() => act("like")} disabled={!!busy} aria-pressed={p.liked} aria-label={p.liked ? "Descurtir perfil" : "Curtir perfil"} className={`${round} left-3`}>
                  <Heart className={`w-4 h-4 ${p.liked ? "text-pink-500" : ""}`} fill={p.liked ? "currentColor" : "none"} />
                </button>
              )}
              <div className="relative -mt-14 px-5 pb-5 flex flex-col items-center text-center">
                {/* Avatar com brilho na cor do cargo + moldura */}
                <div className="relative mb-4">
                  <span className="absolute inset-3 rounded-full opacity-40 blur-2xl" style={{ background: halo }} aria-hidden="true" />
                  <PresenceAvatar src={p.avatar_url} online={p.online} status={p.status} role={p.role} frame={p.frame_id} dot="lg" className="relative w-24 h-24" />
                </div>

                <p className="max-w-full flex items-center justify-center gap-1 font-semibold text-[22px] leading-tight tracking-tight">
                  <AtSign className="w-4 h-4 text-zinc-500 shrink-0" /><span className="truncate">{p.name}</span>
                  {p.verified && <VerifiedMark className="w-5 h-5" />}
                </p>
                <div className="mt-2 flex flex-wrap items-center justify-center gap-1.5">
                  <RoleBadge role={p.role} />
                  {p.level >= MAX_LEVEL && <MaxBadge />}
                  {p.match && <span className="text-[9px] font-bold uppercase tracking-wider px-1.5 h-[18px] inline-flex items-center rounded-md bg-pink-500/20 text-pink-300 ring-1 ring-pink-400/30">Match</span>}
                </div>
                {!p.online && <p className="mt-1.5 text-[11px] text-zinc-500">{p.last_seen ? `Visto há ${timeAgo(p.last_seen)}` : "Offline"}</p>}
                {p.bio && <p className="mt-3 text-sm text-zinc-300 leading-relaxed line-clamp-2 break-words">{p.bio}</p>}

                {/* Nível + números */}
                <div className="mt-4 w-full rounded-2xl bg-white/[0.04] ring-1 ring-white/[0.07] p-3.5 space-y-3">
                  <div className="flex items-center gap-3 text-left">
                    <LevelRing level={p.level} pct={pct} />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold flex items-center gap-1.5">Nível {p.level}{p.level >= MAX_LEVEL && <MaxBadge />}</p>
                      <p className="text-[11px] text-zinc-500 tabular-nums">{p.level >= MAX_LEVEL ? `${p.xp} XP · nível máximo` : `${p.xp} XP · faltam ${Math.max(0, p.need - p.into)}`}</p>
                    </div>
                  </div>
                  <div className="grid grid-cols-3 divide-x divide-white/[0.07] border-t border-white/[0.07] pt-3">
                    {([[Heart, p.stats.likes, "Curtidas"], [FileText, p.stats.posts, "Posts"], [Users, p.friends ?? 0, "Amigos"]] as const).map(([Icon, v, l]) => (
                      <div key={l} className="flex flex-col items-center gap-0.5">
                        <Icon className="w-3.5 h-3.5 text-zinc-500" strokeWidth={2} />
                        <span className="text-base font-semibold tabular-nums leading-none mt-1">{v}</span>
                        <span className="text-[10px] text-zinc-500">{l}</span>
                      </div>
                    ))}
                  </div>
                </div>

                {p.self ? (
                  <p className="text-xs text-zinc-500 pt-4">Este é o seu perfil público.</p>
                ) : (
                  <div className="w-full pt-4 space-y-2">
                    <div className="grid grid-cols-2 gap-2">
                      <button onClick={() => setDm(true)} className={`${btn} bg-[color:var(--tech-accent,#c47b38)] text-[#111214] shadow-lg shadow-[#c47b38]/20`}><Send className="w-4 h-4" /> Mensagem</button>
                      {p.friend === "friends" ? (
                        <button onClick={() => (confirmRemove ? act("friend_remove") : setConfirmRemove(true))} disabled={!!busy} className={`${btn} ${confirmRemove ? "bg-rose-500/15 text-rose-300 ring-1 ring-rose-400/30" : "bg-emerald-500/10 text-emerald-300 ring-1 ring-emerald-400/25"}`}>
                          {confirmRemove ? <><X className="w-4 h-4" /> Desfazer?</> : <><UserCheck className="w-4 h-4" /> Amigos</>}
                        </button>
                      ) : p.friend === "outgoing" ? (
                        <button onClick={() => act("friend_remove")} disabled={!!busy} className={`${btn} bg-white/[0.06] text-zinc-300 ring-1 ring-white/10`}><Clock className="w-4 h-4" /> Pedido enviado</button>
                      ) : p.friend === "incoming" ? (
                        <button onClick={() => act("friend_accept")} disabled={!!busy} className={`${btn} bg-emerald-500/20 text-emerald-200 ring-1 ring-emerald-400/30`}><Check className="w-4 h-4" /> Aceitar pedido</button>
                      ) : (
                        <button onClick={() => act("friend_add")} disabled={!!busy} className={`${btn} bg-white/[0.08] ring-1 ring-white/10`}><UserPlus className="w-4 h-4" /> Adicionar amigo</button>
                      )}
                    </div>
                    <div className={`grid gap-2 ${onMention ? "grid-cols-2" : "grid-cols-1"}`}>
                      <button onClick={() => act("wave")} disabled={!!busy} className={`${btn} h-10 bg-white/[0.04] text-zinc-300`}><Hand className="w-4 h-4" /> Acenar</button>
                      {onMention && (
                        <button onClick={() => { onMention(p.name); onClose(); }} className={`${btn} h-10 bg-white/[0.04] text-zinc-300`}><MessageSquare className="w-4 h-4" /> Mencionar</button>
                      )}
                    </div>
                    {p.friend === "incoming" && (
                      <button onClick={() => act("friend_remove")} disabled={!!busy} className="w-full text-[11px] text-zinc-500 hover:text-zinc-300 py-1">Recusar pedido</button>
                    )}
                  </div>
                )}
                {msg && <p className="text-xs text-zinc-400 pt-2" aria-live="polite">{msg}</p>}
              </div>
            </>
          )}
        </div>
      </div>
      {dm && <DirectChat name={name} onClose={() => setDm(false)} />}
    </div>,
    document.body
  );
}
