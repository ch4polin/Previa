import { exec, execChanges, getDB, queryAll, queryFirst } from "../db";
import { ONLINE_MS } from "../roles";

export type RotationConfig = {
  enabled: boolean;
  disconnect_count: number;
  online_min: number;
  disconnect_gap_sec: number;
  offline_min: number;
  connect_count: number;
  connect_gap_sec: number;
  jitter_pct: number;
  max_online: number;
  start_online: number;
};

export const DEFAULT_ROTATION: RotationConfig = {
  enabled: false,
  disconnect_count: 3,
  online_min: 30,
  disconnect_gap_sec: 45,
  offline_min: 20,
  connect_count: 3,
  connect_gap_sec: 45,
  jitter_pct: 20,
  max_online: 0,
  start_online: 0,
};

const KV_CFG = (agentId: string) => `rotation_config:${agentId}`;
const KV_STATE = (agentId: string) => `rotation_state:${agentId}`;
const KV_TICK = "rotation_tick";
const KV_LOCK = "rotation_tick_lock_until";
const kvGet = async (k: string) => (await queryFirst<{ v: string }>("SELECT v FROM app_kv WHERE k = ?", k))?.v ?? null;
const kvSet = (k: string, v: string) => exec("INSERT INTO app_kv (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v", k, v);
const num = (v: unknown, d: number, min: number, max: number) => {
  if (v === null || v === undefined || v === "") return d;
  const n = Number(v);
  return Math.min(max, Math.max(min, Number.isFinite(n) ? n : d));
};
const setOffline = (sid: string) =>
  exec("UPDATE user_profiles SET last_seen = ?, away = 0, chat_at = NULL WHERE session_id = ?", new Date(Date.now() - ONLINE_MS - 1000).toISOString(), sid);
const setOnline = (sid: string, at: string, agentId: string) =>
  exec(
    `UPDATE user_profiles SET last_seen = ?, away = 0, chat_at = NULL WHERE session_id = ?
     AND EXISTS (SELECT 1 FROM agent_accounts l JOIN agents g ON g.id = l.agent_id
       WHERE l.session_id = ? AND l.agent_id = ? AND l.auto_reply = 1 AND g.status = 'active'
       AND (l.rotating = 0 OR l.rot_online = 1))`,
    at, sid, sid, agentId,
  );
const jit = (base: number, pct: number) => base * (1 + ((Math.random() * 2 - 1) * pct) / 100);

type QueueItem = { sid: string; at: number };
type Queue = QueueItem[];
type RotationState = { disc: Queue; conn: Queue };

async function readState(agentId: string): Promise<RotationState> {
  const raw = JSON.parse((await kvGet(KV_STATE(agentId))) || "{}");
  if (!raw || typeof raw !== "object") throw new Error(`Estado de rotação inválido para o agente ${agentId}`);
  const queue = (value: unknown, key: string): Queue => {
    if (value === undefined) return [];
    if (!Array.isArray(value) || value.some((x) => !x || typeof x.sid !== "string" || !Number.isFinite(x.at))) {
      throw new Error(`Fila ${key} inválida para o agente ${agentId}`);
    }
    return value as Queue;
  };
  return { disc: queue(raw.disc, "disc"), conn: queue(raw.conn, "conn") };
}

export async function getRotationConfig(agentId: string): Promise<RotationConfig> {
  let raw: Partial<RotationConfig> = {};
  const stored = await kvGet(KV_CFG(agentId));
  if (stored) {
    try {
      const parsed = JSON.parse(stored);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("Formato inválido");
      raw = parsed;
    } catch {
      throw new Error(`Configuração de rotação inválida para o agente ${agentId}`);
    }
  }
  const d = DEFAULT_ROTATION;
  return {
    enabled: !!raw.enabled,
    disconnect_count: Math.floor(num(raw.disconnect_count, d.disconnect_count, 1, 50)),
    online_min: num(raw.online_min, d.online_min, 1, 1440),
    disconnect_gap_sec: Math.floor(num(raw.disconnect_gap_sec, d.disconnect_gap_sec, 0, 3600)),
    offline_min: num(raw.offline_min, d.offline_min, 1, 1440),
    connect_count: Math.floor(num(raw.connect_count, d.connect_count, 1, 50)),
    connect_gap_sec: Math.floor(num(raw.connect_gap_sec, d.connect_gap_sec, 0, 3600)),
    jitter_pct: Math.floor(num(raw.jitter_pct, d.jitter_pct, 0, 90)),
    max_online: Math.floor(num(raw.max_online, d.max_online, 0, 100000)),
    start_online: Math.floor(num(raw.start_online, d.start_online, 0, 100000)),
  };
}

