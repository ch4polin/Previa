import { NextResponse } from "next/server";
import { assertAdmin } from "@/lib/auth";
import { exec, queryFirst } from "@/lib/db";
import { linkAccounts, listAvailable, listLinked, unlinkAccount } from "@/lib/agents/accounts";
import { ONLINE_MS } from "@/lib/roles";
import { getRotationConfig } from "@/lib/agents/rotation";
import { createRealisticAccount, discardUnlinkedSystemAccounts, type GeneratedAccount } from "@/lib/system-accounts";

export const dynamic = "force-dynamic";

const no = () => NextResponse.json({ error: "unauthorized" }, { status: 401 });
const bad = (m: string, s = 400) => NextResponse.json({ error: m }, { status: s });

// GET ?agent_id= → contas vinculadas, contas System livres e agente do chat de suporte
export async function GET(req: Request) {
  if (!(await assertAdmin(req))) return no();
  try {
    const id = new URL(req.url).searchParams.get("agent_id") || "";
    const support = (await queryFirst<{ v: string }>("SELECT v FROM app_kv WHERE k = 'support_agent_id'"))?.v || "";
    return NextResponse.json({
      support_agent_id: support,
      linked: id ? await listLinked(id) : [],
      available: await listAvailable(),
    });
  } catch (e) {
    return bad(e instanceof Error ? e.message : String(e), 500);
  }
}

export async function POST(req: Request) {
  if (!(await assertAdmin(req))) return no();
  try {
    const b = await req.json().catch(() => ({}));
    const action = String(b.action || "");
    const agentId = String(b.agent_id || "");

    if (action === "link") {
      const r = await linkAccounts(agentId, Array.isArray(b.session_ids) ? b.session_ids.map(String) : []);
      return NextResponse.json({ ok: true, ...r });
    }
    if (action === "create_link") {
      const cnt = (v: unknown) => Math.max(0, Math.floor(Number(v) || 0));
      const women = cnt(b.women);
      const men = cnt(b.men);
      const plan: ("f" | "m" | undefined)[] =
        women + men > 0
          ? [...Array<"f">(Math.min(women, 50)).fill("f"), ...Array<"m">(Math.min(men, 50)).fill("m")].slice(0, 50)
          : Array(Math.min(Math.max(1, cnt(b.count)), 50)).fill(undefined);
      if (!agentId) return bad("agent_id obrigatório");
      const made: GeneratedAccount[] = [];
      try {
        for (const gender of plan) made.push(await createRealisticAccount(gender));
        const r = await linkAccounts(agentId, made.map((m) => m.session_id));
        if (r.linked !== made.length) throw new Error(`Vínculo incompleto: ${r.linked}/${made.length} contas vinculadas`);
        return NextResponse.json({ ok: true, created: made.length, ...r, accounts: made });
      } catch (e) {
        await discardUnlinkedSystemAccounts(made.map((m) => m.session_id));
        throw e;
      }
    }
    if (action === "unlink") {
      await unlinkAccount(String(b.session_id || ""));
      return NextResponse.json({ ok: true });
    }
    if (action === "update") {
      const sid = String(b.session_id || "");
      if (typeof b.persona === "string") await exec("UPDATE agent_accounts SET persona = ? WHERE session_id = ?", b.persona, sid);
      if (typeof b.auto_reply === "boolean") {
        const link = await queryFirst<{ agent_id: string; rotating: number }>("SELECT agent_id, rotating FROM agent_accounts WHERE session_id = ?", sid);
        if (!link) return bad("Conta vinculada não encontrada", 404);
        const enabled = b.auto_reply;
        const [agent, config] = await Promise.all([
          queryFirst<{ status: string }>("SELECT status FROM agents WHERE id = ?", link.agent_id),
          getRotationConfig(link.agent_id),
        ]);
        const connected = enabled && (!link.rotating || !config.enabled);
        const online = connected && agent?.status === "active";
        const nextAt = enabled && link.rotating && config.enabled ? new Date().toISOString() : null;
        await exec("UPDATE agent_accounts SET auto_reply = ?, rot_online = ?, rot_next_at = ? WHERE session_id = ?", enabled ? 1 : 0, connected ? 1 : 0, nextAt, sid);
        if (online) await exec("UPDATE user_profiles SET last_seen = ?, away = 0, chat_at = NULL WHERE session_id = ?", new Date().toISOString(), sid);
        else await exec("UPDATE user_profiles SET last_seen = ?, away = 0, chat_at = NULL WHERE session_id = ?", new Date(Date.now() - ONLINE_MS - 1000).toISOString(), sid);
        if (!enabled) await exec("DELETE FROM dm_ai_pending WHERE from_session = ?", sid);
      }
      return NextResponse.json({ ok: true });
    }
    if (action === "set_support") {
      await exec("INSERT INTO app_kv (k, v) VALUES ('support_agent_id', ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v", agentId);
      return NextResponse.json({ ok: true });
    }
    return bad("ação inválida");
  } catch (e) {
    return bad(e instanceof Error ? e.message : String(e), 500);
  }
}
