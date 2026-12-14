import { NextResponse } from "next/server";
import { exec, queryFirst } from "@/lib/db";
import { findAccess, stateOf } from "@/lib/access";
import { ROLE_SQL, levelOf, statusOf } from "@/lib/roles";
import { cleanUsername, userId, usernameKey } from "@/lib/username";
import { refreshAccountProgress } from "@/lib/progress";

export const dynamic = "force-dynamic";

type Target = {
  session_id: string; name: string; name_key: string; avatar_url: string | null; role: string;
  last_seen: string | null; verified: number | null; away: number | null; chat_at: string | null; created_at: string;
  bio: string | null; banner_url: string | null; frame_id: string | null; level: number | null;
};

async function target(name: string) {
  return queryFirst<Target>(
    `SELECT p.session_id, p.name, p.name_key, p.avatar_url, p.last_seen, p.away, p.chat_at, p.verified, p.created_at,
      p.bio, p.banner_url, p.frame_id, p.level,
      ${ROLE_SQL()} AS role
     FROM user_profiles p LEFT JOIN access_ips a ON a.session_id = p.session_id
     WHERE p.name_key = ?`,
    usernameKey(cleanUsername(name))
  );
}

type FriendState = "none" | "outgoing" | "incoming" | "friends";
async function friendInfo(meSid: string, tSid: string): Promise<{ friend: FriendState; friends: number }> {
  const fr = await queryFirst<{ requester: string; status: string }>(
    "SELECT requester, status FROM friendships WHERE (requester = ?1 AND addressee = ?2) OR (requester = ?2 AND addressee = ?1)",
    meSid, tSid
  );
  const friend: FriendState = !fr ? "none" : fr.status === "accepted" ? "friends" : fr.requester === meSid ? "outgoing" : "incoming";
  const c = await queryFirst<{ n: number }>("SELECT COUNT(*) AS n FROM friendships WHERE status = 'accepted' AND (requester = ?1 OR addressee = ?1)", tSid);
  return { friend, friends: Number(c?.n || 0) };
}

// Perfil público (sem token nem dados privados).
export async function GET(req: Request, { params }: { params: Promise<{ name: string }> }) {
  try {
    const me = await findAccess(req);
    if (!me) return NextResponse.json({ error: "none" }, { status: 401 });
    const t = await target((await params).name);
    if (!t) return NextResponse.json({ error: "Usuário não encontrado" }, { status: 404 });
    const s = await queryFirst<{ likes: number; posts: number; comments: number; completed: number; liked: number; likes_me: number }>(
      `SELECT
        (SELECT COUNT(*) FROM profile_likes WHERE target_key = ?1) AS likes,
        (SELECT COUNT(*) FROM forum_posts WHERE session_id = ?2 AND is_hidden = 0) + (SELECT COUNT(*) FROM social_posts WHERE session_id = ?2 AND is_hidden = 0) AS posts,
        (SELECT COUNT(*) FROM media_comments WHERE session_id = ?2) AS comments,
        (SELECT COALESCE(SUM(completed),0) FROM media_views WHERE session_id = ?2) AS completed,
        (SELECT COUNT(*) FROM profile_likes WHERE target_key = ?1 AND from_session = ?3) AS liked,
        (SELECT COUNT(*) FROM profile_likes WHERE target_key = ?4 AND from_session = ?2) AS likes_me`,
      t.name_key,
      t.session_id,
      me.session_id,
      (await queryFirst<{ name_key: string | null }>("SELECT name_key FROM user_profiles WHERE session_id = ?", me.session_id))?.name_key || ""
    );
    const progress = await refreshAccountProgress(t.session_id);
    const stats = { likes: progress.likes, posts: progress.posts, comments: progress.comments, completed: progress.completed };
    const frame = t.frame_id
      ? await queryFirst<{ css_class: string }>("SELECT css_class FROM profile_frames WHERE id = ?", t.frame_id)
      : null;
    const highlight = await queryFirst<{ icon: string; title: string }>(
      `SELECT a.icon, a.title FROM user_achievements ua JOIN achievements a ON a.id = ua.achievement_id
       WHERE ua.session_id = ? AND ua.highlighted = 1 LIMIT 1`,
      t.session_id
    );
    return NextResponse.json({
      id: userId(t.session_id),
      name: t.name,
      avatar_url: t.avatar_url,
      role: t.role,
      since: t.created_at,
      last_seen: t.last_seen,
      verified: !!t.verified,
      status: statusOf(t.last_seen, t.away, t.chat_at),
      online: statusOf(t.last_seen, t.away, t.chat_at) !== "offline",
      self: t.session_id === me.session_id,
      liked: !!s?.liked,
      match: !!s?.liked && !!s?.likes_me,
      stats,
      xp: progress.xp,
      ...levelOf(progress.xp),
      bio: t.bio || "",
      banner_url: t.banner_url || null,
      frame_id: t.frame_id || null,
      ...(await friendInfo(me.session_id, t.session_id)),
      frame_css: frame?.css_class || "ring-1 ring-white/15",
      highlight: highlight || null,
    });
  } catch {
    return NextResponse.json({ error: "Falha ao carregar" }, { status: 500 });
  }
}

