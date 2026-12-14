import { NextResponse } from "next/server";
import { exec, queryFirst } from "@/lib/db";
import { DEVICE_COOKIE, ipHashOf, readCookie } from "@/lib/access";
import { verifyPassword } from "@/lib/password";
import { cleanUsername, usernameKey } from "@/lib/username";

export const dynamic = "force-dynamic";

const MAX_TRIES = 8;
const WINDOW_MS = 10 * 60 * 1000;

// Entrar em outro aparelho com usuário + senha, ou apenas com token (quando senha foi revogada).
export async function POST(req: Request) {
  const ip = await ipHashOf(req);
  const now = Date.now();
  const t = await queryFirst<{ n: number; since: number }>("SELECT n, since FROM login_throttle WHERE ip_hash = ?", ip);
  if (t && now - t.since < WINDOW_MS && t.n >= MAX_TRIES) {
    return NextResponse.json({ error: "Muitas tentativas. Aguarde alguns minutos ou fale com o suporte pelo chat." }, { status: 429 });
  }
  const b = await req.json().catch(() => ({}));
  const token = typeof b.token === "string" ? b.token.trim() : "";
  const name = cleanUsername(b.name);
  const password = typeof b.password === "string" ? b.password.slice(0, 128) : "";

  // Login só com token (sessão existente; usado após revogação de senha)
  if (token && !name) {
    const row = await queryFirst<{ session_id: string; pass_hash: string | null }>(
      "SELECT session_id, pass_hash FROM user_profiles WHERE session_id = ?",
      token
    );
    const acc = row
      ? row
      : await queryFirst<{ session_id: string }>("SELECT session_id FROM access_ips WHERE session_id = ?", token);
    if (!acc) {
      if (t && now - t.since < WINDOW_MS) await exec("UPDATE login_throttle SET n = n + 1 WHERE ip_hash = ?", ip);
      else await exec("INSERT OR REPLACE INTO login_throttle (ip_hash, n, since) VALUES (?, 1, ?)", ip, now);
      return NextResponse.json({ error: "Token inválido" }, { status: 401 });
    }
    // Se ainda tem senha, exige que informe a senha junto
    if (row?.pass_hash && !password) {
      return NextResponse.json({ error: "Esta conta tem senha. Informe usuário e senha, ou token + senha." }, { status: 401 });
    }
    if (row?.pass_hash && password) {
      const full = await queryFirst<{ pass_hash: string | null; pass_salt: string | null }>(
        "SELECT pass_hash, pass_salt FROM user_profiles WHERE session_id = ?",
        token
      );
      const ok = await verifyPassword(password, full?.pass_salt ?? "00", full?.pass_hash ?? "00");
      if (!ok) {
        if (t && now - t.since < WINDOW_MS) await exec("UPDATE login_throttle SET n = n + 1 WHERE ip_hash = ?", ip);
        else await exec("INSERT OR REPLACE INTO login_throttle (ip_hash, n, since) VALUES (?, 1, ?)", ip, now);
        return NextResponse.json({ error: "Senha incorreta" }, { status: 401 });
      }
    }
    await exec("DELETE FROM login_throttle WHERE ip_hash = ?", ip);
    const sid = (acc as { session_id: string }).session_id;
    const res = NextResponse.json({ ok: true, sessionId: sid, needsPassword: !row?.pass_hash });
    const base = { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax" as const, path: "/", maxAge: 60 * 60 * 24 * 365 };
    res.cookies.set("vf_session", sid, base);
    if (!readCookie(req, DEVICE_COOKIE)) res.cookies.set(DEVICE_COOKIE, crypto.randomUUID(), base);
    return res;
  }

  const row = name && password
    ? await queryFirst<{ session_id: string; pass_hash: string | null; pass_salt: string | null }>(
        "SELECT session_id, pass_hash, pass_salt FROM user_profiles WHERE name_key = ?",
        usernameKey(name)
      )
    : null;
  // Sempre calcula o hash (mesmo sem usuário) para não revelar se o nome existe pelo tempo de resposta
  const ok = await verifyPassword(password, row?.pass_salt ?? "00", row?.pass_hash ?? "00");
  if (!row || !ok) {
    if (t && now - t.since < WINDOW_MS) await exec("UPDATE login_throttle SET n = n + 1 WHERE ip_hash = ?", ip);
    else await exec("INSERT OR REPLACE INTO login_throttle (ip_hash, n, since) VALUES (?, 1, ?)", ip, now);
    return NextResponse.json({ error: "Usuário ou senha incorretos" }, { status: 401 });
  }
  await exec("DELETE FROM login_throttle WHERE ip_hash = ?", ip);
  const res = NextResponse.json({ ok: true, sessionId: row.session_id });
  const base = { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax" as const, path: "/", maxAge: 60 * 60 * 24 * 365 };
  res.cookies.set("vf_session", row.session_id, base);
  if (!readCookie(req, DEVICE_COOKIE)) res.cookies.set(DEVICE_COOKIE, crypto.randomUUID(), base);
  return res;
}
