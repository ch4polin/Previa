import { NextResponse } from "next/server";
import { exec, queryFirst } from "@/lib/db";
import { findAccess } from "@/lib/access";
import { promote } from "@/lib/profile";

export const dynamic = "force-dynamic";

// Pedido de acesso grátis: o visitante conclui o checklist e envia; a liberação é manual (/config).
export async function GET(req: Request) {
  const a = await findAccess(req);
  if (!a) return NextResponse.json({ status: "none" });
  const r = await queryFirst<{ status: string }>(
    "SELECT status FROM free_requests WHERE ip_hash = ? ORDER BY created_at DESC LIMIT 1",
    a.ip_hash
  );
  return NextResponse.json({ status: r?.status || "none" });
}

export async function POST(req: Request) {
  const a = await findAccess(req);
  if (!a) return NextResponse.json({ error: "Sessão não encontrada" }, { status: 401 });
  const open = await queryFirst("SELECT id FROM free_requests WHERE ip_hash = ? AND status = 'pending'", a.ip_hash);
  if (!open) {
    await exec(
      "INSERT INTO free_requests (id, ip_hash, session_id, status, created_at) VALUES (?, ?, ?, 'pending', ?)",
      crypto.randomUUID(),
      a.ip_hash,
      a.session_id,
      new Date().toISOString()
    );
  }
  await promote(a.session_id, "free");
  return NextResponse.json({ status: "pending" });
}