// Interações: like (alterna a curtida), wave (aceno), friend_add / friend_accept / friend_remove (amizade).
export async function POST(req: Request, { params }: { params: Promise<{ name: string }> }) {
  try {
    const me = await findAccess(req);
    if (!me || !stateOf(me).allowed) return NextResponse.json({ error: "Acesso necessário" }, { status: 401 });
    const mine = await queryFirst<{ name: string; name_key: string | null }>("SELECT name, name_key FROM user_profiles WHERE session_id = ?", me.session_id);
    if (!mine?.name_key) return NextResponse.json({ error: "Crie seu usuário primeiro" }, { status: 403 });
    const t = await target((await params).name);
    if (!t) return NextResponse.json({ error: "Usuário não encontrado" }, { status: 404 });
    if (t.session_id === me.session_id) return NextResponse.json({ error: "Você não pode interagir com você mesmo" }, { status: 400 });
    const b = await req.json().catch(() => ({}));
    const now = new Date().toISOString();
    const note = (kind: string) =>
      exec("INSERT INTO notifications (id, to_session, from_name, kind, created_at) VALUES (?, ?, ?, ?, ?)", crypto.randomUUID(), t.session_id, mine.name, kind, now);

    if (b.action === "like") {
      const had = await queryFirst("SELECT 1 AS x FROM profile_likes WHERE target_key = ? AND from_session = ?", t.name_key, me.session_id);
      if (had) {
        await exec("DELETE FROM profile_likes WHERE target_key = ? AND from_session = ?", t.name_key, me.session_id);
      } else {
        await exec("INSERT OR IGNORE INTO profile_likes (target_key, from_session, created_at) VALUES (?, ?, ?)", t.name_key, me.session_id, now);
        const dup = await queryFirst("SELECT 1 AS x FROM notifications WHERE to_session = ? AND from_name = ? AND kind = 'like' AND is_read = 0", t.session_id, mine.name);
        if (!dup) await note("like");
      }
      const c = await queryFirst<{ n: number }>("SELECT COUNT(*) AS n FROM profile_likes WHERE target_key = ?", t.name_key);
      await refreshAccountProgress(t.session_id);
      // Match: os dois se curtiram (aviso para ambos)
      let match = false;
      if (!had) {
        const back = await queryFirst("SELECT 1 AS x FROM profile_likes WHERE target_key = ? AND from_session = ?", mine.name_key, t.session_id);
        if (back) {
          match = true;
          await note("match");
          await exec("INSERT INTO notifications (id, to_session, from_name, kind, created_at) VALUES (?, ?, ?, 'match', ?)", crypto.randomUUID(), me.session_id, t.name, now);
        }
      }
      return NextResponse.json({ ok: true, liked: !had, likes: Number(c?.n || 0), match });
    }
    if (b.action === "wave") {
      const since = new Date(Date.now() - 60_000).toISOString();
      const recent = await queryFirst("SELECT 1 AS x FROM notifications WHERE to_session = ? AND from_name = ? AND kind = 'wave' AND created_at > ?", t.session_id, mine.name, since);
      if (recent) return NextResponse.json({ error: "Aguarde um minuto para acenar de novo" }, { status: 429 });
      await note("wave");
      return NextResponse.json({ ok: true });
    }
    if (b.action === "friend_add") {
      const cur = (await friendInfo(me.session_id, t.session_id)).friend;
      if (cur === "incoming") {
        await exec("UPDATE friendships SET status = 'accepted' WHERE requester = ? AND addressee = ?", t.session_id, me.session_id);
        await note("friend_accept");
      } else if (cur === "none") {
        await exec("INSERT OR IGNORE INTO friendships (requester, addressee, status, created_at) VALUES (?, ?, 'pending', ?)", me.session_id, t.session_id, now);
        const dup = await queryFirst("SELECT 1 AS x FROM notifications WHERE to_session = ? AND from_name = ? AND kind = 'friend_request' AND is_read = 0", t.session_id, mine.name);
        if (!dup) await note("friend_request");
      }
      return NextResponse.json({ ok: true, ...(await friendInfo(me.session_id, t.session_id)) });
    }
    if (b.action === "friend_accept") {
      await exec("UPDATE friendships SET status = 'accepted' WHERE requester = ? AND addressee = ? AND status = 'pending'", t.session_id, me.session_id);
      const st = await friendInfo(me.session_id, t.session_id);
      if (st.friend === "friends") await note("friend_accept");
      return NextResponse.json({ ok: true, ...st });
    }
    if (b.action === "friend_remove") {
      // Cancela pedido enviado, recusa pedido recebido ou desfaz a amizade.
      await exec("DELETE FROM friendships WHERE (requester = ?1 AND addressee = ?2) OR (requester = ?2 AND addressee = ?1)", me.session_id, t.session_id);
      return NextResponse.json({ ok: true, ...(await friendInfo(me.session_id, t.session_id)) });
    }
    return NextResponse.json({ error: "Ação inválida" }, { status: 400 });
  } catch {
    return NextResponse.json({ error: "Falha" }, { status: 500 });
  }
}
