import { exec, getDB, queryFirst } from "@/lib/db";
import { sha256 } from "@/lib/access";
import { cleanUsername, niceName, usernameKey } from "@/lib/username";
import { hashPassword } from "@/lib/password";

/** Todas as contas usam user_profiles e access_ips; a origem só identifica o método de criação. */
export type AccountExtras = { password?: string; plan?: string };

export async function createAccount(o: { name: string; role?: string; source?: string; days?: number | null; permanent?: boolean; verified?: boolean }, x: AccountExtras = {}): Promise<string> {
  const name = cleanUsername(o.name);
  if (!name) throw new Error("Informe um nome");
  const key = usernameKey(name);
  if (await queryFirst("SELECT 1 FROM user_profiles WHERE name_key = ?", key)) throw new Error(`O nome @${name} já está em uso`);
  const permanent = !!o.permanent || o.days === null;
  const days = permanent ? null : Math.max(1, Math.floor(Number(o.days) || 365));
  const sid = crypto.randomUUID();
  const now = new Date().toISOString();
  const created = now;
  const ipHash = await sha256("vipflix-sys:" + sid);
  const pw = x.password ? await hashPassword(x.password) : null;
  const db = await getDB();
  // D1 batch is transactional: a failure cannot leave an access record without its profile.
  await db.batch([
    db.prepare(
      `INSERT INTO access_ips (ip_hash, ip, device_id, session_id, plan, started_at, expires_at, permanent, last_activity)
       VALUES (?, 'system', ?, ?, ?, ?, ?, ?, ?)`,
    ).bind(
      ipHash, "sys-" + sid.slice(0, 8), sid, x.plan || "admin", now,
      days ? new Date(Date.now() + days * 86400000).toISOString() : now,
      permanent ? 1 : 0, now,
    ),
    db.prepare(
      "INSERT INTO user_profiles (session_id, name, name_key, role, source, created_at, verified, pass_hash, pass_salt, level, xp, frame_id, last_seen) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    ).bind(
      sid, name, key, o.role || "member", o.source || "system", created,
      o.verified ? 1 : 0, pw?.hash ?? null, pw?.salt ?? null, 1, 0, null, null,
    ),
  ]);
  return sid;
}

const rnd = () => crypto.getRandomValues(new Uint32Array(1))[0] / 4294967296;

/** Senha temporária da conta; o progresso começa vazio e só cresce com ações registradas. */
export function randomPassword(len = 12): string {
  const L = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ";
  const D = "23456789";
  const all = L + D;
  const out = [L[Math.floor(rnd() * L.length)], D[Math.floor(rnd() * D.length)]];
  while (out.length < len) out.push(all[Math.floor(rnd() * all.length)]);
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out.join("");
}

export type GeneratedAccount = { session_id: string; token: string; login: string; password: string; created_at: string; role: string; plan: string; permanent: boolean; level: number; xp: number; verified: boolean; expires_at: string | null };

/** Cria uma conta comum vinculável a um agente. A única variação automática é o nick. */
export async function createRealisticAccount(forceGender?: "m" | "f"): Promise<GeneratedAccount> {
  const password = randomPassword();
  for (let i = 0; i < 25; i++) {
    const name = niceName(forceGender);
    let sid: string;
    try {
      sid = await createAccount(
        { name, role: "member", source: "system", days: 365, permanent: false, verified: false },
        { password, plan: "member" },
      );
    } catch (e) {
      // Só uma colisão real de nickname autoriza nova tentativa.
      if (await queryFirst("SELECT 1 FROM user_profiles WHERE name_key = ?", usernameKey(name))) continue;
      throw e;
    }

    let row: { created_at: string; expires_at: string; plan: string; permanent: number } | null;
    try {
      row = await queryFirst<{ created_at: string; expires_at: string; plan: string; permanent: number }>(
        "SELECT p.created_at, a.expires_at, a.plan, a.permanent FROM user_profiles p JOIN access_ips a ON a.session_id = p.session_id WHERE p.session_id = ?", sid,
      );
      if (!row) throw new Error(`Conta @${name} criada, mas não foi possível confirmar o registro completo`);
    } catch (e) {
      await discardUnlinkedSystemAccounts([sid]);
      throw e;
    }
    return {
      session_id: sid, token: sid, login: name, password,
      created_at: row.created_at, role: "member", plan: row.plan,
      permanent: !!row.permanent, level: 1, xp: 0, verified: false, expires_at: row.expires_at,
    };
  }
  throw new Error("Não foi possível gerar um nome livre após 25 tentativas");
}

/** Reverte apenas contas recém-criadas após falha no fluxo de vínculo. */
export async function discardUnlinkedSystemAccounts(sessionIds: string[], agentId?: string): Promise<void> {
  const db = await getDB();
  for (const sid of [...new Set(sessionIds)]) {
    const link = await queryFirst<{ agent_id: string }>("SELECT agent_id FROM agent_accounts WHERE session_id = ?", sid);
    if (link && (!agentId || link.agent_id !== agentId)) continue;
    const row = await queryFirst("SELECT 1 FROM user_profiles WHERE session_id = ? AND source = 'system'", sid);
    if (!row) continue;
    await db.batch([
      db.prepare("DELETE FROM dm_ai_pending WHERE from_session = ?").bind(sid),
      db.prepare("DELETE FROM agent_accounts WHERE session_id = ?").bind(sid),
      db.prepare("DELETE FROM access_ips WHERE session_id = ?").bind(sid),
      db.prepare("DELETE FROM user_profiles WHERE session_id = ? AND source = 'system'").bind(sid),
    ]);
  }
  if (agentId) await exec("DELETE FROM app_kv WHERE k = ?", `rotation_state:${agentId}`);
}
