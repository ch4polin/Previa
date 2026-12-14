import { exec, queryFirst, getDB } from "../db";
import { syncAgentAccountPresence } from "./index";

export type AgentSession = {
  id: string;
  agent_id: string;
  label: string | null;
  status: string;
  context: string;
  last_message_at: string | null;
  error_count: number;
  created_at: string;
  updated_at: string;
};

const ACTIVE_MIN = 5;
const ACTIVE_MAX = 10;
const REPLACE_PER_CYCLE = 2;

export async function listSessions(agentId?: string): Promise<AgentSession[]> {
  const db = await getDB();
  if (agentId) {
    const r = await db.prepare("SELECT * FROM agent_sessions WHERE agent_id = ? ORDER BY updated_at DESC").bind(agentId).all<AgentSession>();
    return r.results ?? [];
  }
  const r = await db.prepare("SELECT * FROM agent_sessions ORDER BY updated_at DESC LIMIT 100").all<AgentSession>();
  return r.results ?? [];
}

export async function createSession(agentId: string, label?: string): Promise<AgentSession> {
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  await exec(
    `INSERT INTO agent_sessions (id, agent_id, label, status, context, created_at, updated_at) VALUES (?, ?, ?, 'idle', '{}', ?, ?)`,
    id,
    agentId,
    label || null,
    now,
    now
  );
  const s = await queryFirst<AgentSession>("SELECT * FROM agent_sessions WHERE id = ?", id);
  if (!s) throw new Error("session create failed");
  return s;
}

export async function setSessionStatus(id: string, status: string) {
  await exec(`UPDATE agent_sessions SET status = ?, updated_at = datetime('now') WHERE id = ?`, status, id);
}

export async function canOpenSession(_agentId: string): Promise<boolean> {
  return true;
}

export async function rotateSessions(agentId: string, keep = 1) {
  const db = await getDB();
  const r = await db
    .prepare("SELECT id FROM agent_sessions WHERE agent_id = ? AND status = 'active' ORDER BY last_message_at DESC, updated_at DESC")
    .bind(agentId)
    .all<{ id: string }>();
  const ids = (r.results ?? []).map((x) => x.id);
  for (const id of ids.slice(keep)) {
    await setSessionStatus(id, "rotating");
  }
}

/**
 * Rotação global: desativa até REPLACE_PER_CYCLE agentes ativos
 * e ativa o mesmo número de agentes elegíveis (status paused/idle/available).
 */
export async function rotateAgents(): Promise<{
  deactivated: string[];
  activated: string[];
  activeCount: number;
}> {
  const db = await getDB();
  const active = await db
    .prepare("SELECT id, name, last_activity FROM agents WHERE status = 'active' ORDER BY last_activity ASC NULLS FIRST, updated_at ASC")
    .all<{ id: string; name: string }>();
  const activeRows = active.results ?? [];

  const candidates = await db
    .prepare("SELECT id, name FROM agents WHERE status IN ('paused', 'idle', 'available') ORDER BY updated_at ASC LIMIT 20")
    .all<{ id: string; name: string }>();
  const candidateRows = candidates.results ?? [];

  const toReplace = Math.min(REPLACE_PER_CYCLE, activeRows.length, candidateRows.length);
  // Garante mínimo de ativos: só rotaciona se sobrar >= ACTIVE_MIN
  const after = activeRows.length - toReplace + toReplace;
  if (activeRows.length - toReplace + Math.min(toReplace, candidateRows.length) < ACTIVE_MIN && activeRows.length >= ACTIVE_MIN) {
    // ainda assim tenta manter o pool
  }

  const deactivated: string[] = [];
  const activated: string[] = [];

  for (let i = 0; i < toReplace; i++) {
    const out = activeRows[i];
    const inn = candidateRows[i];
    if (!out || !inn) break;
    await exec("UPDATE agents SET status = 'paused', updated_at = datetime('now') WHERE id = ?", out.id);
    await syncAgentAccountPresence(out.id, false);
    await exec(
      "UPDATE agent_sessions SET status = 'rotating', updated_at = datetime('now') WHERE agent_id = ? AND status = 'active'",
      out.id
    );
    await exec("UPDATE agents SET status = 'active', updated_at = datetime('now'), last_activity = datetime('now') WHERE id = ?", inn.id);
    await syncAgentAccountPresence(inn.id, true);
    deactivated.push(out.id);
    activated.push(inn.id);
  }

  // Se há menos ativos que o mínimo e existem candidatos, ativa até ACTIVE_MIN
  const countRow = await queryFirst<{ n: number }>("SELECT COUNT(*) as n FROM agents WHERE status = 'active'");
  let activeCount = countRow?.n ?? 0;
  if (activeCount < ACTIVE_MIN) {
    const need = Math.min(ACTIVE_MIN - activeCount, ACTIVE_MAX - activeCount);
    const more = await db
      .prepare("SELECT id FROM agents WHERE status IN ('paused', 'idle', 'available') ORDER BY updated_at ASC LIMIT ?")
      .bind(need)
      .all<{ id: string }>();
    for (const a of more.results ?? []) {
      await exec("UPDATE agents SET status = 'active', updated_at = datetime('now') WHERE id = ?", a.id);
      await syncAgentAccountPresence(a.id, true);
      activated.push(a.id);
      activeCount++;
    }
  }

  await exec(
    "INSERT INTO agent_activity (id, agent_id, session_id, kind, detail) VALUES (?, NULL, NULL, 'rotation', ?)",
    crypto.randomUUID(),
    JSON.stringify({ deactivated, activated, activeCount, at: new Date().toISOString() })
  ).catch(() => {});

  return { deactivated, activated, activeCount };
}
