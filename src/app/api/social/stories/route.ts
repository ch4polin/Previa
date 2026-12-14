import { NextResponse } from "next/server";
import { findAccess } from "@/lib/access";
import { exec, queryAll, queryFirst } from "@/lib/db";
import { purgeStory } from "@/lib/purge";
import { ownsMediaUrl } from "@/lib/social-media";
import { statusOf, type Status } from "@/lib/roles";

export const dynamic = "force-dynamic";

const DAY = 24 * 3600 * 1000;
const err = (error: string, status = 400) => NextResponse.json({ error }, { status });

type Row = { id: string; session_id: string; media_url: string; media_type: string; caption: string | null; created_at: string; name: string | null; avatar_url: string | null; verified: number | null; last_seen: string | null; away: number | null; chat_at: string | null };

// Stories das últimas 24 h, agrupados por usuário (o meu primeiro).
export async function GET(req: Request) {
  try {
    const a = await findAccess(req);
    const since = new Date(Date.now() - DAY).toISOString();
    const rows = await queryAll<Row>(
      `SELECT s.id, s.session_id, s.media_url, s.media_type, s.caption, s.created_at, p.name, p.avatar_url, p.verified, p.last_seen, p.away, p.chat_at
       FROM social_stories s LEFT JOIN user_profiles p ON p.session_id = s.session_id
       WHERE s.is_hidden = 0 AND s.created_at > ? ORDER BY s.created_at ASC LIMIT 300`,
      since
    );
    const map = new Map<string, { session_id: string; name: string; avatar_url: string | null; verified: number; mine: boolean; status: Status; items: Omit<Row, "name" | "avatar_url" | "verified" | "session_id" | "last_seen" | "away" | "chat_at">[] }>();
    for (const r of rows) {
      let g = map.get(r.session_id);
      if (!g) {
        g = { session_id: r.session_id, name: r.name || "user", avatar_url: r.avatar_url, verified: Number(r.verified) || 0, mine: r.session_id === a?.session_id, status: statusOf(r.last_seen, r.away, r.chat_at), items: [] };
        map.set(r.session_id, g);
      }
      g.items.push({ id: r.id, media_url: r.media_url, media_type: r.media_type, caption: r.caption, created_at: r.created_at });
    }
    const groups = [...map.values()].sort((x, y) => Number(y.mine) - Number(x.mine) || y.items[y.items.length - 1].created_at.localeCompare(x.items[x.items.length - 1].created_at));
    const viewer = a ? await queryFirst<{ role: string }>("SELECT role FROM user_profiles WHERE session_id = ?", a.session_id) : null;
    return NextResponse.json({ groups: groups.map(({ session_id: _s, ...g }) => g), can_delete: viewer?.role === "admin" });
  } catch (e) {
    return NextResponse.json({ groups: [], error: e instanceof Error ? e.message : String(e) });
  }
}

export async function POST(req: Request) {
  const a = await findAccess(req);
  if (!a) return err("unauthorized", 401);
  const b = await req.json().catch(() => ({}));
  const url = String(b.media_url || "").slice(0, 500);
  if (!url || !(await ownsMediaUrl(a.session_id, url))) return err("mídia inválida");
  const last = await queryFirst<{ created_at: string }>("SELECT created_at FROM social_stories WHERE session_id = ? ORDER BY created_at DESC LIMIT 1", a.session_id);
  if (last && Date.now() - new Date(last.created_at).getTime() < 5000) return err("aguarde alguns segundos", 429);
  const id = crypto.randomUUID();
  await exec(
    "INSERT INTO social_stories (id, session_id, media_url, media_type, caption, is_hidden, created_at) VALUES (?, ?, ?, ?, ?, 0, ?)",
    id,
    a.session_id,
    url,
    String(b.media_type) === "video" ? "video" : "image",
    String(b.caption || "").trim().slice(0, 200) || null,
    new Date().toISOString()
  );
  return NextResponse.json({ ok: true, id });
}

export async function DELETE(req: Request) {
  const a = await findAccess(req);
  if (!a) return err("unauthorized", 401);
  const id = String((await req.json().catch(() => ({}))).id || "");
  if (!id) return err("id");
  const me = await queryFirst<{ role: string }>("SELECT role FROM user_profiles WHERE session_id = ?", a.session_id);
  if (me?.role === "admin") await purgeStory(id);
  else if (me?.role === "mod") await exec("UPDATE social_stories SET is_hidden = 1 WHERE id = ?", id);
  else await exec("UPDATE social_stories SET is_hidden = 1 WHERE id = ? AND session_id = ?", id, a.session_id);
  return NextResponse.json({ ok: true });
}
