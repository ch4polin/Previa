"use client";

import { Eye, Flame, Heart, Trash2 } from "lucide-react";
import { compact } from "@/components/access/MediaSocial";
import Cover from "./Cover";
import { MessageCircle } from "lucide-react";
import { stripHashtags } from "@/lib/tags";
import { timeAgo, type FeedItem } from "./types";

/** Carrossel horizontal "Em alta agora" (mobile) com número do ranking. */
export function TrendingRail({ items, onOpen }: { items: FeedItem[]; onOpen: (i: number) => void }) {
  if (!items.length) return null;
  return (
    <section aria-label="Em alta agora">
      <div className="flex items-center gap-2 px-1 mb-2.5">
        <Flame className="w-4 h-4 text-[color:var(--tech-hot)]" />
        <h2 className="text-sm font-semibold tracking-tight">Em alta agora</h2>
      </div>
      <div className="snap-row flex gap-3 overflow-x-auto scrollbar-none -mx-3 px-3 pb-1">
        {items.map((it, i) => (
          <button key={it.id} onClick={() => onOpen(i)} className="group relative shrink-0 w-[136px] text-left">
            <Cover item={it} className="aspect-[3/4] w-full rounded-2xl ring-1 ring-white/10 group-active:scale-[0.98] transition" />
            <div className="absolute inset-0 rounded-2xl bg-gradient-to-t from-black/85 via-black/10 to-transparent" />
            <span className="absolute left-2.5 top-1.5 text-[34px] leading-none font-black italic text-white/90 tabular-nums drop-shadow">{i + 1}</span>
            <div className="absolute inset-x-2.5 bottom-2.5">
              <p className="text-[12px] font-medium leading-tight line-clamp-2">{it.title}</p>
              <p className="mt-1 flex items-center gap-2 text-[10px] text-zinc-300/80 tabular-nums">
                <span className="flex items-center gap-0.5"><Eye className="w-3 h-3" />{compact(it.views)}</span>
                <span className="flex items-center gap-0.5"><Heart className="w-3 h-3" />{compact(it.likes)}</span>
              </p>
            </div>
          </button>
        ))}
      </div>
    </section>
  );
}

/** Lista ranqueada (aba "Em alta" e coluna lateral no desktop). */
export function TrendingList({ items, onOpen, compactMode = false }: { items: FeedItem[]; onOpen: (i: number) => void; compactMode?: boolean }) {
  return (
    <ol className="space-y-1.5">
      {items.map((it, i) => (
        <li key={it.id}>
          <button onClick={() => onOpen(i)} className="group w-full flex items-center gap-3 p-2 rounded-2xl text-left transition hover:bg-white/[0.04] active:bg-white/[0.06]">
            <span className={`w-6 text-center font-black italic tabular-nums ${i < 3 ? "text-[color:var(--tech-hot)] text-xl" : "text-zinc-600 text-lg"}`}>{i + 1}</span>
            <Cover item={it} className={`${compactMode ? "w-20 h-12" : "w-28 h-[68px]"} shrink-0 rounded-xl ring-1 ring-white/10`} />
            <div className="min-w-0 flex-1">
              <p className="text-[13px] font-medium leading-snug line-clamp-2">{it.title}</p>
              <p className="mt-1 flex items-center gap-3 text-[11px] text-zinc-500 tabular-nums">
                <span className="flex items-center gap-1"><Eye className="w-3 h-3" />{compact(it.views)}</span>
                <span className="flex items-center gap-1"><Heart className="w-3 h-3" />{compact(it.likes)}</span>
              </p>
            </div>
          </button>
        </li>
      ))}
    </ol>
  );
}

export type HotPost = { id: string; text: string; media_url?: string | null; media_type?: string; likes: number; comments: number; score: number; created_at: string; name?: string; avatar_url?: string | null };
export type HotEntry = { kind: "media"; id: string; score: number; item: FeedItem } | { kind: "post"; id: string; score: number; post: HotPost };

export const HOT_LIMIT = 10;

