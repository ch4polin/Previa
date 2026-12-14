"use client";

import { memo } from "react";
import Image from "next/image";
import { Eye, Flame, Heart, MessageCircle, Play, Share2, Trash2 } from "lucide-react";
import { compact } from "@/components/access/MediaSocial";
import Cover from "./Cover";
import { timeAgo, type FeedItem } from "./types";

interface FeedPostProps {
  item: FeedItem;
  category?: string;
  hotRank?: number;
  onOpen: () => void;
  onLike: () => void;
  onShare: () => void;
  onDelete?: () => void;
  onTag?: (tag: string) => void;
  priority?: boolean;
}

function FeedPostBase({ item, category, hotRank, onOpen, onLike, onShare, onDelete, onTag, priority }: FeedPostProps) {
  const isVideo = item.type === "video";
  const meta = [timeAgo(item.published_at), category].filter(Boolean).join(" · ");
  return (
    <article className="feed-in">
      <header className="flex items-center gap-2.5 pb-2.5">
        <Image src="/icon.png" alt="" width={32} height={32} className="w-8 h-8 rounded-[10px]" />
        <div className="min-w-0 flex-1 leading-tight">
          <p className="text-[13px] font-semibold">VIPFlix</p>
          {meta && <p className="text-[11px] text-zinc-500">{meta}</p>}
        </div>
        {hotRank && hotRank <= 3 ? (
          <span className="flex items-center gap-1 text-[11px] font-medium text-[color:var(--tech-hot)]">
            <Flame className="w-3.5 h-3.5" /> Em alta #{hotRank}
          </span>
        ) : item.is_featured ? (
          <span className="text-[11px] font-medium text-zinc-400">Destaque</span>
        ) : null}
        {onDelete && <button onClick={onDelete} aria-label="Apagar mídia" className="w-8 h-8 rounded-full text-zinc-500 hover:bg-white/5 flex items-center justify-center"><Trash2 className="w-4 h-4" /></button>}
      </header>

      <button onClick={onOpen} className="group relative block w-full text-left" aria-label={`Abrir ${item.title}`}>
        <Cover item={item} priority={priority} className="aspect-[16/10] w-full rounded-[20px] ring-1 ring-white/[0.07]" />
        <div className="absolute inset-0 rounded-[20px] bg-gradient-to-t from-black/45 via-transparent to-transparent" />
        {isVideo && (
          <span className="absolute inset-0 flex items-center justify-center">
            <span className="w-14 h-14 rounded-full bg-white/90 text-black flex items-center justify-center transition group-hover:scale-105 group-active:scale-95">
              <Play className="w-6 h-6 ml-0.5" fill="currentColor" />
            </span>
          </span>
        )}
        <span className="absolute left-3 bottom-3 flex items-center gap-1 text-[11px] font-medium text-white/90 bg-black/50 backdrop-blur px-2 py-1 rounded-full">
          <Eye className="w-3 h-3" /> {compact(item.views)}
        </span>
      </button>

      <h3 className="mt-3 text-[15px] font-medium leading-snug line-clamp-2">{item.title}</h3>

      {!!item.tags?.length && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {item.tags.slice(0, 5).map((t) => (
            <button
              key={t}
              onClick={() => onTag?.(t)}
              className="h-6 px-2.5 rounded-full text-[11px] font-medium text-[color:var(--tech-accent)] bg-[color:var(--tech-accent)]/10 ring-1 ring-[color:var(--tech-accent)]/20 transition hover:bg-[color:var(--tech-accent)]/20 active:scale-95"
            >
              #{t}
            </button>
          ))}
        </div>
      )}

      <footer className="flex items-center gap-1 -ml-2.5 mt-1">
        <button
          onClick={onLike}
          aria-label={item.liked ? "Descurtir" : "Curtir"}
          className={`flex items-center gap-1.5 h-10 px-2.5 rounded-full text-[13px] tabular-nums transition active:scale-95 hover:bg-white/5 ${item.liked ? "text-[color:var(--tech-hot)]" : "text-zinc-400"}`}
        >
          <Heart className="w-5 h-5" fill={item.liked ? "currentColor" : "none"} />
          {compact(item.likes)}
        </button>
        <button onClick={onOpen} aria-label="Comentários" className="flex items-center gap-1.5 h-10 px-2.5 rounded-full text-[13px] tabular-nums text-zinc-400 transition active:scale-95 hover:bg-white/5">
          <MessageCircle className="w-5 h-5" />
          {compact(item.comments)}
        </button>
        <button onClick={onShare} aria-label="Compartilhar" className="flex items-center gap-1.5 h-10 px-2.5 rounded-full text-[13px] text-zinc-400 transition active:scale-95 hover:bg-white/5 ml-auto">
          <Share2 className="w-5 h-5" />
        </button>
      </footer>
    </article>
  );
}

export default memo(FeedPostBase);
