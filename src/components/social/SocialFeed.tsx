"use client";

import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import { Heart, ImagePlus, Loader2, MessageCircle, Play, Send, Share2, Trash2, X } from "lucide-react";
import { timeAgo } from "./types";
import { stripHashtags } from "@/lib/tags";
import Stories from "./Stories";
import { uploadSocialMedia } from "./media-upload";
import AdSlide, { type FeedAd } from "./AdSlide";
import { useAutoPreview } from "./useAutoPreview";
import { FrameOverlay } from "./FrameAvatar";
import { compact } from "@/components/access/MediaSocial";

type Post = {
  id: string;
  text: string;
  media_url?: string | null;
  media_type?: string;
  hashtags: string[];
  likes: number;
  comments: number;
  liked?: boolean;
  mine?: boolean;
  can_delete?: boolean;
  is_owner?: number;
  created_at: string;
  name?: string;
  avatar_url?: string | null;
  frame_id?: string | null;
  role?: string;
  verified?: number;
  level?: number;
};

// Vídeo do feed no mesmo comportamento das prévias em tela cheia: toca ao entrar em foco (um por vez),
// toque pausa/retoma (1º toque ativa o som se estiver mudo), botão de play no centro e indicador de carregando.
function FeedVideo({ id, src }: { id: string; src: string }) {
  const { box, active } = useAutoPreview(id, true);
  const ref = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    if (active) {
      v.play().catch(() => {
        v.muted = true;
        v.play().catch(() => {});
      });
    } else {
      v.pause();
    }
  }, [active]);

  function tap() {
    const v = ref.current;
    if (!v) return;
    if (v.muted && !v.paused) { v.muted = false; return; }
    if (v.paused) void v.play().catch(() => {});
    else v.pause();
  }

  return (
    <div ref={box} className="absolute inset-0 bg-black" onClick={tap}>
      <video
        ref={ref}
        src={src}
        playsInline
        loop
        preload="metadata"
        disablePictureInPicture
        disableRemotePlayback
        draggable={false}
        controlsList="nodownload noremoteplayback nofullscreen"
        onContextMenu={(e) => e.preventDefault()}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onWaiting={() => setBusy(true)}
        onPlaying={() => setBusy(false)}
        onCanPlay={() => setBusy(false)}
        className="absolute inset-0 w-full h-full object-contain bg-black"
      />
      {busy && playing && (
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <div className="w-11 h-11 rounded-full border-[3px] border-white/80 border-t-transparent animate-spin" />
        </div>
      )}
      {!playing && !busy && (
        <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-20 h-20 rounded-full bg-black/55 backdrop-blur border border-white/20 flex items-center justify-center pointer-events-none">
          <Play className="w-9 h-9 ml-1" fill="white" />
        </div>
      )}
    </div>
  );
}

