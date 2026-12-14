// Cargos e nível dos usuários (compartilhado entre API e telas).
export type Role = "visitor" | "member" | "vip" | "support" | "mod" | "admin";

export const ROLES: Record<Role, { label: string; rank: number; ring: string; chip: string; staff?: boolean }> = {
  visitor: { label: "Visitante", rank: 0, ring: "linear-gradient(135deg,#52525b,#3f3f46)", chip: "bg-zinc-500/15 text-zinc-300 ring-zinc-400/20" },
  member: { label: "Membro", rank: 1, ring: "linear-gradient(135deg,#7cc4e8,#4a7fd1)", chip: "bg-sky-400/15 text-sky-300 ring-sky-300/25" },
  vip: { label: "VIP", rank: 2, ring: "linear-gradient(135deg,#f3d08a,#c47b38 55%,#a84b42)", chip: "bg-gradient-to-r from-[#f3d08a]/25 to-[#c47b38]/25 text-[#f0c27f] ring-[#c47b38]/50" },
  support: { label: "Suporte", rank: 3, staff: true, ring: "linear-gradient(135deg,#5eead4,#0ea5a4)", chip: "bg-teal-400/15 text-teal-300 ring-teal-300/30" },
  mod: { label: "Moderador", rank: 4, staff: true, ring: "linear-gradient(135deg,#c4b5fd,#7c3aed)", chip: "bg-violet-400/15 text-violet-300 ring-violet-300/35" },
  admin: { label: "ADM", rank: 5, staff: true, ring: "linear-gradient(135deg,#fda4af,#e11d48 60%,#9f1239)", chip: "bg-gradient-to-r from-rose-500/30 to-rose-700/30 text-rose-200 ring-rose-400/50" },
};

// "staff" (versão anterior) passa a ser Suporte.
export const roleOf = (r?: string | null): Role => (r === "staff" ? "support" : r && r in ROLES ? (r as Role) : "visitor");
export const canModerate = (r?: string | null) => roleOf(r) === "mod" || roleOf(r) === "admin";

/** Expressão SQL do cargo exibido: plano permanente = VIP, sem sobrescrever cargo de equipe. */
export const ROLE_SQL = (p = "p", a = "a") =>
  `CASE WHEN ${p}.role IN ('admin','mod','support','staff') THEN (CASE WHEN ${p}.role = 'staff' THEN 'support' ELSE ${p}.role END) WHEN ${a}.permanent = 1 THEN 'vip' ELSE ${p}.role END`;

/** Peso para ordenar por cargo no SQL (equipe primeiro). */
export const RANK_SQL = (roleExpr: string) =>
  `CASE ${roleExpr} WHEN 'admin' THEN 5 WHEN 'mod' THEN 4 WHEN 'support' THEN 3 WHEN 'vip' THEN 2 WHEN 'member' THEN 1 ELSE 0 END`;

/** XP usa somente ações reais: cada like recebido tem peso quatro vezes maior que cada outra ação registrada. */
export function xpOf(s: { likes: number; posts: number; comments: number; completed: number; engagement?: number }): number {
  return s.likes * 4 + s.posts + s.comments + s.completed + (s.engagement || 0);
}

/** Nível cresce em raiz quadrada: sobe rápido no começo e exige cada vez mais. */
export const MAX_LEVEL = 100;
export function levelOf(xp: number): { level: number; into: number; need: number } {
  if (Math.floor(Math.sqrt(xp / 5)) + 1 >= MAX_LEVEL) return { level: MAX_LEVEL, into: 1, need: 1 };
  const level = Math.floor(Math.sqrt(xp / 5)) + 1;
  const base = 5 * (level - 1) ** 2;
  const next = 5 * level ** 2;
  return { level, into: xp - base, need: next - base };
}

export const ONLINE_MS = 150 * 1000;

// ---------- Status de presença ----------
export type Status = "online" | "away" | "busy" | "offline";
/** Sem sinal por 3 minutos = offline. Aba oculta (ou sinal atrasado) = ausente. */
export const AWAY_MS = 3 * 60 * 1000;
const CHAT_MS = 15 * 1000;

export const STATUS: Record<Status, { label: string; dot: string }> = {
  online: { label: "online", dot: "bg-emerald-400" },
  away: { label: "ausente", dot: "bg-orange-400" },
  busy: { label: "ocupado no chat", dot: "bg-rose-500" },
  offline: { label: "offline", dot: "bg-zinc-500" },
};

/** online = verde (ativo agora) · ausente = laranja · ocupado (chat ao vivo) = vermelho · offline = cinza. */
export function statusOf(lastSeen?: string | null, away?: number | boolean | null, chatAt?: string | null, now = Date.now()): Status {
  const age = lastSeen ? now - Date.parse(lastSeen) : Infinity;
  if (!(age < AWAY_MS)) return "offline";
  // Por enquanto quem está online fica sempre verde; "ausente" e "ocupado" ficam reservados para funções futuras
  return "online";
}

/** Abreviação do cargo para selos pequenos. */
export const ROLE_SHORT: Record<Role, string> = { visitor: "VIS", member: "MEM", vip: "VIP", support: "SUP", mod: "MOD", admin: "ADM" };
