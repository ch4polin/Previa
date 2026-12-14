"use client";

import { useCallback, useEffect, useState } from "react";
import { AtSign, CalendarDays, Check, Copy, Lock } from "lucide-react";
import { MaxBadge, PresenceAvatar, RoleBadge, VerifiedMark } from "./UserBadge";
import { MAX_LEVEL } from "@/lib/roles";
import { timeAgo } from "./types";
import { FrameOverlay, frameUrl } from "./FrameAvatar";

export type PData = {
  id?: string;
  name: string;
  avatar_url: string | null;
  role: string;
  since: string;
  last_seen: string | null;
  online: boolean;
  verified?: boolean;
  status?: "online" | "away" | "busy" | "offline";
  self: boolean;
  liked: boolean;
  match?: boolean;
  stats: { likes: number; posts: number; comments: number; completed: number };
  xp: number;
  level: number;
  into: number;
  need: number;
  bio?: string | null;
  banner_url?: string | null;
  frame_id?: string | null;
  friend?: "none" | "outgoing" | "incoming" | "friends";
  friends?: number;
  frame_css?: string | null;
  highlight?: { icon?: string; title?: string } | null;
};
type Ach = { id: string; title: string; description: string; icon: string };
export type Vid = { id: string; url: string; title: string | null };

/** Carrega o perfil completo (dados públicos, conquistas e vídeos) e atualiza sozinho. */
export function useProfileData(name: string) {
  const [p, setP] = useState<PData | null>(null);
  const [err, setErr] = useState("");
  const [vids, setVids] = useState<Vid[]>([]);
  const [ach, setAch] = useState<{ all: Ach[]; got: string[] }>({ all: [], got: [] });
  const reload = useCallback(async () => {
    if (!name) return;
    const q = encodeURIComponent(name);
    try {
      const r = await fetch(`/api/community/${q}`, { cache: "no-store" });
      const d = await r.json().catch(() => ({}));
      if (r.ok) { setP(d); setErr(""); } else setErr(d.error || "Perfil indisponível");
    } catch {
      setErr("Erro de conexão");
    }
  }, [name]);
  useEffect(() => {
    if (!name) return;
    let off = false;
    const tick = () => { if (!off && !document.hidden) void reload(); };
    void reload();
    const t = setInterval(tick, 20000);
    fetch(`/api/profile/video?name=${encodeURIComponent(name)}`, { cache: "no-store" }).then((r) => r.json()).then((d) => !off && setVids(Array.isArray(d.videos) ? d.videos : [])).catch(() => {});
    fetch(`/api/profile/achievements?name=${encodeURIComponent(name)}`, { cache: "no-store" }).then((r) => r.json()).then((d) => !off && setAch({ all: Array.isArray(d.achievements) ? d.achievements : [], got: Array.isArray(d.unlocked) ? d.unlocked.map((u: { achievement_id: string }) => u.achievement_id) : [] })).catch(() => {});
    return () => { off = true; clearInterval(t); };
  }, [name, reload]);
  return { p, setP, err, vids, ach, reload };
}

const card = "rounded-2xl bg-white/[0.04] ring-1 ring-white/[0.06]";
export const Section = ({ title, right, children }: { title: string; right?: string; children: React.ReactNode }) => (
  <section className="space-y-2">
    <div className="flex items-baseline justify-between px-1">
      <h4 className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500">{title}</h4>
      {right && <span className="text-[11px] text-zinc-500 tabular-nums">{right}</span>}
    </div>
    {children}
  </section>
);

