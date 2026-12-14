"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Flame, Hash, Loader2, Play, Search } from "lucide-react";
import { normTag } from "@/lib/tags";
import Preloader from "@/components/landing/Preloader";
import { formatTimeRemaining } from "@/lib/utils";
import { clearStoredToken, clearStoredUser, getStoredToken, getStoredUser, setStoredToken, setStoredUser } from "@/lib/session-client";
import UnlockModal from "@/components/access/UnlockModal";
import ChatLauncher from "@/components/access/ChatLauncher";
import ProfileModal from "@/components/access/ProfileModal";
import MediaViewer from "@/components/player/MediaViewer";
import { shareLink } from "@/components/access/MediaSocial";
import TopBar from "@/components/social/TopBar";
import type { Status } from "@/lib/roles";
import MenuSheet from "@/components/social/MenuSheet";
import { rankForYou, mixMediaPattern } from "@/lib/rank";
import UsersModal from "@/components/social/UsersModal";
import { chatIsOpen, playPing } from "@/lib/sound";
import SocialFeed from "@/components/social/SocialFeed";
import BottomNav, { type Tab } from "@/components/social/BottomNav";
import ForumVF, { type Online } from "@/components/social/ForumVF";
import FeedPost from "@/components/social/FeedPost";
import Cover from "@/components/social/Cover";
import UsernameGate from "@/components/social/UsernameGate";
import SetPasswordGate from "@/components/social/SetPasswordGate";
import { TrendingList, HotMixList, buildHot, type HotPost } from "@/components/social/TrendingRail";
import { publishedMs, type Category, type FeedItem } from "@/components/social/types";

const PAGE = 8;

function DashboardContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const sidParam = searchParams.get("sid");

  const [remaining, setRemaining] = useState(300);
  const [expired, setExpired] = useState(false);
  const [permanent, setPermanent] = useState(false);
  // O contador ao lado da foto só aparece na primeira entrada; depois fica no Menu.
  const [firstVisit, setFirstVisit] = useState(false);
  useEffect(() => {
    try {
      if (localStorage.getItem("vf_timer_seen")) return;
      localStorage.setItem("vf_timer_seen", "1");
      setFirstVisit(true);
    } catch {
      /* sem armazenamento: o tempo continua no Menu */
    }
  }, []);
  const [ready, setReady] = useState(false);

  const [categories, setCategories] = useState<Category[]>([]);
  const [items, setItems] = useState<FeedItem[]>([]);
  const [loadingFeed, setLoadingFeed] = useState(true);

  const [tab, setTab] = useState<Tab>("explore");
  const [hotPosts, setHotPosts] = useState<HotPost[]>([]);
  const [focusPost, setFocusPost] = useState("");
  const [filter, setFilter] = useState("all");
  const [tag, setTag] = useState("");
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<"new" | "views" | "likes">("new");
  const [visible, setVisible] = useState(PAGE);

  const [viewer, setViewer] = useState<{ items: FeedItem[]; index: number } | null>(null);
  const [showUnlock, setShowUnlock] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [usersOpen, setUsersOpen] = useState(false);
  const [myStatus, setMyStatus] = useState<Status>("online");
  const [profile, setProfile] = useState<{ name: string; has_username: boolean; has_password?: boolean; avatar_url?: string | null; frame_id?: string | null; role?: string } | null>(null);
  const [profileLoaded, setProfileLoaded] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [chatReq, setChatReq] = useState(0);
  const [mode] = useState<"foryou" | "new">("foryou");
  const [seed, setSeed] = useState(() => Math.floor(Math.random() * 2 ** 31));
  const [online, setOnline] = useState<Online>({ count: 0, users: [] });
  const [toast, setToast] = useState("");
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sentinel = useRef<HTMLDivElement>(null);

  const say = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(""), 2200);
  }, []);

  const syncRef = useRef<() => Promise<void>>(async () => {});
  // Servidor = fonte da verdade do tempo. Usa o token da URL ou o salvo no aparelho.
  const sync = useCallback(async () => {
    try {
      const sid = sidParam || getStoredToken();
      const r = await fetch(`/api/session/validate${sid ? `?sid=${encodeURIComponent(sid)}` : ""}`, { cache: "no-store" });
      const d = await r.json().catch(() => ({}));
      if (d.none) {
        clearStoredToken();
        router.replace("/");
        return;
      }
      if (d.sessionId) {
        setStoredToken(d.sessionId);
        if (sidParam) router.replace("/dashboard");
      }
      if (d.valid) {
        setExpired(false);
        setPermanent(!!d.permanent);
        setRemaining(d.permanent ? 0 : d.remainingSeconds);
      } else if (d.expired) {
        setExpired(true);
        setRemaining(0);
      } else {
        // Resposta inconclusiva (banco indisponível): tenta de novo em vez de mostrar um tempo que não veio do servidor
        setTimeout(() => void syncRef.current(), 3000);
      }
    } catch {
      setTimeout(() => void syncRef.current(), 3000);
    } finally {
      setReady(true);
    }
  }, [router, sidParam]);

  useEffect(() => {
    syncRef.current = sync;
  }, [sync]);

  const loadFeed = useCallback((silent = false) => {
    if (!silent) setLoadingFeed(true);
    fetch("/api/feed", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        if (Array.isArray(d.media)) {
          setCategories(d.categories || []);
          setItems(d.media);
        }
      })
      .catch(() => {})
      .finally(() => setLoadingFeed(false));
  }, []);

  // Perfil fixo: se o aparelho já tem usuário salvo e o servidor ainda não, restaura sem pedir de novo.
  const loadProfile = useCallback(async () => {
    try {
      const r = await fetch("/api/profile", { cache: "no-store" });
      const d = r.ok ? await r.json() : null;
      if (!d) {
        // Sem perfil no servidor: obriga a tela de criação (não entra no feed como visitante).
        setProfile({ name: "", has_username: false, has_password: false });
        return;
      }
      if (d.has_username) {
        setStoredUser(d.name);
        setProfile({ name: d.name || "", has_username: true, has_password: !!d.has_password, avatar_url: d.avatar_url, frame_id: d.frame_id, role: d.role });
        return;
      }
      const saved = getStoredUser();
      if (saved) {
        const pr = await fetch("/api/profile", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name: saved }),
        });
        if (pr.ok) {
          const pd = await pr.json().catch(() => ({}));
          setProfile({ name: pd.name || saved, has_username: true, has_password: true, avatar_url: d.avatar_url, frame_id: d.frame_id });
          return;
        }
        clearStoredUser(); // nome salvo já pertence a outra pessoa
      }
      setProfile({ name: d.name || "", has_username: false, has_password: !!d.has_password, avatar_url: d.avatar_url, frame_id: d.frame_id });
    } catch {
      setProfile({ name: "", has_username: false, has_password: false });
    } finally {
      setProfileLoaded(true);
    }
  }, []);

  useEffect(() => {
    void sync();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!ready || expired || permanent) return;
    const tick = setInterval(() => {
      setRemaining((prev) => {
        if (prev <= 1) {
          setExpired(true);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    const resync = setInterval(() => void sync(), 30000);
    return () => {
      clearInterval(tick);
      clearInterval(resync);
    };
  }, [ready, expired, permanent, sync]);

  useEffect(() => {
    if (ready && !expired) {
      loadFeed();
      void loadProfile();
    }
  }, [ready, expired, loadFeed, loadProfile]);

  // Presença: batimento a cada 20s (só com a aba visível) e lista de usuários online
  useEffect(() => {
    if (!ready || expired || !profile?.has_username) return;
    let beating = false;
    const beat = () => {
      if (beating) return;
      beating = true;
      setMyStatus("online");
      fetch("/api/presence", { method: "POST", cache: "no-store", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ away: document.hidden }) })
        .then((r) => r.json())
        .then((d) => {
          if (!d || !Array.isArray(d.users)) return;
          setOnline({ count: d.count, users: d.users });
          const notes: { kind: string; from_name: string }[] = Array.isArray(d.notes) ? d.notes : [];
          const n = notes.find((x) => x.kind === "match") || notes[0];
          if (n) say(n.kind === "match" ? `💞 Match com @${n.from_name}!` : n.kind === "wave" ? `👋 @${n.from_name} acenou para você` : n.kind === "friend_request" ? `🤝 @${n.from_name} quer ser seu amigo` : n.kind === "friend_accept" ? `🤝 @${n.from_name} aceitou sua amizade` : `❤ @${n.from_name} curtiu seu perfil`);
        })
        .catch(() => {})
        .finally(() => { beating = false; });
    };
    beat();
    const t = setInterval(beat, 20000);
    // Qualquer ação do usuário renova o sinal (no máx. 1x a cada 10s) e volta a bolinha para verde.
    let last = Date.now();
    const act = () => {
      if (Date.now() - last > 10000) {
        last = Date.now();
        beat();
      }
    };
    const events = ["pointerdown", "keydown", "scroll", "touchstart"] as const;
    events.forEach((e) => window.addEventListener(e, act, { passive: true }));
    document.addEventListener("visibilitychange", beat);
    window.addEventListener("focus", beat);
    return () => {
      clearInterval(t);
      events.forEach((e) => window.removeEventListener(e, act));
      document.removeEventListener("visibilitychange", beat);
      window.removeEventListener("focus", beat);
    };
  }, [ready, expired, profile?.has_username, say]);

  // Mensagens privadas: som + aviso quando chega mensagem nova
  const dmSeen = useRef<number | null>(null);
  useEffect(() => {
    if (!ready || expired || !profile?.has_username) return;
    const poll = () => {
      if (document.hidden) return;
      fetch("/api/dm?unread=1", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          if (!d) return;
          const n = Number(d.unread || 0);
          if (dmSeen.current !== null && n > dmSeen.current && !chatIsOpen()) {
            playPing();
            say(`💬 Nova mensagem${d.from ? ` de @${d.from}` : ""}`);
          }
          dmSeen.current = n;
        })
        .catch(() => {});
    };
    poll();
    const t = setInterval(poll, 8000);
    return () => clearInterval(t);
  }, [ready, expired, profile?.has_username, say]);

  // ---------- listas derivadas ----------
  const catName = useMemo(() => new Map(categories.map((c): [string, string] => [c.id, c.name])), [categories]);

  const latest = useMemo(() => [...items].sort((a, b) => publishedMs(b) - publishedMs(a)), [items]);

  const trending = useMemo(
    () => items.filter((m) => m.type === "video" && m.likes + m.comments + m.views > 0).sort((a, b) => b.score - a.score || publishedMs(b) - publishedMs(a)).slice(0, 20),
    [items]
  );
  const hotMix = useMemo(() => buildHot(items, hotPosts), [items, hotPosts]);
  const hotMedia = useMemo(() => hotMix.flatMap((e) => (e.kind === "media" ? [e.item] : [])), [hotMix]);
  useEffect(() => {
    if (!ready || expired) return;
    const pull = () => fetch("/api/social/posts", { cache: "no-store" }).then((r) => r.json()).then((d) => setHotPosts(d.posts || [])).catch(() => {});
    void pull();
    const t = setInterval(() => { if (!document.hidden) void pull(); }, 20000);
    return () => clearInterval(t);
  }, [ready, expired]);
  const hotRank = useMemo(() => new Map(trending.slice(0, 3).map((m, i): [string, number] => [m.id, i + 1])), [trending]);

  const matches = useCallback(
    (m: FeedItem) => {
      if (filter !== "all" && m.category_id !== filter) return false;
      const tags = m.tags || [];
      if (tag && !tags.includes(tag)) return false;
      const s = q.trim().toLowerCase();
      if (!s) return true;
      const nt = normTag(s);
      if (s.startsWith("#")) return !nt || tags.some((x) => x.startsWith(nt));
      return m.title.toLowerCase().includes(s) || (!!nt && tags.some((x) => x.includes(nt)));
    },
    [filter, tag, q]
  );
  const feedList = useMemo(() => {
    const base = latest.filter(matches);
    return mode === "foryou" && !q.trim() ? rankForYou(base, seed) : base;
  }, [latest, matches, mode, seed, q]);
  const exploreList = useMemo(() => mixMediaPattern(sort === "new" ? feedList : [...feedList].sort((a, b) => b[sort] - a[sort])), [feedList, sort]);
  const likedList = useMemo(() => latest.filter((m) => m.liked), [latest]);
  const savedList = useMemo(() => latest.filter((m) => m.saved), [latest]);

  useEffect(() => setVisible(PAGE), [filter, tag, q, tab]);

  // rolagem infinita do feed
  useEffect(() => {
    const el = sentinel.current;
    if (!el || tab !== "feed") return;
    const io = new IntersectionObserver((e) => e[0].isIntersecting && setVisible((v) => v + PAGE), { rootMargin: "600px" });
    io.observe(el);
    return () => io.disconnect();
  }, [tab, feedList.length, loadingFeed]);

  // ---------- ações ----------
  const patch = useCallback((id: string, fn: (m: FeedItem) => FeedItem) => setItems((prev) => prev.map((m) => (m.id === id ? fn(m) : m))), []);

  // ADM logado apaga a mídia de vez (o servidor confere o cargo)
  const removeMedia = useCallback(
    async (item: FeedItem) => {
      if (!confirm("Apagar esta mídia de vez?")) return;
      setItems((prev) => prev.filter((m) => m.id !== item.id));
      await fetch(`/api/media?id=${encodeURIComponent(item.id)}`, { method: "DELETE" }).catch(() => {});
      loadFeed(true);
    },
    [loadFeed]
  );

  const like = useCallback(
    async (item: FeedItem) => {
      if (profile && !profile.has_username) return; // o UsernameGate já está aberto
      const next = !item.liked;
      patch(item.id, (m) => ({ ...m, liked: next, likes: Math.max(0, m.likes + (next ? 1 : -1)) }));
      try {
        const r = await fetch("/api/interactions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ media: item.id, action: "like" }),
        });
        if (!r.ok) throw new Error();
      } catch {
        patch(item.id, (m) => ({ ...m, liked: item.liked, likes: item.likes }));
        say("Não foi possível curtir agora");
      }
    },
    [patch, profile, say]
  );

  const share = useCallback(
    async (item: FeedItem) => {
      const r = await shareLink(item).catch(() => null);
      if (r === "copied") say("Link copiado");
    },
    [say]
  );

  const pickTag = useCallback((t: string) => {
    setTag((cur) => (cur === t ? "" : t));
    if (typeof window !== "undefined") window.scrollTo({ top: 0, behavior: "smooth" });
  }, []);

  const open = useCallback((list: FeedItem[], item: FeedItem) => setViewer({ items: list, index: Math.max(0, list.indexOf(item)) }), []);

  // Logo / toque na aba ativa: volta ao topo; no Início também renova o feed (nova ordem + dados novos)
  const refreshHome = useCallback(() => {
    setTab("explore");
    setFilter("all");
    setTag("");
    setQ("");
    setSeed(Math.floor(Math.random() * 2 ** 31));
    setVisible(PAGE);
    loadFeed(true);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, [loadFeed]);

  const onRetap = useCallback(
    (t: Tab) => {
      if (t === "feed") refreshHome();
      else window.scrollTo({ top: 0, behavior: "smooth" });
    },
    [refreshHome]
  );

  const timeLabel = permanent
    ? "Ilimitado"
    : remaining >= 86400
      ? `${Math.ceil(remaining / 86400)}d`
      : remaining >= 3600
        ? `${Math.ceil(remaining / 3600)}h`
        : formatTimeRemaining(remaining);

  // Um único preloader (só logo) cobre todo o carregamento e some com fade.
  const booting = !ready || (!expired && !profileLoaded);
  const needsUsername = profileLoaded && !expired && !(profile?.has_username);
  const needsPassword = !!profile && profile.has_username && profile.has_password === false;
  const pre = <Preloader visible={booting} variant="tech" />;
  if (booting) return <>{pre}</>;

  if (expired) {
    return (
      <>
        {pre}
        <div className="app-tech min-h-dvh">
          <UnlockModal locked onClose={() => {}} onUnlocked={() => void sync()} />
          <ChatLauncher dim={menuOpen} />
        </div>
      </>
    );
  }

  if (needsUsername) {
    return (
      <>
        {pre}
        <UsernameGate
          onDone={(name) => {
            setStoredUser(name);
            setProfile({ name, has_username: true, has_password: true });
            void loadProfile();
          }}
        />
      </>
    );
  }
  if (needsPassword) {
    return (
      <>
        {pre}
        <SetPasswordGate
          name={profile?.name || ""}
          onDone={() => {
            setProfile((prev) => (prev ? { ...prev, has_password: true } : prev));
            void loadProfile();
          }}
        />
      </>
    );
  }
  const shown = feedList.slice(0, visible);

  return (
    <>
      {pre}
      <div className="app-tech relative min-h-dvh">

        <TopBar
          avatar={profile?.avatar_url}
          role={profile?.role}
          frame={profile?.frame_id}
          onProfile={() => setProfileOpen(true)}
          onAccess={() => setShowUnlock(true)}
          onLogo={refreshHome}
          status={myStatus}
          countdown={firstVisit && !permanent && remaining <= 300 ? formatTimeRemaining(remaining) : undefined}
        />

        <div className={`relative max-w-5xl mx-auto px-4 ${tab === "feed" || tab === "trending" ? "pt-3" : "pt-6"} pb-36 lg:grid lg:grid-cols-[minmax(0,600px)_300px] lg:justify-center lg:gap-8`}>
          <main className="min-w-0 space-y-6">
            {/* ---------- INÍCIO ---------- */}
            {tab === "feed" && (
              <>
                <section className="space-y-6" aria-label="Feed">
                  {shown.map((m, i) => (
                    <FeedPost
                      key={m.id}
                      priority={i < 2}
                      item={m}
                      category={m.category_id ? catName.get(m.category_id) : undefined}
                      hotRank={hotRank.get(m.id)}
                      onOpen={() => open(feedList, m)}
                      onLike={() => void like(m)}
onShare={() => void share(m)}
                        onDelete={profile?.role === "admin" ? () => void removeMedia(m) : undefined}
                        onTag={pickTag}
                      />
                  ))}
                  {loadingFeed &&
                    Array.from({ length: 2 }).map((_, i) => (
                      <div key={i} className="rounded-[20px] overflow-hidden animate-pulse">
                        <div className="h-14" />
                        <div className="aspect-[16/10] bg-white/[0.04]" />
                        <div className="h-20" />
                      </div>
                    ))}
                  {!loadingFeed && !feedList.length && <Empty filtered={items.length > 0} />}
                  {shown.length < feedList.length && (
                    <div ref={sentinel} className="flex justify-center py-4 text-zinc-600">
                      <Loader2 className="w-5 h-5 animate-spin" />
                    </div>
                  )}
                </section>
              </>
            )}

            {/* ---------- EM ALTA ---------- */}
            {tab === "trending" && (
              <section aria-label="Em alta">
                {loadingFeed ? (
                  <div className="space-y-2">{Array.from({ length: 6 }).map((_, i) => <div key={i} className="h-[84px] rounded-2xl bg-white/[0.04] animate-pulse" />)}</div>
                ) : hotMix.length ? (
                  <HotMixList
                    entries={hotMix}
                    onOpenMedia={(it) => setViewer({ items: hotMedia, index: Math.max(0, hotMedia.findIndex((x) => x.id === it.id)) })}
                    onOpenPost={(id) => { setFocusPost(id); setTab("explore"); }}
                    onDeleteMedia={profile?.role === "admin" ? (m) => void removeMedia(m) : undefined}
                  />
                ) : (
                  <p className="text-center text-sm text-zinc-500 py-12">Ainda não há conteúdo em alta. Curta e comente para ele aparecer aqui.</p>
                )}
              </section>
            )}

            {/* ---------- EXPLORAR ---------- */}
            {tab === "explore" && (
              <section aria-label="Explorar" className="space-y-3">
                <h2 className="text-sm font-semibold tracking-wide px-0.5">Feed</h2>
                <SocialFeed
                  focusId={focusPost}
                  canPost={!!profile?.has_username}
                  onOpenProfile={(name) => {
                    /* profile sheet via users modal path if exists */
                    setUsersOpen(true);
                  }}
                />
              </section>
            )}
            {tab === "forum" && <ForumVF online={online} />}
            {tab === "liked" && (
              <section aria-label="Curtidos">
                <h1 className="text-xl font-semibold tracking-tight mb-4">Curtidos</h1>
                {likedList.length ? (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                    {likedList.map((m) => (
                      <button key={m.id} onClick={() => open(likedList, m)} className="text-left">
                        <Cover item={m} className="aspect-[4/5] w-full rounded-2xl ring-1 ring-white/10" />
                        <p className="mt-1 text-xs line-clamp-2">{m.title}</p>
                      </button>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-zinc-500 text-center py-20">Toque no coração para salvar aqui.</p>
                )}
                {!!savedList.length && (
                  <>
                    <h2 className="text-xl font-semibold tracking-tight mt-8 mb-4">Salvos</h2>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                      {savedList.map((m) => (
                        <button key={m.id} onClick={() => open(savedList, m)} className="text-left">
                          <Cover item={m} className="aspect-[4/5] w-full rounded-2xl ring-1 ring-white/10" />
                          <p className="mt-1 text-xs line-clamp-2">{m.title}</p>
                        </button>
                      ))}
                    </div>
                  </>
                )}
              </section>
            )}
          </main>

          {/* ---------- COLUNA LATERAL (desktop) ---------- */}
          <aside className="hidden lg:block">
            <div className="sticky top-20 rounded-[22px] bg-[color:var(--tech-surface)] ring-1 ring-white/[0.07] p-3">
              <div className="flex items-center gap-2 px-2 pt-1 pb-2">
                <Flame className="w-4 h-4 text-[color:var(--tech-hot)]" />
                <h2 className="text-sm font-semibold">Em alta</h2>
              </div>
              <TrendingList items={trending.slice(0, 5)} compactMode onOpen={(i) => setViewer({ items: trending, index: i })} />
            </div>
          </aside>
        </div>

        <BottomNav tab={tab} onTab={(t) => { setTab(t); window.scrollTo({ top: 0 }); }} onRetap={onRetap} onMenu={() => setMenuOpen(true)} menuOpen={menuOpen} />
        <MenuSheet
          open={menuOpen}
          onClose={() => setMenuOpen(false)}
          name={profile?.name || ""}
          avatar={profile?.avatar_url}
          timeLabel={timeLabel}
          low={!permanent && remaining <= 60}
          permanent={permanent}
          online={online.count}
          likedCount={likedList.length}
          onGo={(t) => { setMenuOpen(false); setTab(t); window.scrollTo({ top: 0 }); }}
          onAction={(a) => {
            setMenuOpen(false);
            if (a === "profile") setProfileOpen(true);
            else if (a === "users") setUsersOpen(true);
            else if (a === "vip") setShowUnlock(true);
            else if (a === "support") setChatReq((n) => n + 1);
            else if (a === "refresh") refreshHome();
            else router.push("/termos");
          }}
        />

        {toast && (
          <div className="fixed left-1/2 -translate-x-1/2 bottom-[calc(5.5rem+env(safe-area-inset-bottom))] z-[80] px-4 h-10 rounded-full bg-white text-zinc-900 text-[13px] font-medium flex items-center shadow-xl feed-in">
            {toast}
          </div>
        )}

        {viewer && (
          <MediaViewer
            items={viewer.items}
            index={viewer.index}
            onIndex={(i) => setViewer({ items: viewer.items, index: i })}
            onClose={() => {
              setViewer(null);
              loadFeed(true);
            }}
          />
        )}

        {showUnlock && (
          <UnlockModal
            locked={false}
            onClose={() => setShowUnlock(false)}
            onUnlocked={() => {
              setShowUnlock(false);
              void sync();
            }}
          />
        )}

        {usersOpen && <UsersModal onClose={() => setUsersOpen(false)} />}
        {profileOpen && <ProfileModal onClose={() => setProfileOpen(false)} onAvatar={(url) => setProfile((p) => (p ? { ...p, avatar_url: url } : p))} onFrame={(id) => setProfile((p) => (p ? { ...p, frame_id: id } : p))} />}
        {!viewer && <ChatLauncher raised request={chatReq} dim={menuOpen} />}

      </div>
    </>
  );
}

function Empty({ filtered = false }: { filtered?: boolean }) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-20 gap-3">
      <div className="w-14 h-14 rounded-full bg-white/[0.04] ring-1 ring-white/10 flex items-center justify-center">
        <Play className="w-6 h-6 text-pink-300" />
      </div>
      <h2 className="text-base font-semibold">{filtered ? "Nada por aqui" : "Novos conteúdos em breve"}</h2>
      <p className="text-sm text-zinc-500 max-w-xs">{filtered ? "Tente outra busca ou categoria." : "Estamos preparando novidades exclusivas. Volte em instantes."}</p>
    </div>
  );
}

export default function DashboardPage() {
  return (
    <Suspense fallback={<Preloader visible variant="tech" />}>
      <DashboardContent />
    </Suspense>
  );
}
