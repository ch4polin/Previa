"use client";

import Image from "next/image";
import { PresenceAvatar } from "./UserBadge";
import type { Status } from "@/lib/roles";
import { useHideOnScroll } from "@/lib/use-hide-on-scroll";

interface TopBarProps {
  avatar?: string | null;
  role?: string | null;
  frame?: string | null;
  onProfile: () => void;
  onAccess: () => void;
  onLogo?: () => void;
  status?: Status;
  countdown?: string;
}

/** Logo no centro · perfil com moldura à esquerda · "Área VIP" à direita. */
export default function TopBar({ avatar, role, frame, onProfile, onAccess, onLogo, status = "online", countdown }: TopBarProps) {
  const hidden = useHideOnScroll();
  return (
    <header className={`sticky top-0 z-40 transition-transform duration-300 ease-out ${hidden ? "-translate-y-full" : "translate-y-0"} bg-[color:var(--tech-bg)]/70 backdrop-blur-2xl border-b border-white/[0.05] pt-safe`}>
      <div className="max-w-5xl mx-auto h-20 px-5 grid grid-cols-[1fr_auto_1fr] items-center overflow-visible">
        <div className="justify-self-start flex items-center gap-3 min-w-0">
          <button onClick={onProfile} aria-label="Meu perfil" className="relative flex ml-1 shrink-0 transition active:scale-95 overflow-visible">
            <PresenceAvatar src={avatar} status={status} role={role || "visitor"} frame={frame} frameHeight={80} dot="md" className="w-16 h-16" />
          </button>
          {countdown && (
            <div role="timer" aria-label={`Tempo restante ${countdown}`} className="ml-2 flex flex-col leading-none whitespace-nowrap">
              <span className="text-[10px] text-zinc-500">Restam</span>
              <span className="mt-1 text-sm font-semibold tabular-nums text-[color:var(--tech-accent)]">{countdown}</span>
            </div>
          )}
        </div>

        <button onClick={onLogo} aria-label="VIPFlix — atualizar início" className="justify-self-center active:scale-95 transition">
          <Image src="/logo-vp.png" alt="VIPFlix" width={72} height={32} priority className="object-contain" />
        </button>

        <button
          onClick={onAccess}
          aria-label="Área VIP"
          className="badge-access justify-self-end flex items-center h-7 px-3 rounded-full text-[10px] font-extrabold uppercase tracking-wider text-[#111214] bg-gradient-to-r from-[#c47b38] via-[#e0a96a] to-[#d9aa72] ring-1 ring-white/25 transition active:scale-95"
        >
          Área VIP
        </button>
      </div>
    </header>
  );
}