function CopyId({ id }: { id: string }) {
  const [ok, setOk] = useState(false);
  return (
    <button
      onClick={() => navigator.clipboard.writeText(`#${id}`).then(() => { setOk(true); setTimeout(() => setOk(false), 1500); }).catch(() => {})}
      className="inline-flex items-center gap-1.5 h-7 px-2.5 rounded-full bg-white/[0.06] ring-1 ring-white/10 text-xs text-zinc-300 hover:bg-white/10"
      aria-label="Copiar ID"
    >
      ID <span className="font-mono text-white">#{id}</span>
      {ok ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5 text-zinc-500" />}
    </button>
  );
}

/** Cartão de perfil completo, igual para o próprio usuário e para quem visita. */
export default function ProfileView({ p, vids, ach, avatarSlot, bannerSlot, nameSlot, extra, actions }: {
  p: PData; vids: Vid[]; ach: { all: Ach[]; got: string[] };
  avatarSlot?: React.ReactNode; bannerSlot?: React.ReactNode; nameSlot?: React.ReactNode; extra?: React.ReactNode; actions?: React.ReactNode;
}) {
  const pct = Math.min(100, Math.round((p.into / Math.max(1, p.need)) * 100));
  const since = p.since ? new Date(p.since.includes("T") ? p.since : p.since.replace(" ", "T") + "Z").toLocaleDateString("pt-BR", { day: "2-digit", month: "long", year: "numeric" }) : "";
  const stTxt = p.status === "away" ? "Ausente" : p.status === "busy" ? "Ocupado no chat" : p.online ? "Online agora" : p.last_seen ? `Visto há ${timeAgo(p.last_seen)}` : "Offline";
  const stCls = p.status === "away" ? "text-orange-400" : p.status === "busy" ? "text-rose-400" : p.online ? "text-emerald-400" : "text-zinc-500";
  const got = new Set(ach.got);
  return (
    <div className="space-y-5">
      <div>
        <div className="relative aspect-[3/1] rounded-2xl overflow-hidden bg-gradient-to-br from-pink-600/30 via-zinc-800 to-violet-600/20">
          {p.banner_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={p.banner_url} alt="" className="w-full h-full object-cover" />
          ) : null}
          {bannerSlot}
        </div>
        <div className="relative px-1 -mt-10 flex flex-col items-center gap-4">
          {avatarSlot ?? (
            <div className={`relative rounded-full p-0.5 bg-[color:var(--tech-surface)] ${frameUrl(p.frame_id) ? "" : p.frame_css || "ring-1 ring-white/15"}`}>
              <PresenceAvatar src={p.avatar_url} online={p.online} status={p.status} role={p.role} dot="lg" className="w-20 h-20" />
              <FrameOverlay id={p.frame_id} />
            </div>
          )}
          <div className="flex flex-wrap items-center justify-center gap-1.5 min-w-0">
            <RoleBadge role={p.role} />
            {p.match && <span className="text-[9px] font-bold uppercase tracking-wider px-1.5 h-[18px] inline-flex items-center rounded-md bg-pink-500/20 text-pink-300 ring-1 ring-pink-400/30">Match</span>}
          </div>
        </div>
        <div className="px-1 mt-3 space-y-1.5 text-center">
          {nameSlot ?? (
            <p className="font-semibold text-xl flex items-center justify-center gap-1 min-w-0">
              <AtSign className="w-4 h-4 text-zinc-500 shrink-0" /><span className="truncate">{p.name}</span>
              {p.verified && <VerifiedMark className="w-5 h-5 ml-1" />}
              {p.highlight && <span className="ml-1 text-base" title={p.highlight.title}>{p.highlight.icon}</span>}
            </p>
          )}
          <div className="flex flex-wrap items-center justify-center gap-2">
            {p.id && <CopyId id={p.id} />}
            <span className={`text-xs ${stCls}`}>{stTxt}</span>
          </div>
          {p.bio ? <p className="text-sm text-zinc-300 leading-relaxed pt-1">{p.bio}</p> : null}
        </div>
      </div>

      <div className={`${card} p-4 space-y-2`}>
        <div className="flex items-baseline justify-between">
          <span className="text-sm font-semibold inline-flex items-center gap-1.5">Nível {p.level}{p.level >= MAX_LEVEL && <MaxBadge />}</span>
          <span className="text-[11px] text-zinc-500 tabular-nums">{p.xp} XP · faltam {Math.max(0, p.need - p.into)}</span>
        </div>
        <div className="h-2 rounded-full bg-white/10 overflow-hidden">
          <div className="h-full rounded-full bg-gradient-to-r from-[#e0a96a] to-[color:var(--tech-accent)] transition-[width] duration-700" style={{ width: `${pct}%` }} />
        </div>
      </div>

      <div className="grid grid-cols-4 gap-2 text-center">
        {([["Curtidas", p.stats.likes], ["Posts", p.stats.posts], ["Comentários", p.stats.comments], ["Completos", p.stats.completed]] as const).map(([l, v]) => (
          <div key={l} className={`${card} py-3`}>
            <p className="text-base font-semibold tabular-nums leading-none">{v}</p>
            <p className="text-[10px] text-zinc-500 mt-1.5">{l}</p>
          </div>
        ))}
      </div>

      {since && (
        <div className={`${card} px-4 py-3 flex items-center gap-2.5 text-sm`}>
          <CalendarDays className="w-4 h-4 text-zinc-500" />
          <span className="text-zinc-400">Membro desde</span>
          <span className="ml-auto font-medium">{since}</span>
        </div>
      )}

      {ach.all.length > 0 && (
        <Section title="Conquistas" right={`${ach.all.filter((a) => got.has(a.id)).length}/${ach.all.length}`}>
          <div className="grid grid-cols-3 gap-2">
            {ach.all.map((a) => {
              const on = got.has(a.id);
              return (
                <div key={a.id} title={a.description} className={`${card} p-2.5 text-center ${on ? "" : "opacity-40 grayscale"}`}>
                  <div className="text-xl leading-none">{on ? a.icon : <Lock className="w-4 h-4 mx-auto text-zinc-500" />}</div>
                  <p className="text-[10px] font-medium mt-1.5 leading-tight">{a.title}</p>
                </div>
              );
            })}
          </div>
        </Section>
      )}

      {vids.length > 0 && (
        <Section title="Vídeos" right={String(vids.length)}>
          <div className="grid grid-cols-2 gap-2">
            {vids.map((v) => (
              <video key={v.id} src={v.url} controls preload="metadata" playsInline className="w-full aspect-video rounded-xl bg-black object-cover" aria-label={v.title || "Vídeo"} />
            ))}
          </div>
        </Section>
      )}

      {extra}
      {actions}
    </div>
  );
}
