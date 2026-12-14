import { exec, getDB, queryAll, queryFirst } from "../db";
import { ONLINE_MS } from "../roles";
import { removeFromRotationQueue } from "./rotation";
import { generateAgentReply, loadKeys } from "../gemini";
import { slotId } from "../ai-health";
import { composePrompt, PURE_ADVANCED } from "../default-training";

export type Agent = {
  id: string;
  name: string;
  slug: string | null;
  is_ai: number;
  personality: string;
  personality_id: string | null;
  language: string;
  persona: string;
  rules: string;
  system_instructions: string;
  objective: string;
  model: string;
  behavior_config: string;
  status: string;
  level: number;
  xp: number;
  stats: string;
  permissions: string;
  max_sessions: number;
  created_at: string;
  updated_at: string;
  last_activity: string | null;
  api_key_id: string | null;
};

export async function listAgents(): Promise<Agent[]> {
  const db = await getDB();
  const r = await db.prepare("SELECT * FROM agents ORDER BY created_at DESC").all<Agent>();
  return r.results ?? [];
}

export async function getAgent(id: string): Promise<Agent | null> {
  return queryFirst<Agent>("SELECT * FROM agents WHERE id = ?", id);
}

/** Garante que a key existe no pool e não pertence a outro agente. */
async function checkKey(keyId: string | null | undefined, selfId?: string): Promise<void> {
  if (!keyId) return;
  if (!(await loadKeys()).some((k) => slotId(k) === keyId)) throw new Error("Key não encontrada no pool");
  const o = await queryFirst<{ id: string; name: string }>("SELECT id, name FROM agents WHERE api_key_id = ? AND id <> ?", keyId, selfId || "");
  if (o) throw new Error(`Essa key já é usada pelo agente ${o.name}`);
}

export async function createAgent(data: Partial<Agent> & { name: string }): Promise<Agent> {
  await checkKey(data.api_key_id);
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  await exec(
    `INSERT INTO agents (id, name, slug, is_ai, personality, personality_id, language, persona, rules, system_instructions, objective, model, behavior_config, status, level, xp, stats, permissions, max_sessions, created_at, updated_at, api_key_id)
     VALUES (?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, 0, '{}', '[]', ?, ?, ?, ?)`,
    id,
    data.name,
    (data.slug || data.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 28) || "agent") + "-" + id.slice(0, 8),
    data.personality || "",
    data.personality_id || null,
    data.language || "",
    data.persona || "",
    data.rules || "",
    data.system_instructions || "",
    data.objective || "",
    data.model || "gemini-3.5-flash-lite",
    data.behavior_config || JSON.stringify(PURE_ADVANCED),
    data.status || "active",
    data.max_sessions ?? 5,
    now,
    now,
    data.api_key_id || null
  );
  const a = await getAgent(id);
  if (!a) throw new Error("create failed");
  return a;
}

export async function updateAgent(id: string, data: Partial<Agent>): Promise<boolean> {
  const fields: string[] = [];
  const vals: unknown[] = [];
  if (data.api_key_id !== undefined) {
    await checkKey(data.api_key_id, id);
    fields.push("api_key_id = ?");
    vals.push(data.api_key_id || null);
  }
  for (const k of ["name", "slug", "personality", "personality_id", "language", "persona", "rules", "system_instructions", "objective", "model", "behavior_config", "status", "level", "xp", "stats", "permissions", "max_sessions"] as const) {
    if (data[k] !== undefined) {
      fields.push(`${k} = ?`);
      vals.push(data[k]);
    }
  }
  if (!fields.length) return false;
  fields.push("updated_at = ?");
  vals.push(new Date().toISOString());
  vals.push(id);
  await exec(`UPDATE agents SET ${fields.join(", ")} WHERE id = ?`, ...vals);
  if (data.status !== undefined) await syncAgentAccountPresence(id, data.status === "active");
  return true;
}

export async function syncAgentAccountPresence(agentId: string, active: boolean): Promise<void> {
  const rows = await queryAll<{ session_id: string; auto_reply: number; rotating: number; rot_online: number }>(
    "SELECT session_id, auto_reply, rotating, rot_online FROM agent_accounts WHERE agent_id = ?",
    agentId,
  );
  for (const row of rows) {
    const online = active && row.auto_reply === 1 && (!row.rotating || row.rot_online === 1);
    if (!active) await exec("DELETE FROM dm_ai_pending WHERE from_session = ?", row.session_id);
    if (online) {
      await exec(
        `UPDATE user_profiles SET last_seen = ?, away = 0, chat_at = NULL WHERE session_id = ?
         AND EXISTS (SELECT 1 FROM agent_accounts WHERE session_id = ? AND agent_id = ? AND auto_reply = 1 AND (rotating = 0 OR rot_online = 1))`,
        new Date().toISOString(), row.session_id, row.session_id, agentId,
      );
    } else {
      await exec(
        "UPDATE user_profiles SET last_seen = ?, away = 0, chat_at = NULL WHERE session_id = ?",
        new Date(Date.now() - ONLINE_MS - 1000).toISOString(), row.session_id,
      );
    }
  }
}

