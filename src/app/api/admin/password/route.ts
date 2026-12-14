import { NextResponse } from "next/server";
import { assertAdmin } from "@/lib/auth";
import { exec, queryFirst } from "@/lib/db";
import { hashPassword, validatePassword } from "@/lib/password";
import { ensureProfile } from "@/lib/profile";

export const dynamic = "force-dynamic";

// Recuperação via chat: o suporte confere o token da conversa e define uma senha provisória,
// que é enviada ao usuário na própria conversa.
export async function POST(req: Request) {
  if (!(await assertAdmin(req))) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const b = await req.json().catch(() => ({}));
  const sid = String(b.sid || "");
  if (!sid) return NextResponse.json({ error: "sid obrigatório" }, { status: 400 });
  const exists = await queryFirst("SELECT session_id FROM access_ips WHERE session_id = ?", sid);
  if (!exists) return NextResponse.json({ error: "Token não encontrado" }, { status: 404 });
  await ensureProfile(sid);
  let temp = typeof b.password === "string" ? b.password : "";
  if (!temp) {
    const abc = "abcdefghjkmnpqrstuvwxyz";
    const r = crypto.getRandomValues(new Uint8Array(8));
    temp = Array.from(r.slice(0, 5), (x) => abc[x % abc.length]).join("") + Array.from(r.slice(5), (x) => String(x % 10)).join("");
  }
  const bad = validatePassword(temp);
  if (bad) return NextResponse.json({ error: bad }, { status: 400 });
  const h = await hashPassword(temp);
  await exec("UPDATE user_profiles SET pass_hash = ?, pass_salt = ? WHERE session_id = ?", h.hash, h.salt, sid);
  await exec(
    "INSERT INTO chat_messages (id, session_id, sender, text, created_at) VALUES (?, ?, 'admin', ?, ?)",
    crypto.randomUUID(),
    sid,
    `Senha provisória: ${temp}\nEntre com seu usuário e essa senha e depois troque no seu perfil.`,
    new Date().toISOString()
  );
  return NextResponse.json({ ok: true, password: temp });
}
