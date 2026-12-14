"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Heart, MessageCircle, Eye, Send, X, Share2, Trash2, Flag, Bookmark } from "lucide-react";
import { REPORT_REASONS } from "@/lib/report";
import { shareToken } from "@/lib/player-shared";
import Avatar from "@/components/social/Avatar";
import { timeAgo } from "@/components/social/types";

type Item = { id: string; type: "video" | "photo" };
type Comment = { id: string; name: string; text: string; created_at: string; mine?: number; avatar_url?: string | null };

const post = (body: Record<string, unknown>, keepalive = false) =>
  fetch("/api/interactions", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), keepalive });

export const compact = (n: number) =>
  n >= 1e6 ? (n / 1e6).toFixed(1).replace(".0", "") + "M" : n >= 1e3 ? (n / 1e3).toFixed(1).replace(".0", "") + "K" : String(n);

/** Abre o compartilhamento nativo ou copia o link público do vídeo. */
export async function shareLink(item: { id: string; title?: string }): Promise<"shared" | "copied"> {
  const url = `${location.origin}/v/${shareToken(item.id)}`;
  try {
    if (typeof navigator.share === "function") {
      await navigator.share({ title: item.title || "VIPFlix", url });
      return "shared";
    }
  } catch (e) {
    if ((e as Error)?.name === "AbortError") return "shared";
  }
  try {
    await navigator.clipboard.writeText(url);
  } catch {
    window.prompt("Copie o link", url);
  }
  return "copied";
}

/** Registra visualização (após 3s assistidos, evita contagem falsa) e quanto do vídeo foi visto. */
export function useWatchTracker(item?: Item) {
  const st = useRef({ id: "", counted: false, secs: 0, pct: 0, lastT: 0, done: false });

  const flush = useCallback(() => {
    const s = st.current;
    if (!s.id || (!s.secs && !s.done)) return;
    void post({ media: s.id, action: "progress", seconds: Math.round(s.secs), percent: s.pct, completed: s.done }, true).catch(() => {});
    s.secs = 0;
    s.done = false;
  }, []);

  useEffect(() => {
    st.current = { id: item?.id || "", counted: false, secs: 0, pct: 0, lastT: 0, done: false };
    return flush;
  }, [item?.id, flush]);

  return {
    onPlay: () => {},
    onTimeUpdate: (e: React.SyntheticEvent<HTMLVideoElement>) => {
      const v = e.currentTarget;
      const s = st.current;
      const dt = v.currentTime - s.lastT;
      if (dt > 0 && dt < 2) s.secs += dt; // ignora saltos (avançar o vídeo)
      s.lastT = v.currentTime;
      if (v.duration > 0) s.pct = Math.max(s.pct, (v.currentTime / v.duration) * 100);
      if (!s.counted && s.id && s.secs >= 3) {
        s.counted = true;
        void post({ media: s.id, action: "view" }).catch(() => {});
      }
    },
    onPause: flush,
    onEnded: () => {
      st.current.done = true;
      st.current.pct = 100;
      flush();
    },
  };
}