export async function saveRotationConfig(agentId: string, input: Partial<RotationConfig>): Promise<RotationConfig> {
  if (!(await queryFirst("SELECT 1 FROM agents WHERE id = ?", agentId))) throw new Error("Agente não encontrado");
  const cur = await getRotationConfig(agentId);
  const next = { ...cur, ...input };
  await kvSet(KV_CFG(agentId), JSON.stringify(next));
  return getRotationConfig(agentId);
}

const onlineCount = async (agentId: string) => Number((await queryFirst<{ n: number }>(
  `SELECT COUNT(*) AS n FROM agent_accounts l JOIN agents g ON g.id = l.agent_id
   WHERE l.rotating = 1 AND l.rot_online = 1 AND l.agent_id = ? AND l.auto_reply = 1 AND g.status = 'active'`, agentId
))?.n ?? 0);

/** Vincula o estado de rotação somente a contas realmente ligadas ao agente. */
export async function markRotating(agentId: string, sids: string[]): Promise<void> {
  const cfg = await getRotationConfig(agentId);
  const now = Date.now();
  const want = cfg.enabled ? (cfg.max_online > 0 ? Math.min(cfg.start_online, cfg.max_online) : cfg.start_online) : Number.MAX_SAFE_INTEGER;
  let slots = cfg.enabled ? Math.max(0, want - (await onlineCount(agentId))) : Number.MAX_SAFE_INTEGER;

  for (const sid of [...new Set(sids)]) {
    const linked = await queryFirst<{ auto_reply: number; status: string }>(
      "SELECT l.auto_reply, g.status FROM agent_accounts l JOIN agents g ON g.id = l.agent_id WHERE l.session_id = ? AND l.agent_id = ?",
      sid, agentId,
    );
    if (!linked) continue;
    const canConnect = linked.auto_reply === 1 && (!cfg.enabled || linked.status === "active");
    const isOnline = canConnect && (!cfg.enabled || slots > 0);
    if (isOnline && cfg.enabled) slots--;
    const next = cfg.enabled
      ? new Date(now + jit((isOnline ? cfg.online_min : cfg.offline_min) * 60000, cfg.jitter_pct)).toISOString()
      : null;
    const changed = await execChanges(
      "UPDATE agent_accounts SET rotating = 1, rot_online = ?, rot_next_at = ? WHERE session_id = ? AND agent_id = ?",
      isOnline ? 1 : 0, next, sid, agentId,
    );
    if (changed > 0) {
      if (isOnline && linked.status === "active") await setOnline(sid, new Date(now).toISOString(), agentId);
      else await setOffline(sid);
    }
  }
}

/** Ativa a rotação somente das contas marcadas como rotativas para esse agente. */
export async function startRotation(agentId: string): Promise<void> {
  const rows = await queryAll<{ session_id: string }>("SELECT session_id FROM agent_accounts WHERE agent_id = ? AND rotating = 1", agentId);
  await exec("UPDATE agent_accounts SET rot_online = 0, rot_next_at = NULL WHERE agent_id = ? AND rotating = 1", agentId);
  for (const row of rows) {
    await exec("DELETE FROM dm_ai_pending WHERE from_session = ?", row.session_id);
    await setOffline(row.session_id);
  }
  await kvSet(KV_STATE(agentId), JSON.stringify({ disc: [], conn: [] }));
  await markRotating(agentId, rows.map((r) => r.session_id));
}

