import { exec, queryAll, queryFirst } from "@/lib/db";
import { getSbConfig, uploadObject } from "@/lib/supabase";
import { NATIVE_BUCKETS } from "@/lib/native-buckets";

/** Bucket nativo das fotos de perfil, vídeos e progresso. */
export const getAvatarBucket = async (): Promise<string> => NATIVE_BUCKETS.users;

/** Pasta do usuário no bucket "users": o token (session_id) na raiz, com foto, progresso e dados. */
export const userFolder = (sessionId: string) => sessionId;

/**
 * Grava <sessão>/progresso.json e dados.json no bucket users (perfil, moldura, XP, curtidas, etc.).
 * Sem bucket configurado não faz nada. Limitado a 1 gravação por minuto por usuário; nunca lança erro.
 */
export async function backupUser(sessionId: string, force = false): Promise<void> {
  try {
    const bucket = await getAvatarBucket();
    if (!bucket) return;
    const cfg = await getSbConfig();
    if (!cfg) return;
    const key = `ub:${sessionId}`;
    if (!force) {
      const last = await queryFirst<{ v: string }>("SELECT v FROM app_kv WHERE k = ?", key);
      if (last && Date.now() - Number(last.v) < 60_000) return;
    }
    await exec("INSERT INTO app_kv (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v", key, String(Date.now()));
    const profile = await queryFirst(
      "SELECT name, name_key, role, source, avatar_url, bio, banner_url, frame_id, level, xp, verified, created_at, promoted_at, last_seen, chat_at FROM user_profiles WHERE session_id = ?",
      sessionId
    );
    const access = await queryFirst("SELECT plan, expires_at, permanent FROM access_ips WHERE session_id = ?", sessionId).catch(() => null);
    const likes = await queryAll("SELECT media_id, created_at FROM media_likes WHERE session_id = ?", sessionId);
    const comments = await queryAll("SELECT media_id, text, created_at FROM media_comments WHERE session_id = ?", sessionId);
    const views = await queryAll("SELECT media_id, views, completed, max_percent, watch_seconds, last_at FROM media_views WHERE session_id = ?", sessionId);
    const videos = await queryAll("SELECT id, path, title, size, created_at FROM user_videos WHERE session_id = ?", sessionId);
    const folder = userFolder(sessionId);
    await uploadObject(cfg, bucket, `${folder}/dados.json`, JSON.stringify(await accountData(sessionId), null, 1), "application/json", true);
    const json = JSON.stringify({ session_id: sessionId, saved_at: new Date().toISOString(), profile, access, likes, comments, views, videos }, null, 1);
    await uploadObject(cfg, bucket, `${folder}/progresso.json`, json, "application/json", true);
  } catch {
    /* backup é best-effort */
  }
}

