import { NextResponse } from "next/server";
import { assertAdmin } from "@/lib/auth";
import {
  listAgents,
  getAgent,
  createAgent,
  updateAgent,
  deleteAgent,
  testAgent,
  logActivity,
  resetAi,
} from "@/lib/agents";
import { listAllSlots } from "@/lib/ai-health";
import { loadKeys, maskKey } from "@/lib/gemini";
import { slotId } from "@/lib/ai-health";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  if (!(await assertAdmin(req))) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  try {
    const url = new URL(req.url);
    const id = url.searchParams.get("id");
    if (id) {
      const agent = await getAgent(id);
      if (!agent) return NextResponse.json({ error: "not found" }, { status: 404 });
      return NextResponse.json({ agent });
    }
    const agents = await listAgents();
    const slots = await listAllSlots();
    const keys = await loadKeys();
    return NextResponse.json({
      agents,
      slots: slots.map((s) => ({ ...s, key_hash: s.key_hash.slice(0, 8) + "…" })),
      keysCount: keys.length,
      keysMasked: keys.map(maskKey),
      keyInfos: keys.map((k) => ({ id: slotId(k), masked: maskKey(k), agent_id: agents.find((a) => a.api_key_id === slotId(k))?.id || null })),
    });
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
      if (!body.name) return NextResponse.json({ error: "name required" }, { status: 400 });
      const agent = await createAgent(body);
      await logActivity(agent.id, "created");
      return NextResponse.json({ ok: true, agent });
    }
    if (action === "update") {
      if (!body.id) return NextResponse.json({ error: "id required" }, { status: 400 });
      await updateAgent(body.id, body);
      await logActivity(body.id, "updated");
      return NextResponse.json({ ok: true });
    }
    if (action === "delete") {
      if (!body.id) return NextResponse.json({ error: "id required" }, { status: 400 });
      if (body.id === "default-assistant") return NextResponse.json({ error: "O agente padrão não pode ser excluído (edite o treino ou pause-o)" }, { status: 400 });
      await deleteAgent(body.id);
      return NextResponse.json({ ok: true });
    }
    if (action === "test") {
      if (!body.id || !body.prompt) return NextResponse.json({ error: "id+prompt required" }, { status: 400 });
      const out = await testAgent(body.id, String(body.prompt));
      return NextResponse.json(out);
    }
    if (action === "reset") {
      await resetAi();
      return NextResponse.json({ ok: true });
    }
    if (action === "toggle") {
      if (!body.id) return NextResponse.json({ error: "id required" }, { status: 400 });
      const a = await getAgent(body.id);
      if (!a) return NextResponse.json({ error: "not found" }, { status: 404 });
      const next = a.status === "active" ? "paused" : "active";
      await updateAgent(body.id, { status: next });
      return NextResponse.json({ ok: true, status: next });
    }
    return NextResponse.json({ error: "unknown action" }, { status: 400 });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
