import { NextResponse } from "next/server";
import { findAccess } from "@/lib/access";
import { exec, queryAll, queryFirst } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const id = new URL(req.url).searchParams.get("id");
  if (!id) return NextResponse.json({ comments: [] });
  const comments = await queryAll(
    `SELECT c.id, c.text, c.created_at, p.name, p.avatar_url, p.verified
     FROM ad_comments c LEFT JOIN user_profiles p ON p.session_id = c.session_id
     WHERE c.ad_id = ? ORDER BY c.created_at ASC LIMIT 100`,
    id
  );
  return NextResponse.json({ comments });
}

export async function POST(req: Request) {
  try {
    const a = await findAccess(req);
    if (!a) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    const b = await req.json().catch(() => ({}));
    const id = String(b.id || "");
    const text = String(b.text || "").trim().slice(0, 500);
    if (!id || !text) return NextResponse.json({ error: "dados" }, { status: 400 });
    if (!(await queryFirst("SELECT 1 AS x FROM ad_campaigns WHERE id = ? AND placement = 'feed'", id))) return NextResponse.json({ error: "anúncio" }, { status: 404 });
    await exec("INSERT INTO ad_comments (id, ad_id, session_id, text, created_at) VALUES (?, ?, ?, ?, ?)", crypto.randomUUID(), id, a.session_id, text, new Date().toISOString());
    await exec("UPDATE ad_campaigns SET comments = comments + 1 WHERE id = ?", id);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
