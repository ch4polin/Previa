import { NextResponse } from "next/server";
import { queryFirst } from "@/lib/db";
import { settlePayment } from "@/lib/access";
import { getGateway, isPaidOnGateway } from "@/lib/syncpay";

export const dynamic = "force-dynamic";

type Json = Record<string, unknown>;

// Webhook da SyncPay. Nunca confia só no corpo recebido: o identificador precisa existir
// em payments e o status "pago" é confirmado direto na API da SyncPay antes de liberar.
export async function POST(req: Request) {
  try {
    const body = (await req.json().catch(() => ({}))) as Json;
    const d = ((body.data as Json) || body) as Json;
    const ident = String(d.id ?? d.identifier ?? d.reference_id ?? d.idtransaction ?? "");
    if (!ident) return NextResponse.json({ ok: true, ignored: "no_id" });

    const p = await queryFirst<{ status: string }>("SELECT status FROM payments WHERE identifier = ?", ident);
    if (!p) return NextResponse.json({ ok: true, ignored: "unknown" });
    if (p.status === "paid") return NextResponse.json({ ok: true });

    const cfg = await getGateway();
    if (!cfg) return NextResponse.json({ error: "gateway" }, { status: 503 });
    if (await isPaidOnGateway(cfg, ident)) await settlePayment(ident);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "erro" }, { status: 500 });
  }
}

export async function GET() {
  return NextResponse.json({ ok: true });
}
