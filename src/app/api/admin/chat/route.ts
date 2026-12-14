import { NextResponse } from "next/server";
import { assertAdmin } from "@/lib/auth";
import { exec, queryAll } from "@/lib/db";

export const dynamic = "force-dynamic";

const no = () => NextResponse.json({ error: "unauthorized" }, { status: 401 });
const fail = (e: unknown) => NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });

// Sem ?sid → lista de conversas. Com ?sid=<token> → mensagens (e ?after= para tempo real).
export async function GET(req: Request) {
  if (!(await assertAdmin(req))) return no();
  try {
    const u = new URL(req.url);
    const sid = u.searchParams.get("sid");
    if (sid) {
      const messages = await queryAll(
        "SELECT id, sender, text, created_at FROM chat_messages WHERE session_id = ? AND created_at > ? ORDER BY created_at ASC LIMIT 300",
        sid,
        u.searchParams.get("after") || ""
      );
      return NextResponse.json({ messages });
    }
    const conversations = await queryAll(
      `SELECT m.session_id, MAX(m.created_at) AS last_at, COUNT(*) AS total,
        (SELECT text FROM chat_messages x WHERE x.session_id = m.session_id ORDER BY created_at DESC LIMIT 1) AS last_text,
        (SELECT sender FROM chat_messages x WHERE x.session_id = m.session_id ORDER BY created_at DESC LIMIT 1) AS last_sender,
        (SELECT plan FROM access_ips a WHERE a.session_id = m.session_id) AS plan,
        (SELECT expires_at FROM access_ips a WHERE a.session_id = m.session_id) AS expires_at,
        (SELECT permanent FROM access_ips a WHERE a.session_id = m.session_id) AS permanent
       FROM chat_messages m GROUP BY m.session_id ORDER BY last_at DESC LIMIT 100`
    );
    return NextResponse.json({ conversations });
  } catch (e) {
    return fail(e);
  }
}

export async function POST(req: Request) {
  if (!(await assertAdmin(req))) return no();
  try {
    const b = await req.json();
    const sid = String(b.sid || "");
    const text = String(b.text || "").trim().slice(0, 1000);
    if (!sid || !text) return NextResponse.json({ error: "sid e text obrigatórios" }, { status: 400 });
    await exec(
      "INSERT INTO chat_messages (id, session_id, sender, text, created_at) VALUES (?, ?, 'admin', ?, ?)",
      crypto.randomUUID(),
      sid,
      text,
      new Date().toISOString()
    );
    return NextResponse.json({ ok: true });
  } catch (e) {
    return fail(e);
  }
}
