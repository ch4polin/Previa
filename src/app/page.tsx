"use client";

import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import ProfileCard from "@/components/landing/ProfileCard";
import ActionButton from "@/components/landing/ActionButton";
import Preloader from "@/components/landing/Preloader";
import { clearStoredToken, getStoredToken, setStoredToken } from "@/lib/session-client";

type LandingButton = {
  id: string;
  title: string;
  icon?: string;
  url?: string | null;
  is_special?: boolean;
};

export default function LandingPage() {
  const router = useRouter();
  const pathname = usePathname();
  const slug = pathname && pathname !== "/" ? pathname.slice(1).split("/")[0] : "";
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const redirecting = useRef(false);
  const creating = useRef(false);
  const [footer, setFooter] = useState("OnlyFans - Privacy - FatalFans - Fansly - XVideos RED");
  const [badge, setBadge] = useState("CONTEÚDO EXCLUSIVO");
  const [preview, setPreview] = useState("Prévia grátis de 5 minutos · sem cadastro");
  const [terms, setTerms] = useState("Termos · Remoção de conteúdo");

  const [settings, setSettings] = useState<{
    profile_name: string;
    profile_photo_url: string | null;
  }>({
    profile_name: "VIPFlix",
    profile_photo_url: null,
  });
  const [buttons, setButtons] = useState<LandingButton[]>([
    { id: "previas", title: "PRÉVIAS", icon: "play", is_special: true },
  ]);

  useEffect(() => {
    // Token salvo no aparelho (gerado uma única vez) ou sessão do servidor => dashboard direto
    let cancelled = false;
    const stored = getStoredToken();
    const sessionCheck = fetch(`/api/session/validate${stored ? `?sid=${encodeURIComponent(stored)}` : ""}`, { cache: "no-store", signal: AbortSignal.timeout(6000) })
      .then((r) => r.json().catch(() => ({})))
      .then((d) => {
        if (d && typeof d.sessionId === "string" && d.sessionId) return d.sessionId as string;
        if (d && d.none && stored) clearStoredToken(); // token que não existe mais no banco
        return null;
      })
      .catch(() => stored || null);
    sessionCheck.then((sid) => {
      if (cancelled || !sid) return;
      setStoredToken(sid);
      redirecting.current = true;
      router.replace("/dashboard");
    });

    // O preload só termina quando dados, logo e foto de perfil estiverem carregados
    const loadImg = (src: string | null) =>
      new Promise<void>((resolve) => {
        if (!src) return resolve();
        const img = new window.Image();
        img.onload = () => resolve();
        img.onerror = () => resolve();
        img.src = src;
      });
    // Teto para rede ruim: dados/imagens não seguram a tela além de 6s
    const maxWait = new Promise<void>((r) => setTimeout(r, 6000));
    let timer: ReturnType<typeof setTimeout> | undefined;
    router.prefetch("/dashboard");
    let photo: string | null = null;
    const data = fetch(slug ? `/api/landing?slug=${encodeURIComponent(slug)}` : "/api/landing", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        photo = d.settings?.profile_photo_url || null;
        if (typeof d.footer_text === "string") setFooter(d.footer_text);
        if (typeof d.badge_text === "string" && !/18|adult/i.test(d.badge_text)) setBadge(d.badge_text);
        if (typeof d.preview_text === "string") setPreview(d.preview_text);
        if (typeof d.terms_text === "string") setTerms(d.terms_text);
        if (d.settings) {
          setSettings((prev) => ({
            profile_name: typeof d.settings.profile_name === "string" ? d.settings.profile_name : prev.profile_name,
            profile_photo_url: d.settings.profile_photo_url || null,
          }));
        }
        if (Array.isArray(d.buttons) && d.buttons.length) {
          const list: LandingButton[] = d.buttons
            .filter((b: LandingButton) => b.is_special || b.url)
            .map((b: LandingButton) => ({ ...b, icon: b.icon || "link" }));
          if (!list.some((b) => b.is_special)) {
            list.unshift({ id: "previas", title: "PRÉVIAS", icon: "play", is_special: true });
          }
          setButtons(list);
        }
      })
      .catch(() => {})
      .then(() => Promise.race([loadImg(photo), new Promise<void>((r) => setTimeout(r, 3000))]));
    const fonts = document.fonts?.ready ?? Promise.resolve();
    const assets = Promise.race([Promise.all([data, loadImg("/logo.png"), fonts]), maxWait]);
    // Sessão primeiro (quem já tem token vai direto ao dashboard sem ver a landing); depois 1s com tudo pronto
    Promise.all([sessionCheck, assets]).then(() => {
      if (cancelled || redirecting.current) return;
      timer = setTimeout(() => setReady(true), 1000);
    });
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handlePrevias() {
    if (creating.current) return; // evita duplo clique gerando dois tokens
    creating.current = true;
    setLoading(true);
    setError(null);
    try {
      const stored = getStoredToken();
      if (stored) {
        // O token só é gerado uma vez: nos próximos acessos apenas reaproveita
        router.push("/dashboard");
        return;
      }
      const res = await fetch("/api/tokens/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Não foi possível gerar o acesso");
      setStoredToken(data.sessionId);
      router.push("/dashboard");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erro ao criar sessão temporária");
      setLoading(false);
      creating.current = false;
    }
  }

  return (
    <div className="fixed inset-0 overflow-hidden overscroll-none touch-none select-none">
      <Preloader visible={!ready} />
      <div className="absolute inset-0 bg-gradient-to-b from-[#0a0a0a] via-[#1a0a14] to-[#0a0a0a]" />
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-pink-900/20 via-transparent to-transparent" />

      <main className={`relative z-10 flex flex-col items-center justify-between h-full w-full max-w-sm mx-auto px-8 py-6`}>
        <div className="flex flex-col items-center w-full flex-1 justify-center gap-9">
          <div className="shrink-0 flex flex-col items-center gap-6">
            <span className="text-[10px] font-semibold tracking-[0.2em] text-pink-200/80 px-2.5 py-1 rounded-full ring-1 ring-pink-500/30 bg-pink-500/10">
              {badge}
            </span>
            <Image
              src="/logo.png"
              alt="VIPFlix"
              width={128}
              height={41}
              className="object-contain "
              priority
            />
          </div>

          <ProfileCard
            name={settings.profile_name}
            photoUrl={settings.profile_photo_url}
          />

          <div className="relative w-full px-4 space-y-3">
            {buttons.map((btn) =>
              btn.is_special ? (
                <ActionButton
                  key={btn.id}
                  title={btn.title}
                  icon={btn.icon}
                  isSpecial
                  onClick={handlePrevias}
                  loading={loading}
                />
              ) : (
                <ActionButton
                  key={btn.id}
                  title={btn.title}
                  icon={btn.icon}
                  href={btn.url || undefined}
                />
              )
            )}
          </div>

          <p className="text-[11px] text-zinc-500 text-center -mt-3 leading-relaxed">{preview}</p>

          {error && (
            <div className="w-full glass rounded-xl px-4 py-3 text-sm text-red-300 text-center border border-red-500/30">
              {error}
            </div>
          )}
        </div>

        <p className="text-[11px] text-zinc-600 text-center shrink-0 pt-6 pb-[env(safe-area-inset-bottom)]">
          {footer}
          <br />
          <a href="/termos" className="underline">{terms}</a>
        </p>
      </main>
    </div>
  );
}
