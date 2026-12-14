import { NextResponse } from "next/server";
import { queryFirst } from "@/lib/db";
import { findAccess, settlePayment } from "@/lib/access";
import { getGateway, isPaidOnGateway } from "@/lib/syncpay";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const id = new URL(req.url).searchParams.get("id") || "";
  const access = await findAccess(req);
  const p = await queryFirst<{ ip_hash: string; status: string; identifier: string }>(
    "SELECT ip_hash, status, identifier FROM payments WHERE id = ?",
    id
  );
  if (!p || !access || p.ip_hash !== access.ip_hash) return NextResponse.json({ status: "unknown" }, { status: 404 });
  if (p.status === "pending") {
    // Reforço caso o webhook atrase: confirma direto na SyncPay
    try {
      const cfg = await getGateway();
      if (cfg && (await isPaidOnGateway(cfg, p.identifier))) {
        await settlePayment(p.identifier);
        return NextResponse.json({ status: "paid" });
      }
    } catch {
      /* mantém pendente */
    }
  }
  return NextResponse.json({ status: p.status });
}
