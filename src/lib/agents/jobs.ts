import { exec, queryFirst, getDB } from "../db";

export type AgentJob = {
  id: string;
  agent_id: string | null;
  type: string;
  payload: string;
  status: string;
  attempts: number;
  max_attempts: number;
  run_after: string | null;
  locked_at: string | null;
  locked_by: string | null;
  last_error: string | null;
  created_at: string;
  updated_at: string;
};

export async function enqueueJob(type: string, payload: Record<string, unknown> = {}, agentId?: string, runAfter?: string) {
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  await exec(
    `INSERT INTO agent_jobs (id, agent_id, type, payload, status, attempts, max_attempts, run_after, created_at, updated_at)
     VALUES (?, ?, ?, ?, 'pending', 0, 3, ?, ?, ?)`,
    id,
    agentId || null,
    type,
    JSON.stringify(payload),
    runAfter || now,
    now,
    now
  );
  return id;
}

/** Reserva até N jobs pendentes (update condicional = reserva exclusiva). */
export async function claimJobs(limit = 5, workerId = "worker"): Promise<AgentJob[]> {
  const db = await getDB();
  const now = new Date().toISOString();
  const pending = await db
    .prepare(
      `SELECT * FROM agent_jobs
       WHERE status = 'pending' AND (run_after IS NULL OR run_after <= ?)
       ORDER BY created_at ASC LIMIT ?`
    )
    .bind(now, limit)
    .all<AgentJob>();
  const rows = pending.results ?? [];
  const claimed: AgentJob[] = [];
  for (const j of rows) {
    await exec(
      `UPDATE agent_jobs SET status = 'running', locked_at = ?, locked_by = ?, attempts = attempts + 1, updated_at = ? WHERE id = ? AND status = 'pending'`,
      now,
      workerId,
      now,
      j.id
    );
    const fresh = await queryFirst<AgentJob>("SELECT * FROM agent_jobs WHERE id = ? AND status = 'running'", j.id);
    if (fresh) claimed.push(fresh);
  }
  return claimed;
}

export async function completeJob(id: string, ok: boolean, error?: string) {
  const now = new Date().toISOString();
  if (ok) {
    await exec(`UPDATE agent_jobs SET status = 'done', updated_at = ?, last_error = NULL WHERE id = ?`, now, id);
  } else {
    const j = await queryFirst<AgentJob>("SELECT * FROM agent_jobs WHERE id = ?", id);
    if (j && j.attempts >= j.max_attempts) {
      await exec(`UPDATE agent_jobs SET status = 'failed', last_error = ?, updated_at = ? WHERE id = ?`, (error || "fail").slice(0, 300), now, id);
    } else {
      const retryAt = new Date(Date.now() + 60_000 * (j?.attempts || 1)).toISOString();
      await exec(
        `UPDATE agent_jobs SET status = 'pending', run_after = ?, last_error = ?, locked_at = NULL, locked_by = NULL, updated_at = ? WHERE id = ?`,
        retryAt,
        (error || "fail").slice(0, 300),
        now,
        id
      );
    }
  }
}

export async function listJobs(limit = 50): Promise<AgentJob[]> {
  const db = await getDB();
  const r = await db.prepare("SELECT * FROM agent_jobs ORDER BY created_at DESC LIMIT ?").bind(limit).all<AgentJob>();
  return r.results ?? [];
}

type HandlerResult = { ok: true; detail?: string } | { ok: false; error: string };

/** Handlers reais — tarefa desconhecida NÃO é marcada como concluída. */
async function runHandler(job: AgentJob): Promise<HandlerResult> {
  let payload: Record<string, unknown> = {};
  try {
    payload = job.payload ? JSON.parse(job.payload) : {};
  } catch {
    payload = {};
  }

  switch (job.type) {
    case "ping":
    case "noop":
      return { ok: true, detail: `pong:${job.type}` };

    case "log_activity": {
      if (!job.agent_id) return { ok: false, error: "agent_id required" };
      const { logActivity } = await import("./index");
      await logActivity(job.agent_id, String(payload.kind || "job"), String(payload.detail || "log_activity"));
      return { ok: true };
    }

    case "rotate_sessions": {
      const { rotateAgents } = await import("./sessions");
      const r = await rotateAgents();
      return { ok: true, detail: JSON.stringify(r) };
    }

    case "seed_agents": {
      const { ensureTenAgents } = await import("./index");
      const r = await ensureTenAgents();
      return { ok: true, detail: `seeded=${r}` };
    }

    default:
      return { ok: false, error: `unknown job type: ${job.type}` };
  }
}

/** Processa fila: só marca done após handler real bem-sucedido. */
export async function processJobs(limit = 8, workerId = "cron"): Promise<{ id: string; type: string; ok: boolean; error?: string }[]> {
  const claimed = await claimJobs(limit, workerId);
  const results: { id: string; type: string; ok: boolean; error?: string }[] = [];
  for (const j of claimed) {
    try {
      const out = await runHandler(j);
      if (out.ok) {
        await completeJob(j.id, true);
        results.push({ id: j.id, type: j.type, ok: true });
      } else {
        await completeJob(j.id, false, out.error);
        results.push({ id: j.id, type: j.type, ok: false, error: out.error });
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      await completeJob(j.id, false, msg);
      results.push({ id: j.id, type: j.type, ok: false, error: msg });
    }
  }
  return results;
}
