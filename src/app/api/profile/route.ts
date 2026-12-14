import { NextResponse } from "next/server";
import { exec, queryFirst } from "@/lib/db";
import { findAccess, stateOf } from "@/lib/access";
import { ensureProfile } from "@/lib/profile";
import { backupUserBg } from "@/lib/avatar";
import { hashPassword, validatePassword } from "@/lib/password";
import { cleanUsername, usernameKey, validateUsername } from "@/lib/username";
import { refreshAccountProgress } from "@/lib/progress";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const a = await findAccess(req);
  if (!a) return NextResponse.json({ error: "none" }, { status: 401 });
  await ensureProfile(a.session_id);
  const progress = await refreshAccountProgress(a.session_id);
  const p = await queryFirst<{ name: string; name_key: string | null; role: string; source: string | null; created_at: string; avatar_url: string | null; frame_id: string | null; pass_hash: string | null }>(
    "SELECT name, name_key, role, source, created_at, avatar_url, frame_id, pass_hash FROM user_profiles WHERE session_id = ?",
    a.session_id
  );
  const stat = await queryFirst<{ likes: number; comments: number; views: number; completed: number }>(
    `SELECT
      (SELECT COUNT(*) FROM media_likes WHERE session_id = ?1) AS likes,
      (SELECT COUNT(*) FROM media_comments WHERE session_id = ?1) AS comments,
      (SELECT COALESCE(SUM(views),0) FROM media_views WHERE session_id = ?1) AS views,
      (SELECT COALESCE(SUM(completed),0) FROM media_views WHERE session_id = ?1) AS completed`,
    a.session_id
  );
  await backupUserBg(a.session_id);
  const st = stateOf(a);
  return NextResponse.json({
    token: a.session_id,
    name: p?.name || "",
    has_username: !!p?.name_key,
    has_password: !!p?.pass_hash,
    avatar_url: p?.avatar_url || null,
    frame_id: p?.frame_id || null,
    role: p?.role || "visitor",
    since: p?.created_at,
    plan: st.plan,
    permanent: st.permanent,
    remaining: st.remaining,
    expires_at: a.expires_at,
    stats: stat,
    xp: progress.xp,
    level: progress.level,
  });
}

// Define o nome de usuário + senha: valida o formato e confere no banco se está livre ANTES de liberar.
// Quem já tem usuário mas ainda não tem senha pode definir a senha uma única vez (sem trocar o nome).
export async function POST(req: Request) {
  const a = await findAccess(req);
  if (!a) return NextResponse.json({ error: "none" }, { status: 401 });
  const b = await req.json().catch(() => ({}));
  const name = cleanUsername(b.name);
  const password = typeof b.password === "string" ? b.password : "";
  const confirm = typeof b.confirm === "string" ? b.confirm : password;
  const bad = validateUsername(name, a.session_id);
  if (bad) return NextResponse.json({ error: bad, code: "invalid" }, { status: 400 });
  if (password) {
    const pbad = validatePassword(password);
    if (pbad) return NextResponse.json({ error: pbad, code: "weak" }, { status: 400 });
    if (password !== confirm) return NextResponse.json({ error: "As senhas não conferem", code: "mismatch" }, { status: 400 });
  }
  const gender = b.gender === "m" || b.gender === "f" ? b.gender : null;
  const key = usernameKey(name);
  await ensureProfile(a.session_id);
  const mine = await queryFirst<{ name: string; name_key: string | null; pass_hash: string | null }>(
    "SELECT name, name_key, pass_hash FROM user_profiles WHERE session_id = ?",
    a.session_id
  );
  if (mine?.name_key) {
    // Perfil fixo: depois de criado o nome não muda (repetir o mesmo nome é aceito)
    if (mine.name_key !== key) return NextResponse.json({ error: "Seu perfil já foi criado e não pode ser alterado", code: "locked" }, { status: 403 });
    if (password && !mine.pass_hash) {
      const h = await hashPassword(password);
      await exec("UPDATE user_profiles SET pass_hash = ?, pass_salt = ? WHERE session_id = ?", h.hash, h.salt, a.session_id);
      await backupUserBg(a.session_id, true);
    }
    return NextResponse.json({ ok: true, name: mine.name, has_username: true });
  }
  if (!password) return NextResponse.json({ error: "Crie uma senha", code: "weak" }, { status: 400 });
  if (!gender) return NextResponse.json({ error: "Escolha homem ou mulher", code: "invalid" }, { status: 400 });
  const taken = await queryFirst<{ session_id: string }>(
    "SELECT session_id FROM user_profiles WHERE name_key = ? AND session_id <> ?",
    key,
    a.session_id
  );
  if (taken) return NextResponse.json({ error: "Este usuário já está em uso", code: "taken" }, { status: 409 });
  try {
    const h = await hashPassword(password);
    await exec("UPDATE user_profiles SET name = ?, name_key = ?, pass_hash = ?, pass_salt = ? WHERE session_id = ?", name, key, h.hash, h.salt, a.session_id);
    await exec("UPDATE user_profiles SET gender = ? WHERE session_id = ?", gender, a.session_id);
  } catch {
    // índice único do banco barrou uma corrida entre duas pessoas
    return NextResponse.json({ error: "Este usuário já está em uso", code: "taken" }, { status: 409 });
  }
  try {
    await exec(
      "INSERT OR IGNORE INTO user_achievements (session_id, achievement_id, highlighted, unlocked_at) VALUES (?, 'ach_welcome', 1, ?)",
      a.session_id,
      new Date().toISOString()
    );
  } catch { /* seed pode faltar na 1ª request */ }
  await backupUserBg(a.session_id, true);
  return NextResponse.json({ ok: true, name, has_username: true });
}

// Trocar o nome no perfil (lápis): o ID (5 primeiros do token) continua o mesmo.
export async function PATCH(req: Request) {
  const a = await findAccess(req);
  if (!a) return NextResponse.json({ error: "none" }, { status: 401 });
  const b = await req.json().catch(() => ({}));
  const name = cleanUsername(b.name);
  const bad = validateUsername(name);
  if (bad) return NextResponse.json({ error: bad, code: "invalid" }, { status: 400 });
  const mine = await queryFirst<{ name_key: string | null }>("SELECT name_key FROM user_profiles WHERE session_id = ?", a.session_id);
  if (!mine?.name_key) return NextResponse.json({ error: "Crie seu perfil primeiro", code: "invalid" }, { status: 403 });
  const key = usernameKey(name);
  const oldKey = mine.name_key;
  const taken = await queryFirst<{ session_id: string }>("SELECT session_id FROM user_profiles WHERE name_key = ? AND session_id <> ?", key, a.session_id);
  if (taken) return NextResponse.json({ error: "Este usuário já está em uso", code: "taken" }, { status: 409 });
  try {
    await exec("UPDATE user_profiles SET name = ?, name_key = ? WHERE session_id = ?", name, key, a.session_id);
  } catch {
    return NextResponse.json({ error: "Este usuário já está em uso", code: "taken" }, { status: 409 });
  }
  // As curtidas do perfil são guardadas pela chave do nome: acompanham a troca.
  if (oldKey !== key) await exec("UPDATE OR IGNORE profile_likes SET target_key = ? WHERE target_key = ?", key, oldKey);
  await backupUserBg(a.session_id, true);
  return NextResponse.json({ ok: true, name });
}
