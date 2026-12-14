import { exec, getDB, queryFirst } from "@/lib/db";
import { TRIAL_SECONDS } from "@/lib/plans";
import { getPlan } from "@/lib/plans-db";
import { ensureProfile, promote } from "@/lib/profile";

export const DEVICE_COOKIE = "vf_dev";
const FOREVER = "2999-12-31T00:00:00.000Z";

export interface AccessRow {
  ip_hash: string;
  ip: string | null;
  device_id: string | null;
  session_id: string;
  plan: string;
  started_at: string;
  expires_at: string;
  permanent: number;
  last_activity: string | null;
}

export function getIp(req: Request): string {
  const h = req.headers;
  return (
    h.get("cf-connecting-ip") ||
    (h.get("x-forwarded-for") || "").split(",")[0].trim() ||
    h.get("x-real-ip") ||
    "unknown"
  );
}

export async function sha256(input: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(input));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}

export function readCookie(req: Request, name: string): string {
  const raw = req.headers.get("cookie") || "";
  for (const part of raw.split(";")) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return "";
}

export async function ipHashOf(req: Request): Promise<string> {
  return sha256("vipflix-ip:" + getIp(req));
}

/** Registro de acesso do visitante: pelo cookie da sessão e, se faltar, pelo cookie do aparelho. Nunca pelo IP (cada pessoa tem seu token). */
export async function findAccess(req: Request): Promise<AccessRow | null> {
  const own = await findBySession(readCookie(req, "vf_session"));
  if (own) return own;
  const dev = readCookie(req, DEVICE_COOKIE);
  if (!dev) return null;
  return queryFirst<AccessRow>("SELECT * FROM access_ips WHERE device_id = ? ORDER BY expires_at DESC LIMIT 1", dev);
}

/** Registro pelo token de sessão (restaura o acesso quando cookie/IP mudaram). */
export async function findBySession(sid: string): Promise<AccessRow | null> {
  if (!/^[0-9a-f-]{20,64}$/i.test(sid)) return null;
  return queryFirst<AccessRow>("SELECT * FROM access_ips WHERE session_id = ?", sid);
}

export function remainingOf(row: AccessRow | null): number {
  if (!row) return 0;
  if (row.permanent) return Number.MAX_SAFE_INTEGER;
  return Math.max(0, Math.floor((new Date(row.expires_at).getTime() - Date.now()) / 1000));
}

export interface AccessState {
  hasRecord: boolean;
  allowed: boolean;
  remaining: number; // segundos (-1 = permanente)
  permanent: boolean;
  plan: string;
  sessionId: string;
}

export function stateOf(row: AccessRow | null): AccessState {
  if (!row) return { hasRecord: false, allowed: false, remaining: 0, permanent: false, plan: "none", sessionId: "" };
  const rem = remainingOf(row);
  return {
    hasRecord: true,
    allowed: rem > 0,
    remaining: row.permanent ? -1 : rem,
    permanent: !!row.permanent,
    plan: row.plan,
    sessionId: row.session_id,
  };
}

/** Cria o teste de 5 minutos (uma única vez por aparelho, com token próprio) ou devolve o registro existente. */
export async function ensureAccess(req: Request, deviceId: string): Promise<AccessRow> {
  const found = await findAccess(req);
  if (found) {
    if (deviceId && !found.device_id) await exec("UPDATE access_ips SET device_id = ? WHERE ip_hash = ?", deviceId, found.ip_hash);
    // Perfil pode ter sido apagado no painel; recria para o token continuar válido.
    await ensureProfile(found.session_id);
    return found;
  }
  // Cada aparelho novo recebe um token novo: a chave da linha mistura IP + aparelho (várias pessoas podem dividir o mesmo IP)
  const ipHash = await sha256((await ipHashOf(req)) + ":" + (deviceId || crypto.randomUUID()));
  const now = new Date();
  // Se o registro do aparelho foi apagado no painel, libera novo teste de 5 min no mesmo aparelho.
  const existing = await queryFirst<AccessRow>("SELECT * FROM access_ips WHERE ip_hash = ?", ipHash);
  if (existing) {
    await ensureProfile(existing.session_id);
    return existing;
  }
  const row = {
    ip_hash: ipHash,
    ip: getIp(req),
    device_id: deviceId,
    session_id: crypto.randomUUID(),
    plan: "trial",
    started_at: now.toISOString(),
    expires_at: new Date(now.getTime() + TRIAL_SECONDS * 1000).toISOString(),
    permanent: 0,
    last_activity: now.toISOString(),
  };
  await exec(
    `INSERT INTO access_ips (ip_hash, ip, device_id, session_id, plan, started_at, expires_at, permanent, last_activity)
     VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)`,
    row.ip_hash, row.ip, row.device_id, row.session_id, row.plan, row.started_at, row.expires_at, row.last_activity
  );
  await ensureProfile(row.session_id);
  return row;
}

/** Libera acesso (soma ao tempo restante). days = null → permanente. */
export async function grantAccess(ipHash: string, days: number | null, plan: string): Promise<void> {
  const row = await queryFirst<AccessRow>("SELECT * FROM access_ips WHERE ip_hash = ?", ipHash);
  if (!row) return;
  if (row.permanent) return;
  if (days === null) {
    await exec("UPDATE access_ips SET permanent = 1, plan = ?, expires_at = ? WHERE ip_hash = ?", plan, FOREVER, ipHash);
    return;
  }
  const base = Math.max(Date.now(), new Date(row.expires_at).getTime());
  const exp = new Date(base + days * 86400000).toISOString();
  await exec("UPDATE access_ips SET plan = ?, expires_at = ? WHERE ip_hash = ?", plan, exp, ipHash);
}

/** Soma minutos ao tempo restante (não altera acesso permanente). */
export async function grantMinutes(ipHash: string, minutes: number): Promise<void> {
  const row = await queryFirst<AccessRow>("SELECT * FROM access_ips WHERE ip_hash = ?", ipHash);
  if (!row || row.permanent) return;
  const base = Math.max(Date.now(), new Date(row.expires_at).getTime());
  const plan = row.plan === "revoked" ? "admin" : row.plan;
  await exec("UPDATE access_ips SET plan = ?, expires_at = ? WHERE ip_hash = ?", plan, new Date(base + minutes * 60000).toISOString(), ipHash);
}

/** Marca o pagamento como pago e libera o plano (idempotente). */
export async function settlePayment(identifier: string): Promise<boolean> {
  const p = await queryFirst<{ id: string; ip_hash: string; session_id: string | null; plan_id: string; status: string }>(
    "SELECT id, ip_hash, session_id, plan_id, status FROM payments WHERE identifier = ?",
    identifier
  );
  if (!p) return false;
  if (p.status === "paid") return true;
  const plan = await getPlan(p.plan_id);
  if (!plan) return false;
  const db = await getDB();
  const r = (await db
    .prepare("UPDATE payments SET status = 'paid', paid_at = ? WHERE id = ? AND status <> 'paid'")
    .bind(new Date().toISOString(), p.id)
    .run()) as { meta?: { changes?: number } };
  if (r?.meta?.changes === 0) return true; // outra chamada já liberou
  await grantAccess(p.ip_hash, plan.days, plan.id);
  await promote(p.session_id, "paid");
  return true;
}
