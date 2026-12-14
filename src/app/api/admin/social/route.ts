import { NextResponse } from "next/server";
import { assertAdmin } from "@/lib/auth";
import { queryAll } from "@/lib/db";
import { purgeComment, purgePost, purgeStory } from "@/lib/purge";

export const dynamic = "force-dynamic";
const no = () => NextResponse.json({ error: "unauthorized" }, { status: 401 });

// ADM: lista posts, stories e comentários (inclusive ocultos) e apaga de vez.
export async function GET(req: Request) {
  if (!(await assertAdmin(req))) return no();
  const kind = new URL(req.url).searchParams.get("kind") || "posts";
  if (!["posts", "stories", "comments"].includes(kind)) {
    return NextResponse.json({ error: "Tipo de publicação inválido", items: [] }, { status: 400 });
  }
  try {
    const sql =
      kind === "stories"
        ? `SELECT s.id, COALESCE(s.caption, '') AS text, s.media_url, s.media_type, s.is_hidden, s.created_at, COALESCE(p.name, 'usuário') AS name
           FROM social_stories s LEFT JOIN user_profiles p ON p.session_id = s.session_id
           ORDER BY s.created_at DESC LIMIT 500`
        : kind === "comments"
          ? `SELECT c.id, c.text, c.is_hidden, c.created_at, COALESCE(p.name, 'usuário') AS name
             FROM social_comments c LEFT JOIN user_profiles p ON p.session_id = c.session_id
             ORDER BY c.created_at DESC LIMIT 500`
          : `SELECT s.id, COALESCE(s.text, '') AS text, s.media_url, s.media_type, s.is_hidden, s.created_at, COALESCE(p.name, 'usuário') AS name
             FROM social_posts s LEFT JOIN user_profiles p ON p.session_id = s.session_id
             ORDER BY s.created_at DESC LIMIT 500`;
    const items = await queryAll(sql);
    return NextResponse.json({ items }, {
      headers: { "Cache-Control": "no-store, no-cache, must-revalidate" },
    });
  } catch (e) {
    return NextResponse.json(
      { error: e instanceof Error ? e.message : "Falha ao consultar publicações", items: [] },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}

export async function DELETE(req: Request) {
  if (!(await assertAdmin(req))) return no();
  const u = new URL(req.url);
  const kind = u.searchParams.get("kind") || "posts";
  const id = u.searchParams.get("id") || "";
  if (!id) return NextResponse.json({ error: "id obrigatório" }, { status: 400 });
  if (kind === "stories") await purgeStory(id);
  else if (kind === "comments") await purgeComment(id);
  else await purgePost(id);
  return NextResponse.json({ ok: true });
}
