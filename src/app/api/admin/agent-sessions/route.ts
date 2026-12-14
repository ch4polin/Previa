import { NextResponse } from "next/server";
import { assertAdmin } from "@/lib/auth";
import { listSessions, createSession, setSessionStatus, canOpenSession, rotateSessions } from "@/lib/agents/sessions";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  if (!(await assertAdmin(req))) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  try {
    const agentId = new URL(req.url).searchParams.get("agent_id") || undefined;
    const sessions = await listSessions(agentId);
    return NextResponse.json({ sessions });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}

export async function POST(req: Request) {
  if (!(await assertAdmin(req))) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  try {
    const body = await req.json().catch(() => ({}));
    const action = String(body.action || "create");
    if (action === "create") {
      if (!body.agent_id) return NextResponse.json({ error: "agent_id required" }, { status: 400 });
      if (!(await canOpenSession(body.agent_id))) {
        return NextResponse.json({ error: "limite de sessões ativas atingido" }, { status: 409 });
      }
      const s = await createSession(body.agent_id, body.label);
      return NextResponse.json({ ok: true, session: s });
    }
    if (action === "status") {
      if (!body.id || !body.status) return NextResponse.json({ error: "id+status required" }, { status: 400 });
      await setSessionStatus(body.id, body.status);
      return NextResponse.json({ ok: true });
    }
    if (action === "rotate") {
      if (!body.agent_id) return NextResponse.json({ error: "agent_id required" }, { status: 400 });
      await rotateSessions(body.agent_id, Number(body.keep) || 1);
      return NextResponse.json({ ok: true });
    }
    return NextResponse.json({ error: "unknown action" }, { status: 400 });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