/** Desliga o temporizador: contas com IA ativa voltam ao modo online normal. */
export async function stopRotation(agentId: string): Promise<void> {
  const rows = await queryAll<{ session_id: string; auto_reply: number; rot_online: number; status: string }>(
    "SELECT l.session_id, l.auto_reply, l.rot_online, g.status FROM agent_accounts l JOIN agents g ON g.id = l.agent_id WHERE l.agent_id = ? AND l.rotating = 1",
    agentId,
  );
  await exec(
    "UPDATE agent_accounts SET rot_online = CASE WHEN auto_reply = 1 THEN 1 ELSE 0 END, rot_next_at = NULL WHERE agent_id = ? AND rotating = 1",
    agentId,
  );
  for (const row of rows) {
    const wasUnavailable = row.rot_online !== 1 || row.auto_reply !== 1 || row.status !== "active";
    if (wasUnavailable) await exec("DELETE FROM dm_ai_pending WHERE from_session = ?", row.session_id);
    if (row.auto_reply === 1 && row.status === "active") await setOnline(row.session_id, new Date().toISOString(), agentId);
    else await setOffline(row.session_id);
  }
  await kvSet(KV_STATE(agentId), JSON.stringify({ disc: [], conn: [] }));
}

/** Remove da fila qualquer conta desvinculada, sem tocar em outras contas do agente. */
export async function removeFromRotationQueue(agentId: string, sid: string): Promise<void> {
  const state = await readState(agentId);
  state.disc = state.disc.filter((x) => x.sid !== sid);
  state.conn = state.conn.filter((x) => x.sid !== sid);
  await kvSet(KV_STATE(agentId), JSON.stringify(state));
}

export type RotatingAccount = { session_id: string; name: string; avatar_url: string | null; agent_id: string; rot_online: number; rot_next_at: string | null };

export const listRotating = (agentId: string) =>
  queryAll<RotatingAccount>(
    `SELECT l.session_id, p.name, p.avatar_url, l.agent_id, l.rot_online, l.rot_next_at
     FROM agent_accounts l JOIN user_profiles p ON p.session_id = l.session_id
     WHERE l.rotating = 1 AND l.agent_id = ? ORDER BY l.rot_online DESC, l.rot_next_at`,
    agentId,
  );

/** Executa uma rodada com trava atômica no banco, compartilhada entre instâncias/isolates. */
export async function tickRotation(force = false): Promise<{ disconnected: number; connected: number } | null> {
  const nowMs = Date.now();
  await exec("INSERT OR IGNORE INTO app_kv (k, v) VALUES (?, '0')", KV_TICK);
  await exec("INSERT OR IGNORE INTO app_kv (k, v) VALUES (?, '0')", KV_LOCK);
  const db = await getDB();
  const lockUntil = String(nowMs + 60000);
  const lock = await db.prepare("UPDATE app_kv SET v = ? WHERE k = ? AND CAST(v AS INTEGER) <= ?")
    .bind(lockUntil, KV_LOCK, nowMs).run() as { meta?: { changes?: number } };
  if (lock.meta?.changes !== 1) return null;

  try {
    const lastTick = Number(await kvGet(KV_TICK)) || 0;
    if (!force && nowMs - lastTick < 10000) return null;
    await kvSet(KV_TICK, String(nowMs));
    const agents = await queryAll<{ agent_id: string }>("SELECT DISTINCT agent_id FROM agent_accounts WHERE rotating = 1");
    const out = { disconnected: 0, connected: 0 };
    for (const { agent_id } of agents) {
      const r = await tickAgent(agent_id, nowMs);
      out.disconnected += r.disconnected;
      out.connected += r.connected;
    }
    return out;
  } finally {
    await exec("UPDATE app_kv SET v = '0' WHERE k = ? AND v = ?", KV_LOCK, lockUntil);
  }
}