export async function deleteAgent(id: string): Promise<void> {
  const links = await queryAll<{ session_id: string }>("SELECT session_id FROM agent_accounts WHERE agent_id = ?", id);
  for (const link of links) await removeFromRotationQueue(id, link.session_id);
  await syncAgentAccountPresence(id, false);
  await exec("DELETE FROM agent_accounts WHERE agent_id = ?", id);
  await exec("DELETE FROM app_kv WHERE k = ? OR k = ?", `rotation_config:${id}`, `rotation_state:${id}`);
  await exec("DELETE FROM agents WHERE id = ?", id);
}

export async function logActivity(agentId: string, kind: string, detail?: string, sessionId?: string) {
  await exec(
    "INSERT INTO agent_activity (id, agent_id, session_id, kind, detail) VALUES (?, ?, ?, ?, ?)",
    crypto.randomUUID(),
    agentId,
    sessionId || null,
    kind,
    detail || null
  );
  await exec("UPDATE agents SET last_activity = datetime('now'), xp = xp + 1 WHERE id = ?", agentId);
}

export function buildAgentSystemPrompt(agent: Agent): string {
  // Somente os seis campos editáveis pelo administrador entram no system prompt.
  return composePrompt(agent);
}

export async function testAgent(agentId: string, prompt: string): Promise<{ text: string; model: string } | { error: string }> {
  const agent = await getAgent(agentId);
  if (!agent) return { error: "Agente não encontrado" };
  const keys = await loadKeys();
  const sys = buildAgentSystemPrompt(agent);
  const model = agent.model && (await import("../ai-models")).isAuthorizedModel(agent.model) ? agent.model : "gemini-3.5-flash-lite";
  const out = await generateAgentReply(keys, sys, [], prompt, model, { keyId: agent.api_key_id, nativeDefaults: true, fallback: false });
  if ("text" in out) await logActivity(agentId, "test", prompt.slice(0, 100));
  return out;
}

/** Seed de personalidades padrão (idempotente). */
export async function ensureDefaultPersonalities(): Promise<void> {
  /* sem personalidades pré-definidas */
}

/** Desativado: o app não cria mais agentes nem personalidades prontas. */
export async function ensureTenAgents(): Promise<number> {
  return 0;
}

/** Prompt completo do agente: somente campos visíveis e editáveis no cadastro. */
export async function agentPrompt(agent: Agent): Promise<string> {
  return buildAgentSystemPrompt(agent);
}

/**
 * Zera a IA: apaga todas as personalidades e agentes, solta as contas vinculadas (as contas continuam)
 * e deixa só o agente padrão "VIPFLIX" vazio. Chaves Gemini e modelos ficam intactos.
 */
export async function resetAi(): Promise<void> {
  const { DEFAULT_AGENT: d } = await import("../default-training");
  const links = await queryAll<{ agent_id: string; session_id: string }>("SELECT agent_id, session_id FROM agent_accounts");
  for (const link of links) {
    await exec("DELETE FROM dm_ai_pending WHERE from_session = ?", link.session_id);
    await exec(
      "UPDATE user_profiles SET last_seen = ?, away = 0, chat_at = NULL WHERE session_id = ?",
      new Date(Date.now() - ONLINE_MS - 1000).toISOString(), link.session_id,
    );
  }
  await exec("DELETE FROM agent_accounts");
  await exec("DELETE FROM app_kv WHERE k LIKE 'rotation_config:%' OR k LIKE 'rotation_state:%'");
  await exec("DELETE FROM personalities");
  await exec("DELETE FROM agents WHERE id <> ?", d.id);
  const now = new Date().toISOString();
  await exec(
    `INSERT INTO agents (id, name, slug, is_ai, personality, personality_id, language, persona, rules, system_instructions, objective, model, behavior_config, status, level, xp, stats, permissions, max_sessions, created_at, updated_at)
     VALUES (?, ?, ?, 1, '', NULL, '', '', '', '', '', ?, '{}', 'active', 1, 0, '{}', '[]', 5, ?, ?)
     ON CONFLICT(id) DO UPDATE SET name = excluded.name, personality = '', personality_id = NULL, language = '', persona = '', rules = '', system_instructions = '', objective = '', model = excluded.model, status = 'active', level = 1, xp = 0, updated_at = excluded.updated_at`,
    d.id, d.name, d.slug, d.model, now, now
  );
  await exec("INSERT INTO app_kv (k, v) VALUES ('support_agent_id', ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v", d.id);
}
