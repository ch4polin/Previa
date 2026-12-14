import { NextResponse } from "next/server";
import { findAccess } from "@/lib/access";
import { writeLogs, type LogEvent } from "@/lib/applog";
import { queryFirst } from "@/lib/db";

export const dynamic = "force-dynamic";

// Coletor de eventos do cliente (cliques, navegação, erros, chamadas de API). Aceita até 40 por lote.
export async function POST(req: Request) {
  try {
    const body = (await req.json().catch(() => null)) as { events?: LogEvent[] } | null;
    const events = Array.isArray(body?.events) ? body!.events.slice(0, 40) : [];
    if (!events.length) return NextResponse.json({ ok: true, n: 0 });
    const a = await findAccess(req).catch(() => null);
    const session = a?.session_id ? a.session_id.slice(0, 8) : "anon";
    // Freio simples: no máx. 3000 eventos por minuto por sessão.
    const recent = await queryFirst<{ n: number }>("SELECT COUNT(*) AS n FROM app_logs WHERE session = ? AND ts > ?", session, new Date(Date.now() - 60000).toISOString()).catch(() => null);
    if ((recent?.n ?? 0) > 3000) return NextResponse.json({ ok: false, error: "limite" }, { status: 429 });
    const n = await writeLogs(events.map((e) => ({ ...e, source: "client" as const, session })));
    return NextResponse.json({ ok: true, n });
  } catch {
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}
