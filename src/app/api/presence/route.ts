import { NextResponse } from "next/server";
import { exec, queryAll, queryFirst } from "@/lib/db";
import { findAccess } from "@/lib/access";
import { ONLINE_MS } from "@/lib/roles";
import { tickRotation } from "@/lib/agents/rotation";

export const dynamic = "force-dynamic";


// Batimento: marca o usuário como online e devolve quem está online agora.
export async function POST(req: Request) {
  try {
    const a = await findAccess(req);
    const away = (await req.json().catch(() => ({}))).away ? 1 : 0;
    let notes: { kind: string; from_name: string }[] = [];
    if (a) {
      await exec(
        `UPDATE user_profiles SET last_seen = ?, away = ? WHERE session_id = ?
         AND (
           NOT EXISTS (SELECT 1 FROM agent_accounts WHERE session_id = ?)
           OR EXISTS (
             SELECT 1 FROM agent_accounts l JOIN agents g ON g.id = l.agent_id
             WHERE l.session_id = ? AND l.auto_reply = 1 AND g.status = 'active'
             AND (l.rotating = 0 OR l.rot_online = 1)
           )
         )`,
        new Date().toISOString(), away, a.session_id, a.session_id, a.session_id,
      );
      notes = await queryAll<{ kind: string; from_name: string }>("SELECT kind, from_name FROM notifications WHERE to_session = ? AND is_read = 0 ORDER BY created_at DESC LIMIT 5", a.session_id);
      if (notes.length) await exec("UPDATE notifications SET is_read = 1 WHERE to_session = ? AND is_read = 0", a.session_id);
    }
    return NextResponse.json({ ...(await online()), notes });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Falha ao atualizar presença" }, { status: 500 });
  }
}

export async function GET() {
  try {
    return NextResponse.json(await online());
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Falha ao consultar presença" }, { status: 500 });
  }
}

async function online() {
  await tickRotation();
  // Contas conectadas a uma IA ativa (com resposta automática) ficam sempre online; rotativas só enquanto conectadas
  await exec(
    `UPDATE user_profiles SET last_seen = ?, away = 0, chat_at = NULL WHERE session_id IN
     (SELECT l.session_id FROM agent_accounts l JOIN agents g ON g.id = l.agent_id WHERE l.auto_reply = 1 AND g.status = 'active' AND (l.rotating = 0 OR l.rot_online = 1))`,
    new Date().toISOString()
  );
  const since = new Date(Date.now() - ONLINE_MS).toISOString();
  const users = await queryAll<{ name: string; avatar_url: string | null }>(
    "SELECT name, avatar_url FROM user_profiles WHERE name_key IS NOT NULL AND last_seen > ? ORDER BY last_seen DESC LIMIT 50",
    since
  );
  const total = await queryFirst<{ n: number }>("SELECT COUNT(*) AS n FROM user_profiles WHERE name_key IS NOT NULL AND last_seen > ?", since);
  return { count: Number(total?.n ?? users.length), users };
}
