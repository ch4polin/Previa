"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  ChevronLeft,
  Play,
  RotateCw,
  Volume2,
  VolumeX,
  ExternalLink,
} from "lucide-react";
import MediaSocial, { useWatchTracker } from "@/components/access/MediaSocial";
import { DEFAULT_PLAYER_CFG, sanitizePlayerCfg, type PlayerCfg } from "@/lib/player-shared";

export type ViewerItem = {
  id: string;
  title: string;
  type: "video" | "photo";
  file_url: string;
  cover_url?: string | null;
  thumbnail_url?: string | null;
};

// ---------- cache leve (config do player e token do visitante) ----------
let cfgCache: { at: number; v: PlayerCfg } | null = null;
async function loadCfg(): Promise<PlayerCfg> {
  if (cfgCache && Date.now() - cfgCache.at < 60_000) return cfgCache.v;
  try {
    const r = await fetch("/api/player", { cache: "no-store" });
    if (r.ok) {
      const v = sanitizePlayerCfg(await r.json());
      cfgCache = { at: Date.now(), v };
      return v;
    }
  } catch {
    /* usa o padrão */
  }
  return DEFAULT_PLAYER_CFG;
}
function adEvent(type: "impression" | "click" | "complete" | "skip") {
  void fetch("/api/ads/event", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: "player-ad", type }) }).catch(() => {});
}
let tokenCache = "";
async function loadToken(): Promise<string> {
  if (tokenCache) return tokenCache;
  try {
    const r = await fetch("/api/profile", { cache: "no-store" });
    if (r.ok) tokenCache = String((await r.json()).token || "");
  } catch {
    /* sem marca d'água personalizada */
  }
  return tokenCache;
}

