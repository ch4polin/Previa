import { NextResponse } from "next/server";
import { assertAdmin } from "@/lib/auth";
import { exec, queryFirst } from "@/lib/db";

export const dynamic = "force-dynamic";

const KEYS = ["footer_text", "landing_badge", "landing_preview", "landing_terms"];

export async function GET(req: Request) {
  if (!(await assertAdmin(req))) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const out: Record<string, string | null> = {};
  for (const k of KEYS) out[k] = (await queryFirst<{ v: string }>("SELECT v FROM app_kv WHERE k = ?", k))?.v ?? null;
  return NextResponse.json(out);
}

export async function POST(req: Request) {
  if (!(await assertAdmin(req))) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const b = await req.json().catch(() => ({}));
  for (const k of KEYS) {
    if (typeof b[k] === "string") {
      await exec("INSERT INTO app_kv (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v", k, b[k].slice(0, 300));
    }
  }
  return NextResponse.json({ ok: true });
}
