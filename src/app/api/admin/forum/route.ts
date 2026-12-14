import { NextResponse } from "next/server";
import { assertAdmin } from "@/lib/auth";
import { exec, queryAll } from "@/lib/db";
import { purgeForum } from "@/lib/purge";

export const dynamic = "force-dynamic";
const no = () => NextResponse.json({ error: "unauthorized" }, { status: 401 });

export async function GET(req: Request) {
  if (!(await assertAdmin(req))) return no();
  const posts = await queryAll(
    "SELECT f.id, f.session_id, f.text, f.created_at, f.is_hidden, p.name FROM forum_posts f LEFT JOIN user_profiles p ON p.session_id = f.session_id ORDER BY f.created_at DESC LIMIT 200"
  );
  return NextResponse.json({ posts });
}

// Moderação: oculta (ou restaura) uma mensagem do ForumVF.
export async function POST(req: Request) {
  if (!(await assertAdmin(req))) return no();
  const b = await req.json().catch(() => ({}));
  if (!b.id) return NextResponse.json({ error: "id obrigatório" }, { status: 400 });
  await exec("UPDATE forum_posts SET is_hidden = ? WHERE id = ?", b.hidden === false ? 0 : 1, String(b.id));
  return NextResponse.json({ ok: true });
}

// ADM apaga de vez a mensagem (e as respostas dela).
export async function DELETE(req: Request) {
  if (!(await assertAdmin(req))) return no();
  const id = new URL(req.url).searchParams.get("id") || "";
  if (!id) return NextResponse.json({ error: "id obrigatório" }, { status: 400 });
  await purgeForum(id);
  return NextResponse.json({ ok: true });
}
