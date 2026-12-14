import { NextResponse } from "next/server";
import { assertAdmin } from "@/lib/auth";
import { queryAll } from "@/lib/db";
import { getGateway, saveGateway, testGateway } from "@/lib/syncpay";

export const dynamic = "force-dynamic";

const no = () => NextResponse.json({ error: "unauthorized" }, { status: 401 });
const fail = (e: unknown) => NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });

export async function GET(req: Request) {
  if (!(await assertAdmin(req))) return no();
  try {
    const g = await getGateway();
    const payments = await queryAll(
      "SELECT id, plan_id, amount, status, payer_name, created_at, paid_at FROM payments ORDER BY created_at DESC LIMIT 50"
    );
    const origin = process.env.NEXT_PUBLIC_APP_URL || new URL(req.url).origin;
    return NextResponse.json({
      configured: !!g,
      client_id: g?.client_id || "",
      base_url: g?.base_url || "https://api.syncpayments.com.br",
      secret_set: !!g?.client_secret,
      client_hint: g ? "••••" + g.client_id.slice(-4) : "",
      secret_hint: g?.client_secret ? "••••" + g.client_secret.slice(-4) : "",
      webhook_url: `${origin.replace(/\/+$/, "")}/api/webhooks/syncpay`,
      payments,
    });
  } catch (e) {
    return fail(e);
  }
}

export async function POST(req: Request) {
  if (!(await assertAdmin(req))) return no();
  try {
    const b = await req.json();
    if (b.test) {
      const g = await getGateway();
      if (!g) return NextResponse.json({ ok: false, error: "Chaves não configuradas" });
      return NextResponse.json(await testGateway(g));
    }
    const client_id = String(b.client_id || "").trim();
    if (!client_id) return NextResponse.json({ error: "client_id obrigatório" }, { status: 400 });
    await saveGateway({
      client_id,
      client_secret: String(b.client_secret || "").trim() || undefined,
      base_url: String(b.base_url || "").trim().replace(/\/+$/, "") || undefined,
    });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return fail(e);
  }
}
