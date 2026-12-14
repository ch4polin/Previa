import { exec, getDB, queryAll, queryFirst } from "../db";
import { generateAgentReply, loadKeys } from "../gemini";
import { isAuthorizedModel, DEFAULT_MODEL } from "../ai-models";
import { serverLog } from "../applog";
import { agentPrompt, getAgent, type Agent } from "./index";
import { parseAdvanced, PURE_ADVANCED } from "../default-training";
import { ONLINE_MS } from "../roles";
import { removeFromRotationQueue } from "./rotation";


export type LinkedAccount = { session_id: string; name: string; avatar_url: string | null; persona: string; auto_reply: number; replies: number; last_reply_at: string | null; created_at: string };

export const listLinked = (agentId: string) =>
  queryAll<LinkedAccount>(
    `SELECT l.session_id, p.name, p.avatar_url, l.persona, l.auto_reply, l.replies, l.last_reply_at, l.created_at
     FROM agent_accounts l JOIN user_profiles p ON p.session_id = l.session_id WHERE l.agent_id = ? ORDER BY l.created_at`,
    agentId
  );

/** Contas System ainda sem IA. */
export const listAvailable = () =>
  queryAll<{ session_id: string; name: string; avatar_url: string | null }>(
    `SELECT p.session_id, p.name, p.avatar_url FROM user_profiles p
     WHERE p.source = 'system' AND p.name IS NOT NULL AND NOT EXISTS (SELECT 1 FROM agent_accounts l WHERE l.session_id = p.session_id)
     ORDER BY p.created_at DESC`
  );

export const countLinked = async (agentId: string) => Number((await queryFirst<{ n: number }>("SELECT COUNT(*) AS n FROM agent_accounts WHERE agent_id = ?", agentId))?.n ?? 0);

/** Vincula contas System à IA, sem limite. Retorna quantas entraram. */
export async function linkAccounts(agentId: string, sids: string[]): Promise<{ linked: number; skipped: number }> {
  if (!(await getAgent(agentId))) throw new Error("Agente não encontrado");
  const unique = [...new Set(sids)];
  if (!unique.length) return { linked: 0, skipped: 0 };
  const placeholders = unique.map(() => "?").join(", ");
  const eligible = await queryAll<{ session_id: string }>(
    `SELECT p.session_id FROM user_profiles p WHERE p.session_id IN (${placeholders}) AND p.source = 'system'
     AND NOT EXISTS (SELECT 1 FROM agent_accounts l WHERE l.session_id = p.session_id)`,
    ...unique,
  );
  if (eligible.length) {
    const db = await getDB();
    const now = new Date().toISOString();
    await db.batch(eligible.map((row) => db.prepare(
      "INSERT INTO agent_accounts (id, agent_id, session_id, created_at) VALUES (?, ?, ?, ?)",
    ).bind(crypto.randomUUID(), agentId, row.session_id, now)));
  }
  return { linked: eligible.length, skipped: unique.length - eligible.length };
}

export async function unlinkAccount(sid: string): Promise<void> {
  const link = await queryFirst<{ agent_id: string }>("SELECT agent_id FROM agent_accounts WHERE session_id = ?", sid);
  if (!link) return;
  await removeFromRotationQueue(link.agent_id, sid);
  await exec("DELETE FROM agent_accounts WHERE session_id = ? AND agent_id = ?", sid, link.agent_id);
  await exec("DELETE FROM dm_ai_pending WHERE from_session = ?", sid);
  await exec(
    "UPDATE user_profiles SET last_seen = ?, away = 0, chat_at = NULL WHERE session_id = ?",
    new Date(Date.now() - ONLINE_MS - 1000).toISOString(), sid,
  );
}

export const isAiAccount = async (sid: string) => !!(await queryFirst("SELECT 1 FROM agent_accounts WHERE session_id = ?", sid));

