import { exec } from "@/lib/db";

/** Todo token tem um perfil. Vira "member" quando paga ou conclui o checklist. */
export async function ensureProfile(sessionId: string): Promise<void> {
  await exec(
    "INSERT OR IGNORE INTO user_profiles (session_id, name, role, created_at) VALUES (?, ?, 'visitor', ?)",
    sessionId,
    "Visitante " + sessionId.slice(0, 4).toUpperCase(),
    new Date().toISOString()
  );
}

export async function promote(sessionId: string | null | undefined, source: "paid" | "free"): Promise<void> {
  if (!sessionId) return;
  await ensureProfile(sessionId);
  await exec(
    "UPDATE user_profiles SET role = 'member', source = ?, promoted_at = COALESCE(promoted_at, ?) WHERE session_id = ? AND role = 'visitor'",
    source,
    new Date().toISOString(),
    sessionId
  );
}
