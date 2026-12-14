import { NextResponse } from "next/server";
import { findAccess } from "@/lib/access";
import { exec, queryAll, queryFirst } from "@/lib/db";
import { refreshAccountProgress } from "@/lib/progress";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const post_id = new URL(req.url).searchParams.get("post_id");
  if (!post_id) return NextResponse.json({ comments: [] });
  const comments = await queryAll(
    `SELECT c.id, c.text, c.created_at, p.name, p.avatar_url, p.verified
     FROM social_comments c LEFT JOIN user_profiles p ON p.session_id = c.session_id
     WHERE c.post_id = ? AND c.is_hidden = 0 ORDER BY c.created_at ASC LIMIT 100`,
    post_id
  );
  return NextResponse.json({ comments });
}

export async function POST(req: Request) {
  const a = await findAccess(req);
  if (!a) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const b = await req.json().catch(() => ({}));
  const post_id = String(b.post_id || "");
  const text = String(b.text || "").trim().slice(0, 500);
  if (!post_id || !text) return NextResponse.json({ error: "dados" }, { status: 400 });
  const post = await queryFirst("SELECT id FROM social_posts WHERE id = ? AND is_hidden = 0", post_id);
  if (!post) return NextResponse.json({ error: "post" }, { status: 404 });
  const id = crypto.randomUUID();
  await exec(
    "INSERT INTO social_comments (id, post_id, session_id, text, is_hidden, created_at) VALUES (?, ?, ?, ?, 0, ?)",
    id,
    post_id,
    a.session_id,
    text,
    new Date().toISOString()
  );
  await exec("UPDATE social_posts SET comments = comments + 1 WHERE id = ?", post_id);
  await refreshAccountProgress(a.session_id);
  return NextResponse.json({ ok: true, id });
}
