import { exec, queryFirst, getDB } from "../db";

export type Personality = {
  id: string;
  name: string;
  description: string;
  tone: string;
  language_style: string;
  rules: string;
  system_snippet: string;
  is_active: number;
  created_at: string;
  updated_at: string;
};

export async function listPersonalities(activeOnly = false): Promise<Personality[]> {
  const db = await getDB();
  const sql = activeOnly
    ? "SELECT * FROM personalities WHERE is_active = 1 ORDER BY name"
    : "SELECT * FROM personalities ORDER BY name";
  const r = await db.prepare(sql).all<Personality>();
  return r.results ?? [];
}

export async function getPersonality(id: string): Promise<Personality | null> {
  return queryFirst<Personality>("SELECT * FROM personalities WHERE id = ?", id);
}

export async function createPersonality(data: Partial<Personality> & { name: string }): Promise<Personality> {
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  await exec(
    `INSERT INTO personalities (id, name, description, tone, language_style, rules, system_snippet, is_active, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    id,
    data.name,
    data.description || "",
    data.tone || "",
    data.language_style || "",
    data.rules || "",
    data.system_snippet || "",
    data.is_active === 0 ? 0 : 1,
    now,
    now
  );
  const p = await getPersonality(id);
  if (!p) throw new Error("create personality failed");
  return p;
}

export async function updatePersonality(id: string, data: Partial<Personality>): Promise<boolean> {
  const fields: string[] = [];
  const vals: unknown[] = [];
  for (const k of ["name", "description", "tone", "language_style", "rules", "system_snippet", "is_active"] as const) {
    if (data[k] !== undefined) {
      fields.push(`${k} = ?`);
      vals.push(data[k]);
    }
  }
  if (!fields.length) return false;
  fields.push("updated_at = ?");
  vals.push(new Date().toISOString());
  vals.push(id);
  await exec(`UPDATE personalities SET ${fields.join(", ")} WHERE id = ?`, ...vals);
  return true;
}

export async function deletePersonality(id: string): Promise<void> {
  await exec("DELETE FROM personalities WHERE id = ?", id);
}

/** Monta trecho de system prompt a partir da personalidade. */
export function personalityToPrompt(p: Personality): string {
  const parts = [
    p.system_snippet?.trim(),
    p.tone ? `Tom: ${p.tone}` : "",
    p.language_style ? `Estilo de linguagem: ${p.language_style}` : "",
    p.rules ? `Regras: ${p.rules}` : "",
  ].filter(Boolean);
  return parts.join("\n");
}
