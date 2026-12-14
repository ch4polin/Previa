import { NextResponse } from "next/server";
import { findAccess } from "@/lib/access";
import { exec, queryAll, queryFirst } from "@/lib/db";
import { purgePost } from "@/lib/purge";

export const dynamic = "force-dynamic";

import { normTag, postTags, stripHashtags } from "@/lib/tags";
import { ownsMediaUrl } from "@/lib/social-media";
import { refreshAccountProgress } from "@/lib/progress";

/** Engajamento com queda pela idade (mesma ideia do Em alta das mídias). */
function hotScore(likes: number, comments: number, createdAt: string): number {
  const when = Date.parse(createdAt.includes("T") ? createdAt : createdAt.replace(" ", "T") + "Z") || Date.now();
  const ageDays = Math.max(0, (Date.now() - when) / 86400000);
  return Math.round(((likes * 3 + comments * 4) / Math.pow(1 + ageDays / 7, 0.6)) * 100) / 100;
}

export async function GET(req: Request) {
  try {
    const a = await findAccess(req);
    const url = new URL(req.url);
    const tag = url.searchParams.get("tag") || "";
    const sid = a?.session_id || "";
    const viewer = sid ? await queryFirst<{ role: string }>("SELECT role FROM user_profiles WHERE session_id = ?", sid) : null;
    const isAdm = viewer?.role === "admin";
    let posts = await queryAll<Record<string, unknown> & { id: string; hashtags?: string }>(
      `SELECT s.id, s.session_id, s.text, s.media_url, s.media_type, s.hashtags,
        (SELECT COUNT(*) FROM social_likes l WHERE l.post_id = s.id) AS likes,
        (SELECT COUNT(*) FROM social_comments c WHERE c.post_id = s.id AND c.is_hidden = 0) AS comments,
        s.is_owner, s.created_at,
        p.name, p.avatar_url, p.role, p.verified, p.frame_id, p.level
       FROM social_posts s
       LEFT JOIN user_profiles p ON p.session_id = s.session_id
       WHERE s.is_hidden = 0
       ORDER BY s.created_at DESC LIMIT 80`
    );
    const tagN = normTag(tag);
    if (tagN) {
      posts = posts.filter((x: { hashtags?: string }) => {
        try {
          return (JSON.parse(x.hashtags || "[]") as string[]).map(normTag).includes(tagN);
        } catch {
          return false;
        }
      });
    }
    let liked = new Set<string>();
    if (sid && posts.length) {
      const ids = posts.map((p: { id: string }) => p.id);
      const ph = ids.map(() => "?").join(",");
      const rows = await queryAll<{ post_id: string }>(
        `SELECT post_id FROM social_likes WHERE session_id = ? AND post_id IN (${ph})`,
        sid,
        ...ids
      );
      liked = new Set(rows.map((r) => r.post_id));
    }
    return NextResponse.json({
      posts: posts.map((p: Record<string, unknown>) => ({
        ...p,
        session_id: undefined, // o token é credencial de login: nunca sai do servidor
        mine: !!sid && p.session_id === sid,
        can_delete: isAdm,
        text: stripHashtags(String(p.text || "")),
        hashtags: (() => {
          try {
            return [...new Set((JSON.parse(String(p.hashtags || "[]")) as string[]).map((t) => normTag(String(t))).filter(Boolean))];
          } catch {
            return [];
          }
        })(),
        score: hotScore(Number(p.likes) || 0, Number(p.comments) || 0, String(p.created_at)),
        liked: liked.has(String(p.id)),
      })),
    });
  } catch (e) {
    return NextResponse.json({ posts: [], error: e instanceof Error ? e.message : String(e) });
  }
}

export async function POST(req: Request) {
  try {
    const a = await findAccess(req);
    if (!a) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    const b = await req.json().catch(() => ({}));
    const raw = String(b.text || "").trim().slice(0, 2000);
    const media_url = b.media_url ? String(b.media_url).slice(0, 500) : null;
    if (media_url && !(await ownsMediaUrl(a.session_id, media_url))) return NextResponse.json({ error: "mídia inválida" }, { status: 400 });
    const tags = postTags(raw);
    const text = stripHashtags(raw);
    if (!text && !media_url && !tags.length) return NextResponse.json({ error: "texto vazio" }, { status: 400 });
    const last = await queryFirst<{ created_at: string }>(
      "SELECT created_at FROM social_posts WHERE session_id = ? ORDER BY created_at DESC LIMIT 1",
      a.session_id
    );
    if (last && Date.now() - new Date(last.created_at).getTime() < 8000) {
      return NextResponse.json({ error: "aguarde alguns segundos" }, { status: 429 });
    }
    const me = await queryFirst<{ role: string }>("SELECT role FROM user_profiles WHERE session_id = ?", a.session_id);
    const isOwner = me?.role === "admin" || !!b.as_owner;
    const id = crypto.randomUUID();
    const media_type = media_url ? (String(b.media_type || "image") === "video" ? "video" : "image") : "none";
    const now = new Date().toISOString();
    await exec(
      `INSERT INTO social_posts (id, session_id, text, media_url, media_type, hashtags, likes, comments, is_owner, is_hidden, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 0, 0, ?, 0, ?)`,
      id,
      a.session_id,
      text,
      media_url,
      media_type,
      JSON.stringify(tags),
      isOwner ? 1 : 0,
      now
    );
    await refreshAccountProgress(a.session_id);
    return NextResponse.json({ ok: true, id, hashtags: tags });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}

export async function PATCH(req: Request) {
  try {
    const a = await findAccess(req);
    if (!a) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    const b = await req.json().catch(() => ({}));
    const id = String(b.id || "");
    if (!id) return NextResponse.json({ error: "id" }, { status: 400 });
    if (b.action === "like") {
      const post = await queryFirst<{ session_id: string }>("SELECT session_id FROM social_posts WHERE id = ? AND is_hidden = 0", id);
      if (!post) return NextResponse.json({ error: "post" }, { status: 404 });
      if (post.session_id === a.session_id) return NextResponse.json({ error: "Você não pode curtir a própria publicação" }, { status: 400 });
      const exists = await queryFirst("SELECT 1 AS x FROM social_likes WHERE post_id = ? AND session_id = ?", id, a.session_id);
      if (exists) {
        await exec("DELETE FROM social_likes WHERE post_id = ? AND session_id = ?", id, a.session_id);
        await exec("UPDATE social_posts SET likes = CASE WHEN likes > 0 THEN likes - 1 ELSE 0 END WHERE id = ?", id);
        await refreshAccountProgress(post.session_id);
        return NextResponse.json({ ok: true, liked: false });
      }
      await exec("INSERT OR IGNORE INTO social_likes (post_id, session_id, created_at) VALUES (?, ?, ?)", id, a.session_id, new Date().toISOString());
      await exec("UPDATE social_posts SET likes = likes + 1 WHERE id = ?", id);
      await refreshAccountProgress(post.session_id);
      return NextResponse.json({ ok: true, liked: true });
    }
    if (b.action === "hide") {
      const me = await queryFirst<{ role: string }>("SELECT role FROM user_profiles WHERE session_id = ?", a.session_id);
      if (me?.role === "admin") {
        await purgePost(id);
      } else if (me?.role === "mod") {
        await exec("UPDATE social_posts SET is_hidden = 1 WHERE id = ?", id);
      } else {
        await exec("UPDATE social_posts SET is_hidden = 1 WHERE id = ? AND session_id = ?", id, a.session_id);
      }
      return NextResponse.json({ ok: true });
    }
    return NextResponse.json({ error: "ação" }, { status: 400 });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