async function tickAgent(agentId: string, nowMs: number): Promise<{ disconnected: number; connected: number }> {
  const out = { disconnected: 0, connected: 0 };
  const cfg = await getRotationConfig(agentId);
  if (!cfg.enabled) return out;

  const st = await readState(agentId);
  const iso = new Date(nowMs).toISOString();

  if (cfg.max_online > 0) {
    const excess = (await onlineCount(agentId)) - cfg.max_online;
    if (excess > 0) {
      const over = await queryAll<{ session_id: string }>(
        `SELECT l.session_id FROM agent_accounts l JOIN agents g ON g.id = l.agent_id
         WHERE l.rotating = 1 AND l.agent_id = ? AND l.rot_online = 1 AND l.auto_reply = 1 AND g.status = 'active'
         ORDER BY l.rot_next_at DESC LIMIT ?`, agentId, excess,
      );
      for (const row of over) {
        const next = new Date(nowMs + jit(cfg.offline_min * 60000, cfg.jitter_pct)).toISOString();
        const changed = await execChanges("UPDATE agent_accounts SET rot_online = 0, rot_next_at = ? WHERE session_id = ? AND agent_id = ? AND rotating = 1 AND rot_online = 1", next, row.session_id, agentId);
        if (changed > 0) {
          await exec("DELETE FROM dm_ai_pending WHERE from_session = ?", row.session_id);
          await setOffline(row.session_id);
          out.disconnected++;
        }
      }
    }
  }

  const plan = async (online: number, count: number, gapSec: number): Promise<Queue> => {
    const due = await queryAll<{ session_id: string }>(
      `SELECT l.session_id FROM agent_accounts l JOIN agents g ON g.id = l.agent_id
       WHERE l.rotating = 1 AND l.agent_id = ? AND l.rot_online = ? AND l.auto_reply = 1 AND g.status = 'active'
       AND (l.rot_next_at IS NULL OR l.rot_next_at <= ?) ORDER BY l.rot_next_at LIMIT ?`,
      agentId, online, iso, count,
    );
    let at = nowMs;
    return due.map((row, i) => {
      if (i > 0) at += jit(gapSec * 1000, cfg.jitter_pct);
      return { sid: row.session_id, at };
    });
  };
  if (!st.disc.length) st.disc = await plan(1, cfg.disconnect_count, cfg.disconnect_gap_sec);
  if (!st.conn.length) st.conn = await plan(0, cfg.connect_count, cfg.connect_gap_sec);

  const pendingDisc: Queue = [];
  for (const item of st.disc) {
    if (item.at > nowMs) { pendingDisc.push(item); continue; }
    const current = await queryFirst(
      "SELECT 1 FROM agent_accounts WHERE session_id = ? AND agent_id = ? AND rotating = 1 AND rot_online = 1",
      item.sid, agentId,
    );
    if (!current) continue;
    const next = new Date(nowMs + jit(cfg.offline_min * 60000, cfg.jitter_pct)).toISOString();
    const changed = await execChanges("UPDATE agent_accounts SET rot_online = 0, rot_next_at = ? WHERE session_id = ? AND agent_id = ? AND rotating = 1 AND rot_online = 1", next, item.sid, agentId);
    if (changed > 0) {
      await exec("DELETE FROM dm_ai_pending WHERE from_session = ?", item.sid);
      await setOffline(item.sid);
      out.disconnected++;
    }
  }
  st.disc = pendingDisc;

  let room = cfg.max_online > 0 ? cfg.max_online - (await onlineCount(agentId)) : Infinity;
  const pendingConn: Queue = [];
  for (const item of st.conn) {
    if (item.at > nowMs) { pendingConn.push(item); continue; }
    const current = await queryFirst(
      `SELECT 1 FROM agent_accounts l JOIN agents g ON g.id = l.agent_id
       WHERE l.session_id = ? AND l.agent_id = ? AND l.rotating = 1 AND l.rot_online = 0 AND l.auto_reply = 1 AND g.status = 'active'`,
      item.sid, agentId,
    );
    if (!current) continue;
    if (room <= 0) {
      pendingConn.push({ sid: item.sid, at: nowMs + 10000 });
      continue;
    }
    const next = new Date(nowMs + jit(cfg.online_min * 60000, cfg.jitter_pct)).toISOString();
    const changed = await execChanges("UPDATE agent_accounts SET rot_online = 1, rot_next_at = ? WHERE session_id = ? AND agent_id = ? AND rotating = 1 AND rot_online = 0 AND auto_reply = 1", next, item.sid, agentId);
    if (changed > 0) {
      room--;
      await setOnline(item.sid, iso, agentId);
      out.connected++;
    }
  }
  st.conn = pendingConn;
  await kvSet(KV_STATE(agentId), JSON.stringify(st));
  return out;
}
