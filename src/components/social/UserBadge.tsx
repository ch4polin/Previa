"use client";

import { BadgeCheck, Crown, Gavel, Headset, ShieldCheck, Star, User } from "lucide-react";
import Avatar from "./Avatar";
import { FrameOverlay } from "./FrameAvatar";
import { ROLES, STATUS, roleOf, type Status } from "@/lib/roles";

const ICON = { visitor: User, member: Star, vip: Crown, support: Headset, mod: Gavel, admin: ShieldCheck };

/** Selo de cargo com ícone: Visitante · Membro · VIP · Suporte · Moderador · ADM. */
export function RoleBadge({ role, className = "" }: { role?: string | null; className?: string }) {
  const k = roleOf(role);
  const r = ROLES[k];
  const Icon = ICON[k];
  return (
    <span className={`inline-flex items-center gap-1 h-[18px] pl-1 pr-1.5 rounded-md text-[9px] font-bold uppercase tracking-wider ring-1 ${r.chip} ${className}`}>
      <Icon className="w-3 h-3" strokeWidth={2.4} />
      {r.label}
    </span>
  );
}

/** Selo minúsculo de nível máximo (nível 100). */
export function MaxBadge({ className = "" }: { className?: string }) {
  return (
    <span title="Nível máximo" aria-label="Nível máximo" className={`inline-flex items-center gap-0.5 h-[14px] px-1 rounded text-[8px] font-extrabold leading-none tracking-wider ring-1 ring-amber-300/40 bg-gradient-to-r from-amber-300/25 to-orange-500/25 text-amber-200 ${className}`}>
      <svg viewBox="0 0 12 12" className="w-2 h-2" aria-hidden="true"><path d="M6 1l1.4 3 3.2.4-2.4 2.2.7 3.2L6 8.2 3.1 9.8l.7-3.2L1.4 4.4l3.2-.4z" fill="currentColor" /></svg>
      MAX
    </span>
  );
}

/**
 * Avatar com aro na cor do cargo, e bolinha de presença: verde = online · laranja = ausente · vermelho = ocupado no chat · cinza = offline.
 */
export function PresenceAvatar({ src, online, status, role, frame, frameHeight, className = "w-10 h-10", dot = "md" }: { frameHeight?: number; frame?: string | null; src?: string | null; online?: boolean; status?: Status; role?: string | null; className?: string; dot?: "sm" | "md" | "lg" }) {
  const st: Status = status ?? (online ? "online" : "offline");
  const d = dot === "lg" ? "w-4 h-4" : dot === "sm" ? "w-2.5 h-2.5" : "w-3 h-3";
  const k = roleOf(role);
  return (
    <span className={`relative inline-block shrink-0 rounded-full p-[2px] ${className}`} style={{ background: ROLES[k].ring }}>
      <span className={`block w-full h-full rounded-full overflow-hidden ring-2 ring-[color:var(--tech-bg)] ${st === "offline" ? "opacity-70" : ""}`}>
        <Avatar src={src} className="w-full h-full" />
      </span>
      <FrameOverlay id={frame} height={frameHeight} />
      <span className={`absolute -bottom-0.5 -right-0.5 ${d}`} aria-label={STATUS[st].label} role="img">
        {st === "online" && <span className="live-ping absolute inset-0 rounded-full bg-emerald-400" />}
        <span className={`absolute inset-0 rounded-full ${STATUS[st].dot} ring-2 ring-[color:var(--tech-bg)]`} />
      </span>
    </span>
  );
}

/** Selo azul de perfil verificado (concedido pelo Owner no painel). */
export function VerifiedMark({ className = "w-4 h-4" }: { className?: string }) {
  return <BadgeCheck className={`inline-block shrink-0 text-sky-400 ${className}`} aria-label="Perfil verificado" role="img" />;
}
