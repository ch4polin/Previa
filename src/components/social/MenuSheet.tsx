"use client";

import { useEffect } from "react";
import { Clock, Compass, Crown, FileText, Flame, Heart, Home, LifeBuoy, MessageSquare, RefreshCw, User, Users, X } from "lucide-react";
import Avatar from "./Avatar";
import type { Tab } from "./BottomNav";

type Entry = { id: string; label: string; icon: typeof Home; hint?: string; tone?: "vip" };

/** Menu geral em folha inferior: perfil, navegação, conta e suporte. */
export default function MenuSheet({
  open,
  onClose,
  name,
  avatar,
  timeLabel,
  low,
  permanent,
  online,
  likedCount,
  onGo,
  onAction,
}: {
  open: boolean;
  onClose: () => void;
  name: string;
  avatar?: string | null;
  timeLabel: string;
  low: boolean;
  permanent: boolean;
  online: number;
  likedCount: number;
  onGo: (t: Tab) => void;
  onAction: (a: "profile" | "vip" | "support" | "refresh" | "terms" | "users") => void;
}) {
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", k);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);

  if (!open) return null;

  const days = timeLabel.match(/^(\d+)d$/)?.[1];
  const planText = permanent ? "Acesso ilimitado" : days ? `${days} ${days === "1" ? "dia restante" : "dias restantes"}` : `Expira em ${timeLabel}`;

  const nav: { tab: Tab; label: string; icon: typeof Home; hint?: string }[] = [
    { tab: "feed", label: "Início", icon: Home },
    { tab: "trending", label: "Em alta", icon: Flame },
    { tab: "explore", label: "Explorar", icon: Compass },
    { tab: "liked", label: "Curtidos", icon: Heart, hint: likedCount ? String(likedCount) : undefined },
    { tab: "forum", label: "Chat", icon: MessageSquare, hint: online ? `${online} online` : undefined },
  ];
  const acts: Entry[] = [
    { id: "profile", label: "Meu perfil", icon: User },
    { id: "users", label: "Usuários", icon: Users, hint: online ? `${online} online` : undefined },
    { id: "vip", label: permanent ? "Minha assinatura" : "Área VIP", icon: Crown, tone: "vip" },
    { id: "support", label: "Suporte e senha", icon: LifeBuoy },
    { id: "refresh", label: "Atualizar conteúdo", icon: RefreshCw },
    { id: "terms", label: "Termos e remoção", icon: FileText },
  ];

  return (
    <div className="fixed inset-0 z-[75] flex items-end justify-center bg-black/60 backdrop-blur-sm" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Menu"
        onClick={(e) => e.stopPropagation()}
        className="feed-in w-full max-w-lg max-h-[88dvh] overflow-y-auto bg-[color:var(--tech-surface)] rounded-t-[28px] ring-1 ring-white/10 shadow-2xl shadow-black/70 px-4 pt-3 pb-[calc(1.25rem+env(safe-area-inset-bottom))] space-y-4"
      >
        <div className="mx-auto w-10 h-1 rounded-full bg-white/15" />
        <div className="flex items-center gap-3">
          <Avatar src={avatar} className="w-12 h-12" />
          <div className="min-w-0 flex-1">
            <p className="font-semibold truncate">@{name || "visitante"}</p>
          </div>
          <button onClick={onClose} aria-label="Fechar menu" className="w-9 h-9 rounded-full flex items-center justify-center hover:bg-white/10">
            <X className="w-4 h-4 text-zinc-400" />
          </button>
        </div>

        <div className={`flex items-center gap-3 rounded-2xl p-3.5 ring-1 ${low ? "bg-rose-500/10 ring-rose-400/30" : "bg-white/[0.04] ring-[color:var(--tech-accent)]/30"}`}>
          <Clock className={`w-5 h-5 shrink-0 ${low ? "text-rose-300" : "text-[color:var(--tech-accent)]"}`} />
          <div className="min-w-0 flex-1">
            <p className="text-[11px] text-zinc-500">Seu plano</p>
            <p className={`text-sm font-semibold tabular-nums ${low ? "text-rose-300" : ""}`}>{planText}</p>
          </div>
          {!permanent && (
            <button onClick={() => onAction("vip")} className="h-8 px-3.5 rounded-full text-xs font-bold text-[#111214] bg-[color:var(--tech-accent)] active:scale-95 transition">Renovar</button>
          )}
        </div>

        <div className="grid grid-cols-5 gap-2">
          {nav.map(({ tab, label, icon: Icon, hint }) => (
            <button key={tab} onClick={() => onGo(tab)} className="relative flex flex-col items-center gap-1.5 py-3 rounded-2xl bg-white/[0.04] ring-1 ring-white/[0.06] hover:bg-white/[0.08] active:scale-95 transition">
              <Icon className="w-5 h-5 text-[color:var(--tech-accent)]" />
              <span className="text-[11px] font-medium">{label}</span>
              {hint && <span className="text-[9px] text-zinc-500 leading-none">{hint}</span>}
            </button>
          ))}
        </div>

        <ul className="rounded-2xl bg-white/[0.03] ring-1 ring-white/[0.06] divide-y divide-white/[0.06] overflow-hidden">
          {acts.map(({ id, label, icon: Icon, hint, tone }) => (
            <li key={id}>
              <button onClick={() => onAction(id as "profile" | "vip" | "support" | "refresh" | "terms" | "users")} className="w-full py-3.5 px-4 flex items-center gap-3 text-left text-sm hover:bg-white/[0.05] active:bg-white/[0.08] transition">
                <Icon className={`w-[18px] h-[18px] ${tone === "vip" ? "text-[color:var(--tech-accent)]" : "text-zinc-400"}`} />
                <span className="flex-1">{label}</span>
                {hint && <span className="text-xs tabular-nums text-zinc-500">{hint}</span>}
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
