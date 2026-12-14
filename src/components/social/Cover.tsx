"use client";

import type { FeedItem } from "./types";

/**
 * Capa do conteúdo.
 * - Foto: file_url / cover / thumbnail
 * - Vídeo: cover_url → thumbnail_url → primeiro quadro (#t=0.1) sem autoplay
 */
export default function Cover({ item, className = "", priority = false }: { item: FeedItem; className?: string; priority?: boolean }) {
  const src = item.cover_url || item.thumbnail_url || (item.type === "photo" ? item.file_url : "");
  const videoPoster = !src && item.type === "video" && item.file_url;
  // frame inicial da cena (~0.1s) — navegadores usam como poster/metadata
  const frameSrc = videoPoster ? `${item.file_url}${item.file_url.includes("#") ? "" : "#t=0.1"}` : "";

  return (
    <div className={`relative overflow-hidden bg-[color:var(--tech-surface-2)] ${className}`}>
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt=""
          loading={priority ? "eager" : "lazy"}
          fetchPriority={priority ? "high" : "auto"}
          decoding="async"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover"
        />
      ) : frameSrc ? (
        <video
          src={frameSrc}
          preload="metadata"
          muted
          playsInline
          autoPlay={false}
          className="absolute inset-0 w-full h-full object-cover pointer-events-none"
        />
      ) : (
        <div className="absolute inset-0 bg-gradient-to-br from-pink-900/40 to-fuchsia-900/30" />
      )}
    </div>
  );
}
