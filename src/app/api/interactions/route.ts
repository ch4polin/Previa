import { NextResponse } from "next/server";
import { exec, queryAll, queryFirst } from "@/lib/db";
import { findAccess, stateOf } from "@/lib/access";
import { ensureProfile } from "@/lib/profile";
import { backupUserBg } from "@/lib/avatar";
import { refreshAccountProgress } from "@/lib/progress";

export const dynamic = "force-dynamic";

const deny = () => NextResponse.json({ error: "locked" }, { status: 402 });

export async function GET(req: Request) {
  const a = await findAccess(req);
  if (!a || !stateOf(a).allowed) return deny();
  const media = new URL(req.url).searchParams.get("media") || "";
  if (!media) return NextResponse.json({ error: "media required" }, { status: 400 });
  const t = await queryFirst<{ likes: number; liked: number; views: number; completed: number }>(
    `SELECT
      (SELECT COUNT(*) FROM media_likes WHERE media_id = ?1) AS likes,
      (SELECT COUNT(*) FROM media_likes WHERE media_id = ?1 AND session_id = ?2) AS liked,
      (SELECT COALESCE(SUM(views),0) FROM media_views WHERE media_id = ?1) AS views,
      (SELECT COALESCE(SUM(completed),0) FROM media_views WHERE media_id = ?1) AS completed`,
    media,
    a.session_id
  );
  const sv = await queryFirst("SELECT 1 AS x FROM media_saves WHERE media_id = ? AND session_id = ?", media, a.session_id);
  const comments = await queryAll(
    `SELECT c.id, c.name, c.text, c.created_at, p.avatar_url, (c.session_id = ?2) AS mine
     FROM media_comments c LEFT JOIN user_profiles p ON p.session_id = c.session_id
     WHERE c.media_id = ?1 AND c.is_hidden = 0 ORDER BY c.created_at DESC LIMIT 50`,
    media,
    a.session_id
  );
  return NextResponse.json({ likes: t?.likes || 0, liked: !!t?.liked, saved: !!sv, views: t?.views || 0, completed: t?.completed || 0, comments });
}

export async function POST(req: Request) {
  const a = await findAccess(req);
  if (!a || !stateOf(a).allowed) return deny();
  const b = await req.json().catch(() => ({}));
  const media = String(b.media || "").slice(0, 500);
  if (!media) return NextResponse.json({ error: "media required" }, { status: 400 });
  const sid = a.session_id;
  const now = new Date().toISOString();

  // Curtir e comentar exigem um nome de usuário já validado no banco
  if (b.action === "like" || b.action === "comment") {
    await ensureProfile(sid);
    const pf = await queryFirst<{ name_key: string | null }>("SELECT name_key FROM user_profiles WHERE session_id = ?", sid);
    if (!pf?.name_key) return NextResponse.json({ error: "Escolha seu nome de usuário primeiro", code: "username_required" }, { status: 403 });
  }

  if (b.action === "like") {
    const had = await queryFirst("SELECT 1 AS x FROM media_likes WHERE media_id = ? AND session_id = ?", media, sid);
    if (had) await exec("DELETE FROM media_likes WHERE media_id = ? AND session_id = ?", media, sid);
    else await exec("INSERT INTO media_likes (media_id, session_id) VALUES (?, ?)", media, sid);
    await refreshAccountProgress(sid);
    return NextResponse.json({ liked: !had });
  }

  if (b.action === "save") {
    const had = await queryFirst("SELECT 1 AS x FROM media_saves WHERE media_id = ? AND session_id = ?", media, sid);
    if (had) await exec("DELETE FROM media_saves WHERE media_id = ? AND session_id = ?", media, sid);
    else await exec("INSERT INTO media_saves (media_id, session_id) VALUES (?, ?)", media, sid);
    await refreshAccountProgress(sid);
    return NextResponse.json({ saved: !had });
  }

  if (b.action === "comment") {
    const text = String(b.text || "").trim().slice(0, 300);
    if (!text) return NextResponse.json({ error: "Comentário vazio" }, { status: 400 });
    const lastC = await queryFirst<{ created_at: string }>(
      "SELECT created_at FROM media_comments WHERE session_id = ? ORDER BY created_at DESC LIMIT 1",
      sid
    );
    if (lastC && Date.now() - new Date(lastC.created_at).getTime() < 5000) {
      return NextResponse.json({ error: "Aguarde alguns segundos" }, { status: 429 });
    }
    await ensureProfile(sid);
    const p = await queryFirst<{ name: string; avatar_url: string | null }>("SELECT name, avatar_url FROM user_profiles WHERE session_id = ?", sid);
    const id = crypto.randomUUID();
    await exec(
      "INSERT INTO media_comments (id, media_id, session_id, name, text, created_at) VALUES (?, ?, ?, ?, ?, ?)",
      id,
      media,
      sid,
      p?.name || "Visitante",
      text,
      now
    );
    await refreshAccountProgress(sid);
    return NextResponse.json({ comment: { id, name: p?.name || "Visitante", text, created_at: now, mine: 1, avatar_url: p?.avatar_url || null } });
  }

  if (b.action === "delete-comment") {
    await exec("DELETE FROM media_comments WHERE id = ? AND session_id = ?", String(b.id || ""), sid);
    return NextResponse.json({ ok: true });
  }

  if (b.action === "view") {
    await exec(
      `INSERT INTO media_views (media_id, session_id, views, last_at) VALUES (?, ?, 1, ?)
       ON CONFLICT(media_id, session_id) DO UPDATE SET views = views + 1, last_at = excluded.last_at`,
      media,
      sid,
      now
    );
    await refreshAccountProgress(sid);
    return NextResponse.json({ ok: true });
  }

  if (b.action === "progress") {
    const pct = Math.min(100, Math.max(0, Number(b.percent) || 0));
    const secs = Math.min(36000, Math.max(0, Number(b.seconds) || 0));
    const done = b.completed ? 1 : 0;
    await exec(
      `INSERT INTO media_views (media_id, session_id, views, completed, max_percent, watch_seconds, last_at)
       VALUES (?1, ?2, 0, ?3, ?4, ?5, ?6)
       ON CONFLICT(media_id, session_id) DO UPDATE SET completed = completed + ?3,
         max_percent = MAX(max_percent, ?4), watch_seconds = watch_seconds + ?5, last_at = ?6`,
      media,
      sid,
      done,
      pct,
      secs,
      now
    );
    await refreshAccountProgress(sid);
    await backupUserBg(sid);
    return NextResponse.json({ ok: true });
  }
  return NextResponse.json({ error: "ação inválida" }, { status: 400 });
}