/** Roda fora do caminho da resposta (não atrasa o usuário). */
export async function background(job: Promise<unknown>): Promise<void> {
  const safe = job.catch(async (e) => {
    await serverLog({
      level: "error",
      kind: "agent-background",
      message: e instanceof Error ? e.message : String(e),
      path: "/api/dm",
    }).catch(() => {});
  });
  try {
    const { getCloudflareContext } = await import("@opennextjs/cloudflare");
    (await getCloudflareContext({ async: true })).ctx.waitUntil(safe);
  } catch {
    await safe;
  }
}

/** Alguém mandou DM para uma conta System vinculada: a IA responde usando somente os campos do agente. */
export async function replyAsAgent(recipientSid: string, senderSid: string, text: string): Promise<void> {
  // O prazo é contado desde o recebimento da mensagem; a indicação de digitação
  // começa nos últimos cinco segundos antes da entrega.
  const receivedAt = Date.now();
  const link = await queryFirst<{ agent_id: string; auto_reply: number; name: string; rotating: number; rot_online: number }>(
    "SELECT l.agent_id, l.auto_reply, l.rotating, l.rot_online, p.name FROM agent_accounts l JOIN user_profiles p ON p.session_id = l.session_id WHERE l.session_id = ?",
    recipientSid,
  );
  if (!link || !link.auto_reply || (link.rotating && !link.rot_online)) return;
  const agent = (await getAgent(link.agent_id)) as Agent | null;
  if (!agent || agent.status !== "active") return;

  const keys = await loadKeys();
  if (!keys.length) {
    await serverLog({ level: "warn", kind: "ai-dm", message: `@${link.name}: sem chave Gemini, DM sem resposta`, path: "/api/dm" });
    return;
  }
  const adv = parseAdvanced(agent.behavior_config, PURE_ADVANCED);
  const rows = await queryAll<{ from_session: string; text: string }>(
    `SELECT from_session, text FROM dm_messages WHERE (from_session = ?1 AND to_session = ?2) OR (from_session = ?2 AND to_session = ?1) ORDER BY created_at DESC LIMIT ?3`,
    recipientSid, senderSid, adv.history_dm
  );
  const history = rows.reverse().map((m) => ({ role: (m.from_session === recipientSid ? "model" : "user") as "user" | "model", text: m.text }));
  if (history.length && history[history.length - 1].role === "user") history.pop(); // a última é o próprio prompt

  const system = await agentPrompt(agent);
  const model = isAuthorizedModel(agent.model) ? agent.model : DEFAULT_MODEL;
  const out = await generateAgentReply(keys, system, history, text, model, { keyId: agent.api_key_id, nativeDefaults: true, fallback: false, historyLimit: adv.history_dm });
  if ("error" in out) {
    await serverLog({ level: "error", kind: "ai-dm", message: `@${link.name}: ${out.error}`, path: "/api/dm" });
    return;
  }
  const delayMs = (30 + Math.floor(Math.random() * 31)) * 1000;
  const deliverAt = new Date(receivedAt + delayMs).toISOString();
  const typingAt = new Date(receivedAt + Math.max(0, delayMs - 5000)).toISOString();
  const createdAt = new Date(receivedAt).toISOString();
  // Revalida no momento da gravação: se a conta ficou offline durante a geração,
  // a resposta não entra na fila nem é contabilizada como resposta agendada.
  const pendingId = crypto.randomUUID();
  await exec(
    `INSERT INTO dm_ai_pending (id, from_session, to_session, text, typing_at, deliver_at, created_at)
     SELECT ?, ?, ?, ?, ?, ?, ? WHERE EXISTS (
       SELECT 1 FROM agent_accounts l JOIN agents g ON g.id = l.agent_id
       WHERE l.session_id = ? AND l.agent_id = ? AND l.auto_reply = 1 AND g.status = 'active'
       AND (l.rotating = 0 OR l.rot_online = 1)
     )`,
    pendingId, recipientSid, senderSid, out.text, typingAt, deliverAt, createdAt, recipientSid, agent.id,
  );
  if (!(await queryFirst("SELECT 1 FROM dm_ai_pending WHERE id = ?", pendingId))) return;
}
