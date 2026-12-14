import { NextResponse } from "next/server";
import { assertAdmin } from "@/lib/auth";
import { getDB } from "@/lib/db";

export const dynamic = "force-dynamic";

const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));

// Diagnóstico do banco de dados principal (Cloudflare D1).
export async function GET(req: Request) {
  if (!(await assertAdmin(req))) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const out: Record<string, { ok: boolean; detail: string }> = {};
  try {
    const db = await getDB();
    const r = await db.prepare("SELECT COUNT(*) AS n FROM media_contents").first<{ n: number }>();
    out.d1 = { ok: true, detail: `D1 ok (${r?.n ?? 0} mídias cadastradas)` };
  } catch (e) {
    out.d1 = { ok: false, detail: msg(e) };
  }
  return NextResponse.json(out);
}
