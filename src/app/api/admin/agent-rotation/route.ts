import { NextResponse } from "next/server";
import { assertAdmin } from "@/lib/auth";
import { linkAccounts, unlinkAccount } from "@/lib/agents/accounts";
import { createRealisticAccount, discardUnlinkedSystemAccounts, type GeneratedAccount } from "@/lib/system-accounts";
import { getRotationConfig, saveRotationConfig, listRotating, markRotating, startRotation, stopRotation } from "@/lib/agents/rotation";

export const dynamic = "force-dynamic";

const no = () => NextResponse.json({ error: "unauthorized" }, { status: 401 });
const bad = (m: string, s = 400) => NextResponse.json({ error: m }, { status: s });

// GET ?agent_id= → configuração de rotação do agente e suas contas rotativas (com estado online/offline)
export async function GET(req: Request) {
  if (!(await assertAdmin(req))) return no();
  try {
    const id = new URL(req.url).searchParams.get("agent_id") || "";
    if (!id) return NextResponse.json({ config: null, accounts: [] });
    return NextResponse.json({ config: await getRotationConfig(id), accounts: await listRotating(id) });
  } catch (e) {
    return bad(e instanceof Error ? e.message : String(e), 500);
  }
}

export async function POST(req: Request) {
  if (!(await assertAdmin(req))) return no();
  try {
    const b = await req.json().catch(() => ({}));
    const action = String(b.action || "");
    if (action === "save_config") {
      const agentId = String(b.agent_id || "");
      if (!agentId) return bad("agent_id obrigatório");
      const previous = await getRotationConfig(agentId);
      const c = (b.config || {}) as Record<string, unknown>;
      const config = await saveRotationConfig(agentId, {
        enabled: !!c.enabled,
        disconnect_count: Number(c.disconnect_count),
        online_min: Number(c.online_min),
        disconnect_gap_sec: Number(c.disconnect_gap_sec),
        offline_min: Number(c.offline_min),
        connect_count: Number(c.connect_count),
        connect_gap_sec: Number(c.connect_gap_sec),
        jitter_pct: Number(c.jitter_pct),
        max_online: Number(c.max_online),
        start_online: Number(c.start_online),
      });
      if (config.enabled && !previous.enabled) await startRotation(agentId);
      else if (!config.enabled) await stopRotation(agentId);
      return NextResponse.json({ ok: true, config });
    }
    if (action === "create_link") {
      const cnt = (v: unknown) => Math.max(0, Math.min(50, Math.floor(Number(v) || 0)));
      const plan: ("f" | "m")[] = [...Array<"f">(cnt(b.women)).fill("f"), ...Array<"m">(cnt(b.men)).fill("m")].slice(0, 50);
      const agentId = String(b.agent_id || "");
      if (!agentId) return bad("agent_id obrigatório");
      if (!plan.length) return bad("Informe ao menos uma conta para criar");
      const made: GeneratedAccount[] = [];
      try {
        for (const gender of plan) made.push(await createRealisticAccount(gender));
        const sids = made.map((m) => m.session_id);
        const linked = await linkAccounts(agentId, sids);
        if (linked.linked !== sids.length) throw new Error(`Vínculo incompleto: ${linked.linked}/${sids.length} contas vinculadas`);
        await markRotating(agentId, sids);
        return NextResponse.json({ ok: true, created: made.length, ...linked, accounts: made });
      } catch (e) {
        await discardUnlinkedSystemAccounts(made.map((m) => m.session_id), agentId);
        throw e;
      }
    }
    if (action === "unlink") {
      await unlinkAccount(String(b.session_id || ""));
      return NextResponse.json({ ok: true });
    }
    return bad("ação inválida");
  } catch (e) {
    return bad(e instanceof Error ? e.message : String(e), 500);
  }
}
