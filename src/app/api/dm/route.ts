import { NextResponse } from "next/server";
import { exec, execChanges, queryAll, queryFirst } from "@/lib/db";
import { findAccess, stateOf } from "@/lib/access";
import { cleanUsername, usernameKey } from "@/lib/username";
import { background, replyAsAgent } from "@/lib/agents/accounts";
import { logActivity } from "@/lib/agents";

export const dynamic = "force-dynamic";

const deny = () => NextResponse.json({ error: "Acesso necessário" }, { status: 401 });

async function userByName(raw: unknown) {
  const key = usernameKey(cleanUsername(raw));
  if (!key) return null;
  return queryFirst<{ session_id: string; name: string; avatar_url: string | null }>(
    "SELECT session_id, name, avatar_url FROM user_profiles WHERE name_key = ?",
    key
  );
}

// ?unread=1 → total de não lidas · ?with=nome&after=data → conversa (marca como lida) · sem parâmetros → caixa de entrada
export async function GET(req: Request) {
  const a = await findAccess(req);
  if (!a) return deny();
  const u = new URL(req.url);
  const me = a.session_id;

  if (u.searchParams.get("unread")) {
    const last = await queryFirst<{ n: number; name: string | null }>(
      `SELECT (SELECT COUNT(*) FROM dm_messages WHERE to_session = ?1 AND is_read = 0) AS n,
              (SELECT p.name FROM dm_messages m JOIN user_profiles p ON p.session_id = m.from_session WHERE m.to_session = ?1 AND m.is_read = 0 ORDER BY m.created_at DESC LIMIT 1) AS name`,
      me
    );
    return NextResponse.json({ unread: Number(last?.n || 0), from: last?.name || null });
  }

  const withName = u.searchParams.get("with");
  if (withName) {
    const t = await userByName(withName);
    if (!t) return NextResponse.json({ error: "Usuário não encontrado" }, { status: 404 });
    const after = u.searchParams.get("after") || "";
    const now = new Date().toISOString();
    const aiLink = await queryFirst<{ online: number; agent_id: string | null }>(
      `SELECT CASE WHEN EXISTS (
        SELECT 1 FROM agent_accounts l JOIN agents g ON g.id = l.agent_id
        WHERE l.session_id = ? AND l.auto_reply = 1 AND g.status = 'active'
        AND (l.rotating = 0 OR l.rot_online = 1)
      ) THEN 1 ELSE 0 END AS online,
      (SELECT l.agent_id FROM agent_accounts l JOIN agents g ON g.id = l.agent_id
       WHERE l.session_id = ? AND l.auto_reply = 1 AND g.status = 'active'
       AND (l.rotating = 0 OR l.rot_online = 1) LIMIT 1) AS agent_id`,
      t.session_id, t.session_id,
    );
    const aiOnline = Number(aiLink?.online || 0) === 1;
    // Respostas pendentes de uma conta que já ficou offline são descartadas, nunca entregues depois.
    if (!aiOnline) await exec("DELETE FROM dm_ai_pending WHERE from_session = ? AND to_session = ?", t.session_id, me);
    const due = aiOnline ? await queryAll<{ id: string; from_session: string; to_session: string; text: string; created_at: string; deliver_at: string }>(
      "SELECT id, from_session, to_session, text, created_at, deliver_at FROM dm_ai_pending WHERE from_session = ? AND to_session = ? AND deliver_at <= ? ORDER BY deliver_at ASC LIMIT 20",
      t.session_id, me, now,
    ) : [];
    for (const pending of due) {
      const inserted = await execChanges(
        `INSERT OR IGNORE INTO dm_messages (id, from_session, to_session, text, created_at)
         SELECT ?, ?, ?, ?, ? WHERE EXISTS (
           SELECT 1 FROM agent_accounts l JOIN agents g ON g.id = l.agent_id
           WHERE l.session_id = ? AND l.agent_id = ? AND l.auto_reply = 1 AND g.status = 'active'
           AND (l.rotating = 0 OR l.rot_online = 1)
         )`,
        pending.id, pending.from_session, pending.to_session, pending.text, pending.deliver_at, t.session_id, aiLink?.agent_id,
      );
      if (inserted > 0 && aiLink?.agent_id) {
        await exec("UPDATE agent_accounts SET replies = replies + 1, last_reply_at = ? WHERE session_id = ? AND agent_id = ?", pending.deliver_at, t.session_id, aiLink.agent_id);
        await logActivity(aiLink.agent_id, "dm_reply_delivered", `@${t.name} respondeu uma DM`, t.session_id);
      }
      await exec("DELETE FROM dm_ai_pending WHERE id = ?", pending.id);
    }
    const typingRow = aiOnline ? await queryFirst<{ n: number }>(
      `SELECT COUNT(*) AS n FROM dm_ai_pending p WHERE p.from_session = ? AND p.to_session = ? AND p.typing_at <= ? AND p.deliver_at > ?
       AND EXISTS (SELECT 1 FROM agent_accounts l JOIN agents g ON g.id = l.agent_id
         WHERE l.session_id = p.from_session AND l.agent_id = ? AND l.auto_reply = 1 AND g.status = 'active'
         AND (l.rotating = 0 OR l.rot_online = 1))`,
      t.session_id, me, now, now, aiLink?.agent_id,
    ) : null;
    const rows = await queryAll<{ id: string; from_session: string; text: string; created_at: string }>(
      `SELECT id, from_session, text, created_at FROM dm_messages
       WHERE ((from_session = ?1 AND to_session = ?2) OR (from_session = ?2 AND to_session = ?1)) AND created_at > ?3
       ORDER BY created_at ASC LIMIT 200`,
      me,
      t.session_id,
      after
    );
    await exec("UPDATE dm_messages SET is_read = 1 WHERE to_session = ? AND from_session = ? AND is_read = 0", me, t.session_id);
    return NextResponse.json({
      user: { name: t.name, avatar_url: t.avatar_url, ai_online: aiOnline },
      messages: rows.map((m) => ({ id: m.id, mine: m.from_session === me, text: m.text, created_at: m.created_at })),
      typing: Number(typingRow?.n || 0) > 0,
    });
  }

  const list = await queryAll(
    `SELECT p.name, p.avatar_url, p.role, m.text AS last_text, m.created_at AS last_at,
            (SELECT COUNT(*) FROM dm_messages x WHERE x.to_session = ?1 AND x.from_session = p.session_id AND x.is_read = 0) AS unread,
            CASE WHEN EXISTS (
              SELECT 1 FROM agent_accounts l
              JOIN agents g ON g.id = l.agent_id
              WHERE l.session_id = p.session_id AND l.auto_reply = 1 AND g.status = 'active' AND (l.rotating = 0 OR l.rot_online = 1)
            ) THEN 1 ELSE 0 END AS ai_online
     FROM user_profiles p
     JOIN dm_messages m ON m.id = (
       SELECT id FROM dm_messages WHERE (from_session = ?1 AND to_session = p.session_id) OR (from_session = p.session_id AND to_session = ?1)
       ORDER BY created_at DESC LIMIT 1)
     WHERE p.session_id <> ?1
     ORDER BY m.created_at DESC LIMIT 50`,
    me
  );
  return NextResponse.json({ conversations: list });
}

