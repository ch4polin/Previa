import { NextRequest, NextResponse } from "next/server";
import { exec } from "@/lib/db";
import { DEVICE_COOKIE, findAccess, getIp, findBySession, readCookie, stateOf } from "@/lib/access";
import { ensureProfile } from "@/lib/profile";

export const dynamic = "force-dynamic";

// Fonte da verdade do tempo: o servidor. Aceita ?sid= (token salvo no localStorage) para
// restaurar o acesso mesmo se o IP ou os cookies mudaram; o tempo NUNCA reinicia.
export async function GET(req: NextRequest) {
  try {
    const sid = req.nextUrl.searchParams.get("sid") || "";
    // Ordem: cookie da sessão > token salvo no aparelho > aparelho/IP
    const row =
      (await findBySession(readCookie(req, "vf_session"))) || (await findBySession(sid)) || (await findAccess(req));
    if (!row) return NextResponse.json({ valid: false, none: true, remainingSeconds: 0 }, { status: 401 });
    const st = stateOf(row);
    await ensureProfile(row.session_id);
    await exec("UPDATE access_ips SET last_activity = ?, ip = ? WHERE ip_hash = ?", new Date().toISOString(), getIp(req), row.ip_hash);
    const res = NextResponse.json({
      valid: st.allowed,
      expired: !st.allowed,
      sessionId: st.sessionId,
      remainingSeconds: st.remaining,
      permanent: st.permanent,
      plan: st.plan,
    });
    {
      // Renova os cookies a cada visita (sessão persistente)
      let dev = row.device_id || readCookie(req, DEVICE_COOKIE);
      if (!dev) {
        dev = crypto.randomUUID();
        await exec("UPDATE access_ips SET device_id = ? WHERE ip_hash = ?", dev, row.ip_hash);
      }
      const base = { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax" as const, path: "/" };
      res.cookies.set(DEVICE_COOKIE, dev, { ...base, maxAge: 60 * 60 * 24 * 365 });
      res.cookies.set("vf_session", row.session_id, { ...base, maxAge: 60 * 60 * 24 * 365 });
    }
    return res;
  } catch {
    return NextResponse.json({ valid: false, error: "db_unavailable", remainingSeconds: 0 }, { status: 503 });
  }
}