// ---------- anúncio antes do vídeo ----------
function AdLayer({ ad, onDone, onClose }: { ad: PlayerCfg["ad"]; onDone: () => void; onClose?: () => void }) {
  const [t, setT] = useState(0);
  const [vt, setVt] = useState({ cur: 0, dur: 0 });
  const [muted, setMuted] = useState(false);
  const ref = useRef<HTMLVideoElement>(null);
  const done = useRef(false);
  const started = useRef(false);
  const finish = useCallback(() => {
    if (done.current) return;
    done.current = true;
    onDone();
  }, [onDone]);

  useEffect(() => {
    const i = setInterval(() => setT((x) => x + 1), 1000);
    return () => clearInterval(i);
  }, []);
  useEffect(() => {
    adEvent("impression");
  }, []);
  const watched = useCallback(() => {
    if (done.current) return;
    adEvent("complete");
    finish();
  }, [finish]);
  useEffect(() => {
    if (ad.kind === "image" && t >= ad.image_seconds) watched();
  }, [t, ad.kind, ad.image_seconds, watched]);
  // Se o anúncio em vídeo não carregar, não trava o vídeo principal
  useEffect(() => {
    if (ad.kind !== "video") return;
    const id = setTimeout(() => {
      if (!started.current) finish();
    }, 8000);
    return () => clearTimeout(id);
  }, [ad.kind, finish]);
  useEffect(() => {
    const v = ref.current;
    if (!v || ad.kind !== "video") return;
    v.play().catch(() => {
      v.muted = true;
      setMuted(true);
      v.play().catch(() => finish());
    });
  }, [ad.kind, finish]);

  const canSkip = ad.skippable && t >= ad.skip_after;
  const wait = Math.max(0, ad.skip_after - t);
  const pctDone = ad.kind === "image" ? (t / ad.image_seconds) * 100 : vt.dur ? (vt.cur / vt.dur) * 100 : 0;
  const open = () => {
    if (!ad.click_url) return;
    adEvent("click");
    window.open(ad.click_url, "_blank", "noopener,noreferrer");
  };

  return (
    <div className="absolute inset-0 z-20 bg-black">
      <div className="absolute inset-0" onClick={open}>
        {ad.kind === "video" ? (
          <video
            ref={ref}
            src={ad.url}
            playsInline
            muted={muted}
            controlsList="nodownload noremoteplayback"
            disablePictureInPicture
            onPlaying={() => (started.current = true)}
            onTimeUpdate={(e) => setVt({ cur: e.currentTarget.currentTime, dur: e.currentTarget.duration || 0 })}
            onEnded={watched}
            onError={finish}
            className="w-full h-full object-contain"
          />
        ) : (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={ad.url} alt="" draggable={false} onError={finish} className="w-full h-full object-contain" />
        )}
      </div>
      <div className="absolute top-0 inset-x-0 p-3 flex items-center gap-2 bg-gradient-to-b from-black/70 to-transparent pointer-events-none">
        {onClose && (
          <button onClick={onClose} className="pointer-events-auto w-10 h-10 rounded-full bg-black/55 flex items-center justify-center" aria-label="Voltar">
            <ChevronLeft className="w-6 h-6" />
          </button>
        )}
        <span className="text-[11px] font-semibold px-2 py-1 rounded bg-amber-400 text-black">{ad.label}</span>
      </div>
      <div className="absolute bottom-0 inset-x-0 p-4 pb-6 flex items-end justify-between gap-3 bg-gradient-to-t from-black/80 to-transparent">
        {ad.click_url ? (
          <button onClick={open} className="flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white/15 backdrop-blur text-xs font-medium">
            <ExternalLink className="w-3.5 h-3.5" /> Saiba mais
          </button>
        ) : (
          <span />
        )}
        <div className="flex items-center gap-2">
          {ad.kind === "video" && (
            <button
              onClick={() => {
                const v = ref.current;
                if (v) v.muted = !v.muted;
                setMuted((m) => !m);
              }}
              className="w-10 h-10 rounded-full bg-black/55 flex items-center justify-center"
              aria-label="Som"
            >
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
          )}
          {ad.skippable && (
            <button
              onClick={canSkip ? () => { adEvent("skip"); finish(); } : undefined}
              disabled={!canSkip}
              className={`px-4 py-2.5 rounded-lg text-sm font-semibold border ${canSkip ? "bg-white text-black border-white" : "bg-black/60 text-zinc-300 border-white/20"}`}
            >
              {canSkip ? "Pular anúncio" : `Pular em ${wait}s`}
            </button>
          )}
        </div>
      </div>
      <div className="absolute bottom-0 inset-x-0 h-1 bg-white/15">
        <div className="h-full bg-amber-400 transition-[width] duration-300" style={{ width: `${Math.min(100, pctDone)}%` }} />
      </div>
    </div>
  );
}

