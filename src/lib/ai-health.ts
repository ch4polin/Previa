/**
 * Saúde das API keys Gemini — slots persistidos em D1 (gemini_slots).
 * Adaptado do conceito WLC para a arquitetura D1 do VIPFlix.
 */
import { exec, queryFirst, getDB } from "./db";
import { GEMINI_MODELS } from "./ai-models";

export type SlotStatus = "ok" | "waiting" | "stabilizing" | "invalid";
export type FailKind = "invalid" | "quota" | "overload" | "timeout" | "gone" | "other";

export type Slot = {
  id: string;
  key_hash: string;
  status: SlotStatus;
  model_idx: number;
  fails: number;
  ok_streak: number;
  next_probe_at: number;
  last_error?: string | null;
  last_kind?: string | null;
  last_ok_at?: number | null;
  last_check_at?: number | null;
  last_ms?: number | null;
  uses: number;
  updated_at: number;
};

export const STABLE_OKS = 3;

export function slotId(apiKey: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < apiKey.length; i++) {
    h ^= apiKey.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}

export function classify(msg: string): FailKind {
  const m = String(msg || "").toLowerCase();
  if (/403|401|api key not valid|api_key_invalid|permission|dormant|expired/.test(m)) return "invalid";
  if (/404|not found|no longer|not supported for generatecontent/.test(m)) return "gone";
  if (/429|quota|rate.?limit|resource.?exhausted|too many requests/.test(m)) return "quota";
  if (/timeout/.test(m)) return "timeout";
  if (/503|500|overload|high demand|unavailable|experiencing|internal error/.test(m)) return "overload";
  return "other";
}

export function backoffMs(kind: FailKind, fails: number): number {
  const base = kind === "invalid" ? 10 * 60_000 : kind === "quota" ? 60_000 : 30_000;
  return Math.min(base * Math.pow(2, Math.max(0, Math.min(fails, 4) - 1)), 15 * 60_000);
}

export async function loadSlot(id: string): Promise<Slot | null> {
  return queryFirst<Slot>("SELECT * FROM gemini_slots WHERE id = ?", id);
}

export async function upsertSlot(s: Partial<Slot> & { id: string; key_hash: string }): Promise<void> {
  const now = Date.now();
  await exec(
    `INSERT INTO gemini_slots (id, key_hash, status, model_idx, fails, ok_streak, next_probe_at, last_error, last_kind, last_ok_at, last_check_at, last_ms, uses, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       status=excluded.status, model_idx=excluded.model_idx, fails=excluded.fails, ok_streak=excluded.ok_streak,
       next_probe_at=excluded.next_probe_at, last_error=excluded.last_error, last_kind=excluded.last_kind,
       last_ok_at=excluded.last_ok_at, last_check_at=excluded.last_check_at, last_ms=excluded.last_ms,
       uses=excluded.uses, updated_at=excluded.updated_at`,
    s.id,
    s.key_hash,
    s.status ?? "ok",
    s.model_idx ?? 0,
    s.fails ?? 0,
    s.ok_streak ?? 0,
    s.next_probe_at ?? 0,
    s.last_error ?? null,
    s.last_kind ?? null,
    s.last_ok_at ?? null,
    s.last_check_at ?? null,
    s.last_ms ?? null,
    s.uses ?? 0,
    now
  );
}

export async function markSuccess(id: string, keyHash: string, ms: number, modelIdx: number): Promise<void> {
  const cur = await loadSlot(id);
  const okStreak = (cur?.ok_streak ?? 0) + 1;
  const status: SlotStatus = okStreak >= STABLE_OKS || !cur || cur.status === "ok" ? "ok" : "stabilizing";
  await upsertSlot({
    id,
    key_hash: keyHash,
    status,
    model_idx: modelIdx,
    fails: 0,
    ok_streak: okStreak,
    next_probe_at: 0,
    last_ok_at: Date.now(),
    last_check_at: Date.now(),
    last_ms: ms,
    uses: (cur?.uses ?? 0) + 1,
  });
}

export async function markFailure(id: string, keyHash: string, err: string, modelIdx: number): Promise<void> {
  const kind = classify(err);
  const cur = await loadSlot(id);
  const fails = (cur?.fails ?? 0) + 1;
  const status: SlotStatus = kind === "invalid" ? "invalid" : "waiting";
  await upsertSlot({
    id,
    key_hash: keyHash,
    status,
    model_idx: modelIdx,
    fails,
    ok_streak: 0,
    next_probe_at: Date.now() + backoffMs(kind, fails),
    last_error: String(err).slice(0, 300),
    last_kind: kind,
    last_check_at: Date.now(),
    uses: cur?.uses ?? 0,
  });
}

/** Lista slots prontos (ok) ordenados por menos usos. */
export async function listReadySlots(): Promise<Slot[]> {
  const db = await getDB();
  const rows = await db.prepare("SELECT * FROM gemini_slots WHERE status = 'ok' ORDER BY uses ASC, last_ok_at DESC").all<Slot>();
  return rows.results ?? [];
}

export async function listAllSlots(): Promise<Slot[]> {
  const db = await getDB();
  const rows = await db.prepare("SELECT * FROM gemini_slots ORDER BY status, uses").all<Slot>();
  return rows.results ?? [];
}
