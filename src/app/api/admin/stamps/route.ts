import { NextResponse } from "next/server";
import { assertAdmin } from "@/lib/auth";
import { getSbConfig, listBuckets } from "@/lib/supabase";
import { STAMPS, allStamps, probeStamp, stampOf, type StampId } from "@/lib/stamps";

export const dynamic = "force-dynamic";

const no = () => NextResponse.json({ error: "unauthorized" }, { status: 401 });
const bad = (m: string, s = 400) => NextResponse.json({ error: m }, { status: s });

// GET → carimbos nativos (somente leitura) · POST {action:"test", stamp?} → teste real (um ou todos)
export async function GET(req: Request) {
  if (!(await assertAdmin(req))) return no();
  try {
    return NextResponse.json({
      connected: !!(await getSbConfig()),
      stamps: STAMPS.map((s) => ({ ...s })),
      current: await allStamps(),
    });
  } catch (e) {
    return bad(e instanceof Error ? e.message : String(e), 500);
  }
}

export async function POST(req: Request) {
  if (!(await assertAdmin(req))) return no();
  try {
    const b = await req.json().catch(() => ({}));
    if (b.action !== "test") return bad("ação inválida");
    const cfg = await getSbConfig();
    if (!cfg) return bad("Supabase não conectado");
    const current = await allStamps();
    const known = await listBuckets(cfg);
    const ids = (b.stamp ? [String(b.stamp)] : STAMPS.map((s) => s.id)) as StampId[];
    const results: Record<string, unknown> = {};
    for (const id of ids) {
      if (!stampOf(id)) continue;
      results[id] = { bucket: current[id], ...(await probeStamp(cfg, id, current[id], known)) };
    }
    return NextResponse.json({ results });
  } catch (e) {
    return bad(e instanceof Error ? e.message : String(e), 500);
  }
}
