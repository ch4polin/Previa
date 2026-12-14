"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Bookmark, ChevronRight, Heart, MessageCircle, Send, Share2 } from "lucide-react";
import { timeAgo } from "./types";

export type FeedAd = {
  id: string;
  advertiser: string;
  avatar_url: string | null;
  kind: "image" | "video";
  media_url: string | null;
  text: string;
  cta_label: string;
  click_url: string | null;
  likes: number;
  comments: number;
  shares: number;
  saves: number;
  liked: boolean;
  saved: boolean;
};

const J = { "Content-Type": "application/json" };
const post = (url: string, body: unknown) => fetch(url, { method: "POST", headers: J, body: JSON.stringify(body) });

/** Anúncio do feed no formato de um post patrocinado do Instagram. */
export default function AdSlide({ ad: initial }: { ad: FeedAd }) {
  const [ad, setAd] = useState(initial);
  const [open, setOpen] = useState(false);
  const [comments, setComments] = useState<{ id: string; text: string; name?: string; created_at: string }[]>([]);
  const [cText, setCText] = useState("");
  const root = useRef<HTMLElement>(null);
  const vid = useRef<HTMLVideoElement>(null);
  const seen = useRef(false);

  // Conta a impressão uma vez, quando o anúncio ocupa a tela; vídeo só toca enquanto visível.
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const io = new IntersectionObserver(
      ([e]) => {
        const on = e.isIntersecting && e.intersectionRatio >= 0.6;
        if (on && !seen.current) {
          seen.current = true;
          void post("/api/ads/event", { id: ad.id, type: "impression" }).catch(() => {});
        }
        const v = vid.current;
        if (v) {
          if (on) v.play().catch(() => {});
          else v.pause();
        }
      },
      { threshold: [0, 0.6, 1] }
    );
    io.observe(el);
    return () => io.disconnect();
  }, [ad.id]);

  const click = useCallback(() => {
    if (!ad.click_url) return;
    void post("/api/ads/event", { id: ad.id, type: "click" }).catch(() => {});
    window.open(ad.click_url, "_blank", "noopener,noreferrer");
  }, [ad.id, ad.click_url]);

  async function react(type: "like" | "save") {
    const k = type === "like" ? "liked" : "saved";
    const c = type === "like" ? "likes" : "saves";
    setAd((a) => ({ ...a, [k]: !a[k], [c]: Math.max(0, a[c] + (a[k] ? -1 : 1)) }));
    try {
      const r = await post("/api/ads/react", { id: ad.id, type });
      if (r.ok) {
        const j = await r.json();
        setAd((a) => ({ ...a, [k]: !!j.active, [c]: Number(j.count) || 0 }));
      }
    } catch {
      /* mantém o estado otimista */
    }
  }

  async function share() {
    const url = ad.click_url || location.href;
    try {
      if (navigator.share) await navigator.share({ title: ad.advertiser, text: ad.text.slice(0, 80), url });
      else await navigator.clipboard.writeText(url);
    } catch {
      return; // compartilhamento cancelado: não conta
    }
    setAd((a) => ({ ...a, shares: a.shares + 1 }));
    void post("/api/ads/event", { id: ad.id, type: "share" }).catch(() => {});
  }

  async function openComments() {
    setOpen(true);
    const r = await fetch(`/api/ads/comments?id=${encodeURIComponent(ad.id)}`, { cache: "no-store" });
    const j = await r.json().catch(() => ({}));
    setComments(j.comments || []);
  }

  async function sendComment() {
    const text = cText.trim();
    if (!text) return;
    const r = await post("/api/ads/comments", { id: ad.id, text });
    if (r.ok) {
      setCText("");
      setAd((a) => ({ ...a, comments: a.comments + 1 }));
      await openComments();
    }
  }

  return (
    <>
      <article ref={root} id={"ad-" + ad.id} className="snap-start snap-always h-dvh w-full max-w-md mx-auto flex flex-col pt-[calc(5rem+env(safe-area-inset-top))] pb-[calc(6rem+env(safe-area-inset-bottom))]">
        <header className="flex items-center gap-2 px-3 py-2">
          <span className="w-9 h-9 rounded-full bg-zinc-800 overflow-hidden ring-1 ring-white/10 shrink-0 flex items-center justify-center text-xs text-zinc-500">
            {ad.avatar_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={ad.avatar_url} alt="" className="w-full h-full object-cover" />
            ) : (
              (ad.advertiser || "?")[0]?.toUpperCase()
            )}
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold truncate">{ad.advertiser}</p>
            <p className="text-[10px] text-zinc-500">Patrocinado</p>
          </div>
          <span className="text-[10px] font-semibold px-2 py-1 rounded bg-amber-400 text-black">Anúncio</span>
        </header>

        <div className="flex-1 min-h-0 bg-black flex items-center justify-center overflow-hidden" onClick={click}>
          {ad.media_url ? (
            ad.kind === "video" ? (
              <video ref={vid} src={ad.media_url} muted loop playsInline preload="metadata" className="max-w-full max-h-full" />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={ad.media_url} alt="" loading="lazy" className="max-w-full max-h-full object-contain" />
            )
          ) : (
            <p className="px-6 text-lg text-center whitespace-pre-wrap break-words leading-relaxed max-h-full overflow-y-auto scrollbar-none">{ad.text}</p>
          )}
        </div>

        {ad.click_url && (
          <button onClick={click} className="mx-0 px-3 h-11 flex items-center justify-between bg-[#0a66d6] text-white text-sm font-semibold">
            {ad.cta_label}
            <ChevronRight className="w-4 h-4" />
          </button>
        )}

        <div className="px-3 pt-1 flex items-center gap-1 -ml-1">
          <button onClick={() => void react("like")} className={`flex items-center gap-1 h-9 px-2 rounded-full text-xs ${ad.liked ? "text-pink-400" : "text-zinc-400"}`}>
            <Heart className="w-5 h-5" fill={ad.liked ? "currentColor" : "none"} />
            {ad.likes}
          </button>
          <button onClick={() => void openComments()} className="flex items-center gap-1 h-9 px-2 rounded-full text-xs text-zinc-400">
            <MessageCircle className="w-5 h-5" />
            {ad.comments}
          </button>
          <button onClick={() => void share()} aria-label="Compartilhar" className="flex items-center gap-1 h-9 px-2 rounded-full text-xs text-zinc-400">
            <Share2 className="w-5 h-5" />
            {ad.shares}
          </button>
          <button onClick={() => void react("save")} aria-label="Salvar" className={`ml-auto flex items-center gap-1 h-9 px-2 rounded-full text-xs ${ad.saved ? "text-amber-300" : "text-zinc-400"}`}>
            <Bookmark className="w-5 h-5" fill={ad.saved ? "currentColor" : "none"} />
            {ad.saves}
          </button>
        </div>

        <div className="px-3 pb-1 max-h-[22dvh] overflow-y-auto scrollbar-none">
          {ad.text && ad.media_url && (
            <p className="text-sm whitespace-pre-wrap break-words leading-relaxed">
              <span className="font-semibold">{ad.advertiser}</span> {ad.text}
            </p>
          )}
        </div>
      </article>

      {open && (
        <div className="fixed inset-0 z-[90] bg-black/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-3" onClick={() => setOpen(false)}>
          <div onClick={(e) => e.stopPropagation()} className="w-full max-w-md max-h-[70dvh] flex flex-col rounded-2xl bg-[#141414] ring-1 ring-white/10 overflow-hidden">
            <div className="px-4 py-3 border-b border-white/10 flex items-center">
              <h3 className="text-sm font-semibold flex-1">Comentários</h3>
              <button onClick={() => setOpen(false)} className="w-8 h-8 rounded-full bg-white/5">✕</button>
            </div>
            <div className="flex-1 min-h-0 overflow-y-auto p-3 space-y-2">
              {comments.map((c) => (
                <div key={c.id} className="text-sm">
                  <span className="font-semibold text-xs text-zinc-300">@{c.name || "user"}</span>
                  <p className="text-zinc-200 whitespace-pre-wrap">{c.text}</p>
                  <p className="text-[10px] text-zinc-600">{timeAgo(c.created_at)}</p>
                </div>
              ))}
              {!comments.length && <p className="text-xs text-zinc-500 text-center py-6">Nenhum comentário</p>}
            </div>
            <div className="flex gap-2 p-3 border-t border-white/10">
              <input value={cText} onChange={(e) => setCText(e.target.value)} onKeyDown={(e) => e.key === "Enter" && void sendComment()} placeholder="Comentar…" className="flex-1 px-3 py-2 rounded-xl bg-black/40 border border-white/10 text-sm" />
              <button onClick={() => void sendComment()} className="w-10 h-10 rounded-xl bg-pink-600 flex items-center justify-center"><Send className="w-4 h-4" /></button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