export async function POST(req: Request) {
  const a = await findAccess(req);
  if (!a || !stateOf(a).allowed) return deny();
  const b = await req.json().catch(() => ({}));
  const text = String(b.text || "").trim().slice(0, 1000);
  if (!text) return NextResponse.json({ error: "Mensagem vazia" }, { status: 400 });
  const mine = await queryFirst<{ name_key: string | null }>("SELECT name_key FROM user_profiles WHERE session_id = ?", a.session_id);
  if (!mine?.name_key) return NextResponse.json({ error: "Crie seu usuário primeiro" }, { status: 403 });
  const t = await userByName(b.to);
  if (!t) return NextResponse.json({ error: "Usuário não encontrado" }, { status: 404 });
  if (t.session_id === a.session_id) return NextResponse.json({ error: "Você não pode enviar para você mesmo" }, { status: 400 });
  const last = await queryFirst<{ created_at: string }>("SELECT created_at FROM dm_messages WHERE from_session = ? ORDER BY created_at DESC LIMIT 1", a.session_id);
  if (last && Date.now() - Date.parse(last.created_at) < 800) return NextResponse.json({ error: "Aguarde um instante" }, { status: 429 });
  const id = crypto.randomUUID();
  const created_at = new Date().toISOString();
  await exec("INSERT INTO dm_messages (id, from_session, to_session, text, created_at) VALUES (?, ?, ?, ?, ?)", id, a.session_id, t.session_id, text, created_at);
  // Conta System vinculada a uma IA: a IA responde por ela em segundo plano.
  await background(replyAsAgent(t.session_id, a.session_id, text));
  return NextResponse.json({ message: { id, mine: true, text, created_at } });
}