/** Aplica progresso.json / dados.json de volta no D1 (perfil e acesso). */
export async function applyUserBackup(sessionId: string, kind: "progresso" | "dados", data: Record<string, unknown>): Promise<void> {
  if (!sessionId) throw new Error("session_id obrigatório");
  const exists = await queryFirst("SELECT 1 FROM user_profiles WHERE session_id = ?", sessionId);
  if (!exists) throw new Error("usuário não encontrado no D1");
  if (kind === "dados") {
    const name = typeof data.perfil === "string" ? data.perfil.trim().slice(0, 30) : null;
    const role = typeof data.cargo === "string" && ["visitor","member","vip","support","mod","admin"].includes(data.cargo) ? data.cargo : null;
    if (name) await exec("UPDATE user_profiles SET name = ? WHERE session_id = ?", name, sessionId);
    if (role) await exec("UPDATE user_profiles SET role = ? WHERE session_id = ?", role, sessionId);
    if (typeof data.plano === "string" && data.plano) {
      await exec("UPDATE access_ips SET plan = ? WHERE session_id = ?", data.plano, sessionId).catch(() => {});
    }
    if (typeof data.expira_em === "string" && data.expira_em) {
      await exec("UPDATE access_ips SET expires_at = ? WHERE session_id = ?", data.expira_em, sessionId).catch(() => {});
    }
    if (typeof data.permanente === "boolean") {
      await exec("UPDATE access_ips SET permanent = ? WHERE session_id = ?", data.permanente ? 1 : 0, sessionId).catch(() => {});
    }
    return;
  }
  // progresso
  const profile = (data.profile && typeof data.profile === "object") ? data.profile as Record<string, unknown> : data;
  const fields: [string, unknown][] = [];
  if (typeof profile.name === "string") fields.push(["name", profile.name.trim().slice(0, 30)]);
  if (typeof profile.role === "string" && ["visitor","member","vip","support","mod","admin"].includes(profile.role)) fields.push(["role", profile.role]);
  if (typeof profile.bio === "string") fields.push(["bio", profile.bio.slice(0, 300)]);
  if (typeof profile.avatar_url === "string" || profile.avatar_url === null) fields.push(["avatar_url", profile.avatar_url]);
  if (typeof profile.banner_url === "string" || profile.banner_url === null) fields.push(["banner_url", profile.banner_url]);
  if (typeof profile.frame_id === "string" || profile.frame_id === null) fields.push(["frame_id", profile.frame_id]);
  if (typeof profile.level === "number") fields.push(["level", Math.max(1, Math.floor(profile.level))]);
  if (typeof profile.xp === "number") fields.push(["xp", Math.max(0, Math.floor(profile.xp))]);
  if (typeof profile.verified === "number" || typeof profile.verified === "boolean") fields.push(["verified", profile.verified ? 1 : 0]);
  for (const [col, val] of fields) {
    await exec(`UPDATE user_profiles SET ${col} = ? WHERE session_id = ?`, val, sessionId);
  }
  const access = (data.access && typeof data.access === "object") ? data.access as Record<string, unknown> : null;
  if (access) {
    if (typeof access.plan === "string") await exec("UPDATE access_ips SET plan = ? WHERE session_id = ?", access.plan, sessionId).catch(() => {});
    if (typeof access.expires_at === "string") await exec("UPDATE access_ips SET expires_at = ? WHERE session_id = ?", access.expires_at, sessionId).catch(() => {});
    if (typeof access.permanent === "number" || typeof access.permanent === "boolean") {
      await exec("UPDATE access_ips SET permanent = ? WHERE session_id = ?", access.permanent ? 1 : 0, sessionId).catch(() => {});
    }
  }
}

/** Arquivo "dados" da conta: login, token e situação da senha (a senha é guardada só como hash, então não é recuperável: use Redefinir senha). */
export async function accountData(sessionId: string) {
  const p = await queryFirst<{ name: string; name_key: string | null; role: string; source: string | null; created_at: string; pass_hash: string | null }>(
    "SELECT name, name_key, role, source, created_at, pass_hash FROM user_profiles WHERE session_id = ?",
    sessionId
  );
  const a = await queryFirst<{ plan: string | null; expires_at: string | null; permanent: number | null }>("SELECT plan, expires_at, permanent FROM access_ips WHERE session_id = ?", sessionId).catch(() => null);
  return {
    login: p?.name_key ? p.name : null,
    token: sessionId,
    senha: p?.pass_hash ? "definida (protegida, não recuperável — use Redefinir senha no painel)" : "não definida",
    perfil: p?.name || null,
    cargo: p?.role || null,
    origem: p?.source || null,
    criado_em: p?.created_at || null,
    plano: a?.plan || null,
    expira_em: a?.expires_at || null,
    permanente: !!a?.permanent,
    salvo_em: new Date().toISOString(),
  };
}

/** Buckets nativos de anúncios, landing e prints do chat. */
export const getAdsBucket = async (): Promise<string> => NATIVE_BUCKETS.ads;
export const getLandingBucket = async (): Promise<string> => NATIVE_BUCKETS.landing;
export const getChatBucket = async (): Promise<string> => NATIVE_BUCKETS.chat;

/** Backup fora do caminho da resposta (não atrasa a requisição do usuário). */
export async function backupUserBg(sessionId: string, force = false): Promise<void> {
  const job = backupUser(sessionId, force);
  try {
    const { getCloudflareContext } = await import("@opennextjs/cloudflare");
    (await getCloudflareContext({ async: true })).ctx.waitUntil(job);
  } catch {
    await job;
  }
}
