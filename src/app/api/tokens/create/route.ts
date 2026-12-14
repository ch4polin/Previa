import { NextRequest, NextResponse } from "next/server";
import { DEVICE_COOKIE, ensureAccess, findBySession, readCookie, stateOf } from "@/lib/access";

export const dynamic = "force-dynamic";

// Inicia (ou retoma) o acesso do visitante. O teste de 5 minutos é concedido uma única vez
// por IP/aparelho: reabrir o site continua a mesma contagem, nunca reinicia.
export async function POST(req: NextRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const sid = typeof body?.sid === "string" ? body.sid : "";
    // Token já gerado neste aparelho: reutiliza (nunca cria um segundo teste)
    const known = sid ? await findBySession(sid) : null;
    const dev = readCookie(req, DEVICE_COOKIE) || known?.device_id || crypto.randomUUID();
    const row = known || (await ensureAccess(req, dev));
    const st = stateOf(row);
    const res = NextResponse.json({
      success: true,
      sessionId: row.session_id,
      locked: !st.allowed,
      remainingSeconds: st.remaining,
      permanent: st.permanent,
    });
    const base = { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax" as const, path: "/" };
    res.cookies.set(DEVICE_COOKIE, row.device_id || dev, { ...base, maxAge: 60 * 60 * 24 * 365 });
    res.cookies.set("vf_session", row.session_id, { ...base, maxAge: 60 * 60 * 24 * 365 });
    return res;
  } catch (error) {
    console.error(error);
    return NextResponse.json({ error: "Falha ao gerar credencial temporária" }, { status: 500 });
  }
}