/** Em alta mesclado: os 10 mais engajados entre prévias e posts do feed (nada sem interação entra). */
export function buildHot(media: FeedItem[], posts: HotPost[]): HotEntry[] {
  const m: HotEntry[] = media.filter((i) => i.likes + i.comments + i.views > 0).map((item) => ({ kind: "media", id: "m:" + item.id, score: item.score, item }));
  const p: HotEntry[] = posts.filter((x) => x.likes + x.comments > 0).map((post) => ({ kind: "post", id: "p:" + post.id, score: post.score, post }));
  return [...m, ...p].sort((a, b) => b.score - a.score).slice(0, HOT_LIMIT);
}

export function HotMixList({ entries, onOpenMedia, onOpenPost, onDeleteMedia }: { entries: HotEntry[]; onOpenMedia: (item: FeedItem) => void; onOpenPost: (id: string) => void; onDeleteMedia?: (item: FeedItem) => void }) {
  return (
    <ol className="space-y-1.5">
      {entries.map((e, i) => {
        const rank = (
          <span className={`w-6 text-center font-black italic tabular-nums ${i < 3 ? "text-[color:var(--tech-hot)] text-xl" : "text-zinc-600 text-lg"}`}>{i + 1}</span>
        );
        if (e.kind === "media") {
          const it = e.item;
          return (
            <li key={e.id} className="relative">
              <button onClick={() => onOpenMedia(it)} className="group w-full flex items-center gap-3 p-2 rounded-2xl text-left transition hover:bg-white/[0.04] active:bg-white/[0.06]">
                {rank}
                <Cover item={it} className="w-28 h-[68px] shrink-0 rounded-xl ring-1 ring-white/10" />
                <div className="min-w-0 flex-1">
                  <p className="text-[10px] text-zinc-500 mb-0.5">{it.type === "video" ? "Vídeo" : "Foto"} · Mídias</p>
                  <p className="text-[13px] font-medium leading-snug line-clamp-2">{it.title}</p>
                  <p className="mt-1 flex items-center gap-3 text-[11px] text-zinc-500 tabular-nums">
                    <span className="flex items-center gap-1"><Eye className="w-3 h-3" />{compact(it.views)}</span>
                    <span className="flex items-center gap-1"><Heart className="w-3 h-3" />{compact(it.likes)}</span>
                    <span className="flex items-center gap-1"><MessageCircle className="w-3 h-3" />{compact(it.comments)}</span>
                  </p>
                </div>
              </button>
              {onDeleteMedia && <button onClick={() => onDeleteMedia(it)} aria-label="Apagar mídia" className="absolute top-2 right-2 w-8 h-8 rounded-full bg-black/50 text-zinc-300 hover:bg-black/70 flex items-center justify-center"><Trash2 className="w-4 h-4" /></button>}
            </li>
          );
        }
        const po = e.post;
        const body = stripHashtags(po.text);
        return (
          <li key={e.id}>
            <button onClick={() => onOpenPost(po.id)} className="group w-full flex items-center gap-3 p-2 rounded-2xl text-left transition hover:bg-white/[0.04] active:bg-white/[0.06]">
              {rank}
              <span className="w-28 h-[68px] shrink-0 rounded-xl ring-1 ring-white/10 bg-white/[0.04] overflow-hidden flex items-center justify-center">
                {po.media_url && po.media_type !== "video" ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={po.media_url} alt="" loading="lazy" className="w-full h-full object-cover" />
                ) : po.media_url ? (
                  <video src={po.media_url} muted playsInline preload="metadata" className="w-full h-full object-cover" />
                ) : (
                  <span className="text-[11px] text-zinc-500 px-2 line-clamp-3 text-center">{body || "#"}</span>
                )}
              </span>
              <div className="min-w-0 flex-1">
                <p className="text-[10px] text-zinc-500 mb-0.5">@{po.name || "user"} · Feed · {timeAgo(po.created_at)}</p>
                <p className="text-[13px] font-medium leading-snug line-clamp-2">{body || (po.media_type === "video" ? "Vídeo" : "Foto")}</p>
                <p className="mt-1 flex items-center gap-3 text-[11px] text-zinc-500 tabular-nums">
                  <span className="flex items-center gap-1"><Heart className="w-3 h-3" />{compact(po.likes)}</span>
                  <span className="flex items-center gap-1"><MessageCircle className="w-3 h-3" />{compact(po.comments)}</span>
                </p>
              </div>
            </button>
          </li>
        );
      })}
    </ol>
  );
}