// ---------- visualizador / player ----------
export default function MediaViewer({
  items,
  index,
  onIndex,
  onClose,
  standalone,
  stats,
}: {
  items: ViewerItem[];
  index: number;
  onIndex?: (i: number) => void;
  onClose?: () => void;
  standalone?: boolean;
  stats?: { likes: number; views: number };
}) {
  const root = useRef<HTMLDivElement>(null);
  const vid = useRef<HTMLVideoElement>(null);
  const item = items[index];
  const many = items.length > 1 && !standalone;
  const track = useWatchTracker(standalone ? undefined : item);

  const [cfg, setCfg] = useState<PlayerCfg | null>(cfgCache?.v || null);
  const [phase, setPhase] = useState<"ad" | "video">("video");
  const [decided, setDecided] = useState("");
  const [playing, setPlaying] = useState(false);
  const [cur, setCur] = useState(0);
  const [busy, setBusy] = useState(false);
  const [ended, setEnded] = useState(false);
  const [hold, setHold] = useState(false);
  const [muted, setMuted] = useState(false);
  const [shield, setShield] = useState(false);
  const [fade, setFade] = useState(false);
  const [token, setToken] = useState(tokenCache);

  const resume = useRef<{ t: number; play: boolean } | null>(null);
  const lock = useRef(0);
  const touch = useRef<{ x: number; y: number } | null>(null);

  // config + token do visitante (marca d'água)
  useEffect(() => {
    let alive = true;
    void loadCfg().then((c) => alive && setCfg(c));
    if (!standalone) void loadToken().then((t) => alive && setToken(t));
    return () => {
      alive = false;
    };
  }, [standalone]);

  // decide se mostra anúncio sempre que troca o item
  useEffect(() => {
    if (!cfg || !item) return;
    let seen = false;
    try {
      seen = sessionStorage.getItem("vf_ad_seen") === "1";
    } catch {
      /* sem storage */
    }
    const show = cfg.ad.enabled && !!cfg.ad.url && item.type === "video" && !(cfg.ad.frequency === "session" && seen) && Math.random() * 100 < cfg.ad.chance_eff;
    setPhase(show ? "ad" : "video");
    setDecided(item.id);
    setPlaying(false);
    setCur(0);
    setEnded(false);
    resume.current = null;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cfg, item?.id]);

  const finishAd = useCallback(() => {
    try {
      sessionStorage.setItem("vf_ad_seen", "1");
    } catch {
      /* sem storage */
    }
    setPhase("video");
  }, []);

  // tela cheia
  useEffect(() => {
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = "";
      try {
        screen.orientation?.unlock?.();
      } catch {
        /* sem suporte */
      }
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    };
  }, []);

  // proteção: escudo ao sair da tela/capturar
  useEffect(() => {
    if (!cfg?.protection.anti_print) return;
    const hide = () => {
      setShield(true);
      vid.current?.pause();
    };
    const vis = () => {
      if (document.hidden) hide();
    };
    const key = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      const shot =
        k === "printscreen" ||
        k === "snapshot" ||
        (e.metaKey && e.shiftKey && ["3", "4", "5", "s"].includes(k)) ||
        (e.ctrlKey && e.shiftKey && k === "s") ||
        (e.ctrlKey && ["p", "s"].includes(k));
      if (shot) {
        e.preventDefault();
        hide();
        try {
          void navigator.clipboard?.writeText("Conteúdo protegido");
        } catch {
          /* sem permissão */
        }
      }
    };
    const block = (e: Event) => e.preventDefault();
    document.addEventListener("visibilitychange", vis);
    window.addEventListener("blur", hide);
    window.addEventListener("pagehide", hide);
    window.addEventListener("beforeprint", hide);
    window.addEventListener("keyup", key, true);
    window.addEventListener("keydown", key, true);
    document.addEventListener("copy", block);
    document.addEventListener("cut", block);
    return () => {
      document.removeEventListener("visibilitychange", vis);
      window.removeEventListener("blur", hide);
      window.removeEventListener("pagehide", hide);
      window.removeEventListener("beforeprint", hide);
      window.removeEventListener("keyup", key, true);
      window.removeEventListener("keydown", key, true);
      document.removeEventListener("copy", block);
      document.removeEventListener("cut", block);
    };
  }, [cfg?.protection.anti_print]);

  // controles do vídeo
  const togglePlay = useCallback(() => {
    const v = vid.current;
    if (!v) return;
    if (v.ended) v.currentTime = 0;
    if (v.paused) void v.play().catch(() => {});
    else v.pause();
  }, []);

  // navegação com pequeno atraso: evita toques repetidos e dá tempo de trocar sem travar
  const go = useCallback(
    (d: number) => {
      if (!onIndex || items.length < 2) return;
      const now = Date.now();
      if (now < lock.current) return;
      lock.current = now + 450;
      setFade(true);
      setTimeout(() => {
        onIndex((index + d + items.length) % items.length);
        setFade(false);
      }, 160);
    },
    [index, items.length, onIndex]
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose?.();
      else if (e.key === " " && item?.type === "video" && phase === "video") {
        e.preventDefault();
        togglePlay();
      } else if (e.key === "ArrowUp" || e.key === "PageUp" || e.key === "ArrowLeft") {
        if (many) {
          e.preventDefault();
          go(-1);
        }
      } else if (e.key === "ArrowDown" || e.key === "PageDown" || e.key === "ArrowRight") {
        if (many) {
          e.preventDefault();
          go(1);
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go, many, onClose, item?.type, phase, togglePlay]);

  function onStageClick() {
    if (hold) return;
    if (item?.type === "video" && phase === "video") {
      const v = vid.current;
      if (v?.muted) {
        v.muted = false;
        setMuted(false);
        if (!v.paused) return;
      }
      togglePlay();
    }
  }

  if (!item) return null;

  const srcUrl = item.file_url;
  const next = many ? items[(index + 1) % items.length] : null;
  const prot = cfg?.protection;
  const isVideo = item.type === "video";
  const wmText = token ? `VIP • ${token.slice(0, 6).toUpperCase()}` : "VIPFlix";

  const ctl = "w-10 h-10 rounded-full flex items-center justify-center hover:bg-white/10 active:scale-90 transition";

  return (
    <div
      ref={root}
      className="fixed z-[60] bg-black overflow-hidden no-save text-white"
      style={{ inset: 0 }}
      onContextMenu={(e) => prot?.anti_download !== false && e.preventDefault()}
      onTouchStart={(e) => {
        const t = e.touches[0];
        if (hold) {
          touch.current = null;
          return;
        }
        touch.current = { x: t.clientX, y: t.clientY };
      }}
      onTouchEnd={(e) => {
        const st = touch.current;
        touch.current = null;
        if (!st || !many) return;
        const t = e.changedTouches[0];
        const dx = t.clientX - st.x;
        const dy = t.clientY - st.y;
        const absX = Math.abs(dx);
        const absY = Math.abs(dy);
        // swipe vertical prioritário (TikTok-like): cima = próxima, baixo = anterior
        if (absY > 56 && absY > absX * 1.15) {
          go(dy < 0 ? 1 : -1);
          return;
        }
        // swipe horizontal ainda funciona (foto ou vídeo)
        if (absX > 56 && absX > absY * 1.25) go(dx < 0 ? 1 : -1);
      }}
    >
      {!cfg && <div className="absolute inset-0 z-50 bg-black flex items-center justify-center"><div className="w-8 h-8 rounded-full border-2 border-pink-500 border-t-transparent animate-spin" /></div>}

      {/* palco */}
      <div className={`absolute inset-0 transition-opacity duration-150 ${fade ? "opacity-0" : "opacity-100"}`} onClick={onStageClick}>
        {isVideo ? (
          phase === "video" && cfg && decided === item.id && (
            <video
              ref={vid}
              key={item.id}
              src={srcUrl}
              poster={item.cover_url || item.thumbnail_url || undefined}
              autoPlay
              playsInline
              preload="auto"
              muted={muted}
              controlsList="nodownload noremoteplayback nofullscreen"
              disablePictureInPicture
              disableRemotePlayback
              draggable={false}
              onLoadedMetadata={(e) => {
                const v = e.currentTarget;
                if (v.paused && !resume.current) {
                  v.play().catch(() => {
                    v.muted = true;
                    setMuted(true);
                    v.play().catch(() => {});
                  });
                }
                if (resume.current) {
                  v.currentTime = resume.current.t;
                  if (resume.current.play) void v.play().catch(() => {});
                  else v.pause();
                  resume.current = null;
                }
              }}
              onPlay={() => {
                setPlaying(true);
                setEnded(false);
                track.onPlay();
              }}
              onPlaying={() => setBusy(false)}
              onWaiting={() => setBusy(true)}
              onCanPlay={() => setBusy(false)}
              onPause={() => {
                setPlaying(false);
                track.onPause();
              }}
              onTimeUpdate={(e) => {
                const v = e.currentTarget;
                setCur(v.currentTime);
                track.onTimeUpdate(e);
              }}
              onEnded={() => {
                setEnded(true);
                setPlaying(false);
                track.onEnded();
              }}
              className="absolute inset-0 w-full h-full object-contain bg-black"
            />
          )
        ) : (
          // eslint-disable-next-line @next/next/no-img-element
          <img key={item.id} src={item.file_url} alt="" draggable={false} className="absolute inset-0 w-full h-full object-contain select-none" />
        )}
      </div>

      {/* pré-carrega o próximo vídeo para a troca ser instantânea */}
      {next && next.type === "video" && cur > 1 && (
        <video key={`pre-${next.id}`} src={next.file_url} preload="metadata" muted playsInline className="hidden" />
      )}

      {/* anúncio antes do vídeo */}
      {cfg && isVideo && phase === "ad" && decided === item.id && <AdLayer ad={cfg.ad} onDone={finishAd} onClose={onClose} />}

      {/* marca d'água: logo em movimento, quase transparente */}
      {prot?.watermark && phase === "video" && (
        <div className="absolute inset-0 z-10 pointer-events-none overflow-hidden select-none" aria-hidden>
          {[0, 1].map((n) => (
            <span key={n} className="wm-move flex flex-col items-center gap-0.5" style={{ animationDelay: `${-n * 11}s, ${-n * 8}s` }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/logo.png" alt="" draggable={false} className="w-24 opacity-[0.09]" />
              <span className="text-[8px] font-semibold tracking-wider text-white/[0.07]">{wmText}</span>
            </span>
          ))}
        </div>
      )}

      {/* carregando */}
      {busy && playing && phase === "video" && (
        <div className="absolute inset-0 z-10 flex items-center justify-center pointer-events-none">
          <div className="w-11 h-11 rounded-full border-[3px] border-white/80 border-t-transparent animate-spin" />
        </div>
      )}

      {/* camada de controles */}
      {phase === "video" && (
        <div className="absolute inset-0 z-20 pointer-events-none">
          {/* vídeo: voltar e título no topo · foto: menu no rodapé para não cobrir o botão de passar */}
          <div className={`absolute inset-x-0 px-3 flex items-center gap-2 pointer-events-none top-0 pt-3 pb-8 bg-gradient-to-b from-black/60 to-transparent`}>
            {standalone ? (
              <a href="/" className="pointer-events-auto h-10 px-3 rounded-full bg-black/55 backdrop-blur flex items-center gap-1 text-xs font-semibold">
                <ChevronLeft className="w-4 h-4" /> VIPFlix
              </a>
            ) : (
              <button onClick={onClose} className={`${ctl} pointer-events-auto bg-black/40`} aria-label="Voltar">
                <ChevronLeft className="w-6 h-6" />
              </button>
            )}
          </div>

          {/* centro */}
          {isVideo && !playing && !busy && (
            <button onClick={togglePlay} className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-20 h-20 rounded-full bg-black/55 backdrop-blur border border-white/20 flex items-center justify-center pointer-events-auto active:scale-95 transition" aria-label="Reproduzir">
              {ended ? <RotateCw className="w-8 h-8" /> : <Play className="w-9 h-9 ml-1" fill="white" />}
            </button>
          )}

          {/* curtir / comentar / compartilhar (estilo Reels) */}
          {!standalone && (
            <MediaSocial item={item} shareEnabled={cfg?.share.enabled !== false} onPanel={setHold} />
          )}

          {/* navegação por swipe / toque; laterais removidas */}
        </div>
      )}

      {/* escudo anti-captura */}
      {shield && (
        <div className="absolute inset-0 z-50 bg-black flex flex-col items-center justify-center gap-2 text-center px-6" onClick={() => setShield(false)}>
          <p className="text-sm font-semibold">Conteúdo protegido</p>
          <p className="text-xs text-zinc-500">Toque para continuar</p>
        </div>
      )}
    </div>
  );
}
