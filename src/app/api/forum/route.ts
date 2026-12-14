import { NextResponse } from "next/server";
import { exec, queryAll, queryFirst } from "@/lib/db";
import { findAccess, stateOf } from "@/lib/access";
import { ONLINE_MS, ROLE_SQL, canModerate, roleOf } from "@/lib/roles";
import { purgeForum } from "@/lib/purge";
import { refreshAccountProgress } from "@/lib/progress";

export const dynamic = "force-dynamic";

const SELECT = `SELECT f.id, f.parent_id, f.text, f.created_at, p.name, p.avatar_url,
  ${ROLE_SQL()} AS role,
  (p.last_seen > ?2) AS online,
  (f.session_id = ?1) AS mine
  FROM forum_posts f JOIN user_profiles p ON p.session_id = f.session_id
  LEFT JOIN access_ips a ON a.session_id = p.session_id
  WHERE f.is_hidden = 0`;
const cutoff = () => new Date(Date.now() - ONLINE_MS).toISOString();

export async function GET(req: Request) {
  try {
    const a = await findAccess(req);
    if (!a) return NextResponse.json({ posts: [] }, { status: 401 });
    const posts = await queryAll(`${SELECT} ORDER BY f.created_at DESC LIMIT 100`, a.session_id, cutoff());
    const me = await queryFirst<{ role: string }>("SELECT role FROM user_profiles WHERE session_id = ?", a.session_id);
    return NextResponse.json({ posts, can_mod: canModerate(me?.role), can_delete: roleOf(me?.role) === "admin" });
  } catch {
    return NextResponse.json({ posts: [] });
  }
}

export async function POST(req: Request) {
  try {
    const a = await findAccess(req);
    if (!a || !stateOf(a).allowed) return NextResponse.json({ error: "Acesso necessário" }, { status: 401 });
    const me = await queryFirst<{ name_key: string | null }>("SELECT name_key FROM user_profiles WHERE session_id = ?", a.session_id);
    if (!me?.name_key) return NextResponse.json({ error: "Crie seu usuário primeiro" }, { status: 403 });
    const b = await req.json().catch(() => ({}));
    const text = String(b.text || "").replace(/\s+\n/g, "\n").trim().slice(0, 600);
    if (!text) return NextResponse.json({ error: "Mensagem vazia" }, { status: 400 });
    const parent = b.parent_id ? String(b.parent_id).slice(0, 64) : null;
    if (parent && !(await queryFirst("SELECT id FROM forum_posts WHERE id = ? AND is_hidden = 0", parent))) {
      return NextResponse.json({ error: "Tópico não encontrado" }, { status: 404 });
    }
    // Anti-flood: uma mensagem a cada 4s por usuário
    const last = await queryFirst<{ created_at: string }>("SELECT created_at FROM forum_posts WHERE session_id = ? ORDER BY created_at DESC LIMIT 1", a.session_id);
    if (last && Date.now() - new Date(last.created_at).getTime() < 4000) {
      return NextResponse.json({ error: "Aguarde alguns segundos" }, { status: 429 });
    }
    const id = crypto.randomUUID();
    await exec("INSERT INTO forum_posts (id, session_id, parent_id, text, created_at) VALUES (?, ?, ?, ?, ?)", id, a.session_id, parent, text, new Date().toISOString());
    await refreshAccountProgress(a.session_id);
    const post = await queryFirst(`${SELECT} AND f.id = ?3`, a.session_id, cutoff(), id);
    return NextResponse.json({ post });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Falha ao publicar" }, { status: 500 });
  }
}

// O autor apaga a própria mensagem.
export async function DELETE(req: Request) {
  try {
    const a = await findAccess(req);
    if (!a) return NextResponse.json({ error: "none" }, { status: 401 });
    const id = new URL(req.url).searchParams.get("id") || "";
    const me = await queryFirst<{ role: string }>("SELECT role FROM user_profiles WHERE session_id = ?", a.session_id);
    // Autor apaga o próprio post; Moderador oculta qualquer um; ADM apaga de vez
    if (roleOf(me?.role) === "admin") await purgeForum(id);
    else if (canModerate(me?.role)) await exec("UPDATE forum_posts SET is_hidden = 1 WHERE id = ?", id);
    else await exec("UPDATE forum_posts SET is_hidden = 1 WHERE id = ?1 AND session_id = ?2", id, a.session_id);
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ error: "Falha" }, { status: 500 });
  }
}