export default function SocialFeed({
  canPost = true,
  onOpenProfile,
  focusId,
  hideIds,
}: {
  canPost?: boolean;
  onOpenProfile?: (name: string) => void;
  focusId?: string;
  hideIds?: Set<string>;
}) {
  const [posts, setPosts] = useState<Post[]>([]);
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState("");
  const [busy, setBusy] = useState(false);
  const [tag, setTag] = useState("");
  const [openC, setOpenC] = useState<string | null>(null);
  const [comments, setComments] = useState<{ id: string; text: string; name?: string; created_at: string }[]>([]);
  const [cText, setCText] = useState("");
  const [msg, setMsg] = useState("");
  const [sheet, setSheet] = useState<null | "post" | "story">(null);
  const [storyKey, setStoryKey] = useState(0);
  const [caption, setCaption] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [adCfg, setAdCfg] = useState<{ every: number; ads: (FeedAd | null)[] }>({ every: 0, ads: [] });

  const load = useCallback(async (silent = false) => {
    const r = await fetch(`/api/social/posts${tag ? `?tag=${encodeURIComponent(tag)}` : ""}`, { cache: "no-store" });
    const d = await r.json();
    const next: Post[] = d.posts || [];
    // Atualização automática: se a pessoa não está no topo, não insere posts novos (evita o feed "pular").
    setPosts((prev) => {
      if (!silent || !prev.length || (scrollRef.current?.scrollTop ?? 0) < 10) return next;
      const byId = new Map(next.map((x) => [x.id, x]));
      return prev.filter((x) => byId.has(x.id)).map((x) => byId.get(x.id) as Post);
    });
  }, [tag]);

  useEffect(() => {
    void load();
    const t = setInterval(() => { if (!document.hidden) void load(true); }, 15000);
    return () => clearInterval(t);
  }, [load]);

  // Anúncios sorteados pelo servidor (chance + engajamento), uma vez por abertura do feed.
  useEffect(() => {
    fetch("/api/ads/feed?slots=20", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => setAdCfg(d.enabled && d.every > 0 ? { every: d.every, ads: d.ads || [] } : { every: 0, ads: [] }))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!focusId || !posts.length) return;
    document.getElementById("post-" + focusId)?.scrollIntoView({ block: "start", behavior: "smooth" });
  }, [focusId, posts.length]);

  useEffect(() => {
    if (!file) { setPreview(""); return; }
    const u = URL.createObjectURL(file);
    setPreview(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);

  async function publish() {
    const v = text.trim();
    if ((!v && !file) || busy) return;
    setBusy(true);
    setMsg("");
    try {
      let media: { url: string; type: string } | null = null;
      if (file) media = await uploadSocialMedia(file);
      const r = await fetch("/api/social/posts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: v, media_url: media?.url, media_type: media?.type }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Falha");
      setText("");
      setFile(null);
      setSheet(null);
      await load();
      void fetch("/api/profile/achievements", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "unlock_welcome" }),
      });
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Erro");
    } finally {
      setBusy(false);
    }
  }

  async function publishStory() {
    if (!file || busy) return;
    setBusy(true);
    setMsg("");
    try {
      const up = await uploadSocialMedia(file);
      const r = await fetch("/api/social/stories", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ media_url: up.url, media_type: up.type, caption: caption.trim() || undefined }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || "Falha ao publicar o story");
      setFile(null);
      setCaption("");
      setSheet(null);
      setStoryKey((k) => k + 1);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Erro");
    } finally {
      setBusy(false);
    }
  }

  function openSheet(kind: "post" | "story") {
    setMsg("");
    setSheet(kind);
  }
  function closeSheet() {
    if (busy) return;
    setSheet(null);
    setFile(null);
    setMsg("");
  }

  async function like(id: string) {
    setPosts((ps) => ps.map((p) => (p.id === id ? { ...p, liked: !p.liked, likes: Math.max(0, p.likes + (p.liked ? -1 : 1)) } : p)));
    await fetch("/api/social/posts", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, action: "like" }) });
  }

  async function remove(id: string) {
    if (!confirm("Apagar este post?")) return;
    setPosts((ps) => ps.filter((p) => p.id !== id));
    await fetch("/api/social/posts", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, action: "hide" }) });
  }

  async function share(p: Post) {
    const url = location.origin + "/dashboard";
    try {
      if (navigator.share) await navigator.share({ title: `@${p.name || "user"}`, text: stripHashtags(p.text).slice(0, 80), url });
      else await navigator.clipboard.writeText(url);
    } catch { /* cancelado */ }
  }

  async function openComments(id: string) {
    setOpenC(id);
    const r = await fetch(`/api/social/comments?post_id=${id}`, { cache: "no-store" });
    const d = await r.json();
    setComments(d.comments || []);
  }

  async function sendComment() {
    if (!openC || !cText.trim()) return;
    const r = await fetch("/api/social/comments", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ post_id: openC, text: cText.trim() }) });
    if (r.ok) {
      setCText("");
      await openComments(openC);
      setPosts((ps) => ps.map((p) => (p.id === openC ? { ...p, comments: p.comments + 1 } : p)));
    }
  }

  return (
    <>
    <div ref={scrollRef} className="fixed inset-0 z-30 overflow-y-auto snap-y snap-mandatory overscroll-contain scrollbar-none bg-black">
      <div className="snap-start pt-[calc(6rem+env(safe-area-inset-top))] px-3 pb-3 space-y-3 max-w-md mx-auto">
        <Stories canPost={canPost} reloadKey={storyKey} onCreate={() => openSheet("story")} />

        {tag && (
          <button onClick={() => setTag("")} className="text-xs text-pink-300 px-2">
            Limpando filtro #{tag} ✕
          </button>
        )}

        {!posts.filter((p) => !hideIds?.has(p.id) || p.id === focusId).length && <p className="text-center text-sm text-zinc-500 py-12">Nenhum post ainda. Seja o primeiro!</p>}
      </div>

      {posts.filter((p) => !hideIds?.has(p.id) || p.id === focusId).map((p, idx) => {
        const body = stripHashtags(p.text);
        const slot = adCfg.every > 0 && (idx + 1) % adCfg.every === 0 ? adCfg.ads[(idx + 1) / adCfg.every - 1] : null;
        const tags = [...new Set(p.hashtags || [])];
        return (
          <Fragment key={p.id}>
          <article id={"post-" + p.id} className={`relative snap-start snap-always h-dvh w-full overflow-hidden bg-black ${focusId === p.id ? "ring-1 ring-inset ring-pink-500/50" : ""}`}>
            <header className="absolute z-10 inset-x-0 top-[calc(5rem+env(safe-area-inset-top))] flex items-center gap-2 px-3 py-2 bg-gradient-to-b from-black/60 to-transparent pointer-events-none [&_button]:pointer-events-auto">
              <span className="relative shrink-0"><button type="button" onClick={() => p.name && onOpenProfile?.(p.name)} className="w-9 h-9 rounded-full bg-zinc-800 overflow-hidden ring-1 ring-white/10 block">
                {p.avatar_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={p.avatar_url} alt="" className="w-full h-full object-cover" />
                ) : (
                  <span className="w-full h-full flex items-center justify-center text-xs text-zinc-500">{(p.name || "?")[0]?.toUpperCase()}</span>
                )}
              </button><FrameOverlay id={p.frame_id} /></span>
              <div className="min-w-0 flex-1">
                <button type="button" onClick={() => p.name && onOpenProfile?.(p.name)} className="text-sm font-semibold truncate block">
                  @{p.name || "user"}
                  {p.verified ? " ✔" : ""}
                  {p.is_owner ? <span className="ml-1 text-[10px] text-amber-300">Owner</span> : null}
                </button>
                <p className="text-[10px] text-zinc-500">{timeAgo(p.created_at)} · Lv.{p.level || 1}</p>
              </div>
              {(p.mine || p.can_delete) && <button onClick={() => void remove(p.id)} aria-label="Apagar post" className="w-8 h-8 rounded-full text-zinc-500 hover:bg-white/5 flex items-center justify-center"><Trash2 className="w-4 h-4" /></button>}
            </header>

            <div className="absolute inset-0 bg-black flex items-center justify-center overflow-hidden">
              {p.media_url ? (p.media_type === "video" ? (
                <FeedVideo id={p.id} src={p.media_url} />
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={p.media_url} alt="" loading="lazy" onDoubleClick={() => !p.liked && void like(p.id)} className="w-full h-full object-contain" />
              )) : (
                body && <p className="px-6 text-lg text-center whitespace-pre-wrap break-words leading-relaxed max-h-full overflow-y-auto scrollbar-none">{body}</p>
              )}
            </div>

            <div className="absolute right-3 bottom-[calc(6rem+env(safe-area-inset-bottom))] flex flex-col items-center gap-3 text-[11px] z-10 pointer-events-auto">
              <button onClick={() => void like(p.id)} className="flex flex-col items-center gap-1" aria-label="Curtir">
                <span className="w-11 h-11 rounded-full bg-black/55 backdrop-blur border border-white/15 flex items-center justify-center active:scale-90 transition">
                  <Heart className={`w-5 h-5 ${p.liked ? "text-pink-500 fill-pink-500" : ""}`} />
                </span>
                {compact(p.likes)}
              </button>
              <button onClick={() => void openComments(p.id)} className="flex flex-col items-center gap-1" aria-label="Comentários">
                <span className="w-11 h-11 rounded-full bg-black/55 backdrop-blur border border-white/15 flex items-center justify-center active:scale-90 transition">
                  <MessageCircle className="w-5 h-5" />
                </span>
                {compact(p.comments)}
              </button>
              <button onClick={() => void share(p)} className="flex flex-col items-center gap-1" aria-label="Compartilhar">
                <span className="w-11 h-11 rounded-full bg-black/55 backdrop-blur border border-white/15 flex items-center justify-center active:scale-90 transition">
                  <Share2 className="w-5 h-5" />
                </span>
                Enviar
              </button>
            </div>

            <div className="absolute z-10 inset-x-0 bottom-[calc(6rem+env(safe-area-inset-bottom))] pt-10 bg-gradient-to-t from-black/80 via-black/40 to-transparent pointer-events-none [&_button]:pointer-events-auto">
            <div className="pl-3 pr-16 pb-1 space-y-1.5 max-h-[22dvh] overflow-y-auto scrollbar-none pointer-events-auto">
              {body && p.media_url && <p className="text-sm whitespace-pre-wrap break-words leading-relaxed"><span className="font-semibold">@{p.name || "user"}</span> {body}</p>}
              {!!tags.length && (
                <div className="flex flex-wrap gap-1.5">
                  {tags.map((h) => (
                    <button key={h} type="button" onClick={() => setTag(h)} className="text-[11px] text-pink-300">#{h}</button>
                  ))}
                </div>
              )}
              {p.comments > 0 && <button onClick={() => void openComments(p.id)} className="text-xs text-zinc-400">Ver {p.comments === 1 ? "o comentário" : `os ${p.comments} comentários`}</button>}
            </div>
            </div>
          </article>
          {slot && <AdSlide ad={slot} />}
          </Fragment>
        );
      })}
    </div>

      {sheet && (
        <div className="fixed inset-0 z-[92] bg-black/70 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-4" onClick={closeSheet}>
          <div role="dialog" aria-modal="true" aria-label="Criar" onClick={(e) => e.stopPropagation()} className="w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl bg-[#141414] ring-1 ring-white/10 p-4 space-y-3 pb-[calc(1rem+env(safe-area-inset-bottom))]">
            <div className="flex items-center gap-2">
              <div className="flex-1 grid grid-cols-2 gap-1 p-1 rounded-full bg-white/5">
                {(["post", "story"] as const).map((k) => (
                  <button key={k} type="button" onClick={() => { setSheet(k); setMsg(""); }} className={`h-8 rounded-full text-xs font-semibold ${sheet === k ? "bg-[#c47b38] text-[#111214]" : "text-zinc-300"}`}>
                    {k === "post" ? "Post" : "Story"}
                  </button>
                ))}
              </div>
              <button type="button" onClick={closeSheet} aria-label="Fechar" className="w-8 h-8 rounded-full bg-white/5 flex items-center justify-center"><X className="w-4 h-4" /></button>
            </div>

            {sheet === "post" ? (
              <textarea
                value={text}
                onChange={(e) => setText(e.target.value)}
                placeholder="O que está acontecendo? As #hashtags vão para baixo do post"
                maxLength={2000}
                className="w-full min-h-[96px] bg-transparent text-sm outline-none resize-none placeholder:text-zinc-600"
              />
            ) : (
              <input value={caption} onChange={(e) => setCaption(e.target.value)} maxLength={200} placeholder="Legenda do story (opcional)" className="w-full px-3 py-2 rounded-xl bg-black/40 border border-white/10 text-sm" />
            )}

            {preview && (
              <div className="relative rounded-xl overflow-hidden bg-black">
                {file?.type.startsWith("video/") ? (
                  <video src={preview} controls playsInline className="w-full max-h-64" />
                ) : (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={preview} alt="" className="w-full max-h-64 object-cover" />
                )}
                <button type="button" onClick={() => setFile(null)} aria-label="Remover" className="absolute top-2 right-2 w-8 h-8 rounded-full bg-black/70 flex items-center justify-center"><X className="w-4 h-4" /></button>
              </div>
            )}

            <div className="flex items-center gap-2">
              <button type="button" onClick={() => fileRef.current?.click()} aria-label="Foto ou vídeo" className="h-9 w-9 rounded-full bg-white/5 flex items-center justify-center text-zinc-300 active:scale-95"><ImagePlus className="w-4 h-4" /></button>
              <input ref={fileRef} type="file" accept="image/*,video/*" className="hidden" onChange={(e) => { setFile(e.target.files?.[0] || null); e.target.value = ""; }} />
              {sheet === "post" && <span className="text-[10px] text-zinc-600">{text.length}/2000</span>}
              <div className="flex-1" />
              <button
                disabled={busy || (sheet === "post" ? !text.trim() && !file : !file)}
                onClick={() => void (sheet === "post" ? publish() : publishStory())}
                className="h-9 px-4 rounded-full bg-[#c47b38] text-[#111214] text-sm font-semibold disabled:opacity-40 active:scale-95 flex items-center gap-1.5"
              >
                {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />} {sheet === "post" ? "Publicar" : "Publicar story"}
              </button>
            </div>
            {msg && <p className="text-xs text-red-300">{msg}</p>}
          </div>
        </div>
      )}

      {openC && (
        <div className="fixed inset-0 z-[90] bg-black/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-3" onClick={() => setOpenC(null)}>
          <div onClick={(e) => e.stopPropagation()} className="w-full max-w-md max-h-[70dvh] flex flex-col rounded-2xl bg-[#141414] ring-1 ring-white/10 overflow-hidden">
            <div className="px-4 py-3 border-b border-white/10 flex items-center">
              <h3 className="text-sm font-semibold flex-1">Comentários</h3>
              <button onClick={() => setOpenC(null)} className="w-8 h-8 rounded-full bg-white/5">✕</button>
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