export default function MediaSocial({
  item,
  shareEnabled = true,
  onPanel,
  hiddenRail = false,
}: {
  item: Item & { title?: string };
  shareEnabled?: boolean;
  onPanel?: (open: boolean) => void;
  /** Esconde a coluna lateral (feed estilo Instagram / rolagem livre). */
  hiddenRail?: boolean;
}) {
  const [likes, setLikes] = useState(0);
  const [liked, setLiked] = useState(false);
  const [saved, setSaved] = useState(false);
  const [views, setViews] = useState(0);
  const [comments, setComments] = useState<Comment[]>([]);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [err, setErr] = useState("");
  const [pop, setPop] = useState(false);
  const [toast, setToast] = useState("");
  const [reporting, setReporting] = useState(false);
  const serverLiked = useRef(false);
  const likeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const sending = useRef(false);

  useEffect(() => {
    setOpen(false);
    setReporting(false);
    setErr("");
    setLikes(0);
    setViews(0);
    setLiked(false);
    setSaved(false);
    setComments([]);
    serverLiked.current = false;
    let alive = true;
    fetch(`/api/interactions?media=${encodeURIComponent(item.id)}`, { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        if (!alive) return;
        setLikes(d.likes || 0);
        setLiked(!!d.liked);
        setSaved(!!d.saved);
        serverLiked.current = !!d.liked;
        setViews(d.views || 0);
        setComments(Array.isArray(d.comments) ? d.comments : []);
      })
      .catch(() => {});
    if (item.type === "photo") void post({ media: item.id, action: "view" }).catch(() => {});
    return () => {
      alive = false;
      clearTimeout(likeTimer.current);
    };
  }, [item.id, item.type]);

  useEffect(() => onPanel?.(open || reporting), [open, reporting, onPanel]);

  // Curtida otimista: responde na hora e só envia ao servidor depois de uma pausa curta (evita toques repetidos)
  function like() {
    const next = !liked;
    setLiked(next);
    setLikes((n) => Math.max(0, n + (next ? 1 : -1)));
    setPop(true);
    setTimeout(() => setPop(false), 450);
    clearTimeout(likeTimer.current);
    likeTimer.current = setTimeout(async () => {
      if (next === serverLiked.current) return;
      const r = await post({ media: item.id, action: "like" }).catch(() => null);
      if (r?.ok) {
        const d = await r.json().catch(() => ({}));
        serverLiked.current = !!d.liked;
        setLiked(!!d.liked);
      } else {
        setLiked(serverLiked.current);
        setLikes((n) => Math.max(0, n + (next ? -1 : 1)));
      }
    }, 500);
  }

  async function save() {
    const next = !saved;
    setSaved(next);
    const r = await post({ media: item.id, action: "save" }).catch(() => null);
    if (r?.ok) {
      const d = await r.json().catch(() => ({}));
      setSaved(!!d.saved);
      setToast(d.saved ? "Salvo" : "Removido dos salvos");
    } else {
      setSaved(!next);
      setToast("Não foi possível salvar");
    }
    setTimeout(() => setToast(""), 1800);
  }

  async function send() {
    const v = text.trim();
    if (!v || sending.current) return;
    sending.current = true;
    setErr("");
    try {
      const r = await post({ media: item.id, action: "comment", text: v }).catch(() => null);
      const d = r ? await r.json().catch(() => ({})) : {};
      if (!r?.ok || !d.comment) return setErr(d.error || "Falha ao comentar");
      setText("");
      setComments((c) => [d.comment, ...c]);
    } finally {
      sending.current = false;
    }
  }

  async function remove(id: string) {
    const r = await post({ media: item.id, action: "delete-comment", id }).catch(() => null);
    if (r?.ok) setComments((c) => c.filter((x) => x.id !== id));
    else setErr("Não foi possível apagar");
  }

  async function report(reason: string) {
    const r = await fetch("/api/report", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ media: item.id, reason }) }).catch(() => null);
    setReporting(false);
    setToast(r?.ok ? "Denúncia enviada" : "Não foi possível denunciar");
    setTimeout(() => setToast(""), 1800);
  }

  async function share() {
    const r = await shareLink({ id: item.id, title: item.title });
    if (r === "copied") {
      setToast("Link copiado");
      setTimeout(() => setToast(""), 1800);
    }
  }

  const btn = "w-11 h-11 rounded-full bg-black/55 backdrop-blur border border-white/15 flex items-center justify-center active:scale-90 transition";
  return (
    <>
      {!hiddenRail && (
      <div className="absolute right-3 bottom-[calc(2rem+env(safe-area-inset-bottom))] flex flex-col items-center gap-3 text-[11px] z-10 pointer-events-auto">
        <button onClick={like} className="flex flex-col items-center gap-1" aria-label="Curtir">
          <span className={`${btn} ${pop ? "like-pop" : ""}`}>
            <Heart className={`w-5 h-5 ${liked ? "text-pink-500 fill-pink-500" : ""}`} />
          </span>
          {compact(likes)}
        </button>
        <button onClick={() => setOpen(true)} className="flex flex-col items-center gap-1" aria-label="Comentários">
          <span className={btn}>
            <MessageCircle className="w-5 h-5" />
          </span>
          {compact(comments.length)}
        </button>
        {shareEnabled && (
          <button onClick={share} className="flex flex-col items-center gap-1" aria-label="Compartilhar">
            <span className={btn}>
              <Share2 className="w-5 h-5" />
            </span>
            Enviar
          </button>
        )}
        <button onClick={save} className="flex flex-col items-center gap-1" aria-label={saved ? "Remover dos salvos" : "Salvar"}>
          <span className={btn}>
            <Bookmark className={`w-5 h-5 ${saved ? "text-pink-500 fill-pink-500" : ""}`} />
          </span>
          Salvar
        </button>
        <div className="flex flex-col items-center gap-1">
          <span className={btn}>
            <Eye className="w-5 h-5" />
          </span>
          {compact(views)}
        </div>
        <button onClick={() => setReporting(true)} className="flex flex-col items-center gap-1" aria-label="Denunciar">
          <span className={btn}>
            <Flag className="w-5 h-5" />
          </span>
        </button>
      </div>
      )}

      {toast && !hiddenRail && (
        <div className="absolute right-16 bottom-[calc(8rem+env(safe-area-inset-bottom))] z-20 px-3 py-1.5 rounded-lg bg-black/80 border border-white/15 text-xs pointer-events-none">{toast}</div>
      )}

      {reporting && (
        <div className="absolute inset-0 z-40 bg-black/70 flex items-end justify-center pointer-events-auto" onClick={() => setReporting(false)}>
          <div role="dialog" aria-label="Denunciar" onClick={(e) => e.stopPropagation()} className="w-full max-w-sm rounded-t-3xl bg-zinc-900 p-4 space-y-2 pb-[calc(1rem+env(safe-area-inset-bottom))]">
            <p className="text-sm font-semibold">Denunciar conteúdo</p>
            {Object.entries(REPORT_REASONS).map(([k, label]) => (
              <button key={k} onClick={() => report(k)} className="w-full h-11 rounded-xl bg-white/5 hover:bg-white/10 text-sm">
                {label}
              </button>
            ))}
          </div>
        </div>
      )}

      {open && (
        <>
          <button className="absolute inset-0 z-20 bg-black/40 pointer-events-auto" onClick={() => setOpen(false)} aria-label="Fechar comentários" />
          <div role="dialog" aria-label="Comentários" className="feed-in absolute inset-x-0 bottom-0 z-30 h-[70%] mx-auto max-w-xl bg-zinc-900/95 backdrop-blur-xl ring-1 ring-white/10 rounded-t-3xl flex flex-col pointer-events-auto">
            <div className="mx-auto mt-2 w-10 h-1 rounded-full bg-white/20" />
            <div className="flex items-center justify-between px-4 py-2.5 border-b border-white/10">
              <span className="text-sm font-semibold">Comentários · {comments.length}</span>
              <button onClick={() => setOpen(false)} aria-label="Fechar" className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-white/10">
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto px-4 py-3 space-y-4">
              {!comments.length && <p className="text-sm text-zinc-500 py-8 text-center">Seja o primeiro a comentar.</p>}
              {comments.map((c) => (
                <div key={c.id} className="flex gap-3 text-sm">
                  <Avatar src={c.avatar_url} className="w-9 h-9" />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs text-zinc-500">
                      <span className="font-semibold text-zinc-200">@{c.name}</span> · {timeAgo(c.created_at)}
                    </p>
                    <p className="text-zinc-100 break-words whitespace-pre-wrap">{c.text}</p>
                  </div>
                  {!!c.mine && (
                    <button onClick={() => remove(c.id)} aria-label="Apagar comentário" className="self-start p-1 text-zinc-500 hover:text-rose-400">
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
            {err && <p className="px-4 text-xs text-red-300">{err}</p>}
            <div className="flex items-center gap-2 p-3 border-t border-white/10 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
              <input
                value={text}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && send()}
                maxLength={300}
                placeholder="Adicione um comentário…"
                className="flex-1 min-w-0 h-11 px-4 rounded-full bg-white/5 ring-1 ring-white/10 text-base outline-none focus:ring-pink-500/50"
              />
              <button onClick={send} disabled={!text.trim()} className="w-11 h-11 shrink-0 rounded-full bg-pink-600 flex items-center justify-center disabled:opacity-40" aria-label="Enviar">
                <Send className="w-4 h-4" />
              </button>
            </div>
          </div>
        </>
      )}
    </>
  );
}
