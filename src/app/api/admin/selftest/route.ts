import { NextResponse } from "next/server";
import { assertAdmin } from "@/lib/auth";
import { abortRun, getRun, runPhase, startRun } from "@/lib/selftest";
import { queryFirst } from "@/lib/db";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const no = () => NextResponse.json({ error: "unauthorized" }, { status: 401 });

// POST {action:"start"} → cria a execução · {action:"phase", id, index} → roda uma fase · {action:"abort", id} → limpa tudo
export async function POST(req: Request) {
  if (!(await assertAdmin(req))) return no();
  try {
    const b = await req.json().catch(() => ({}));
    if (b.action === "start") return NextResponse.json(await startRun(b.mode === "video" ? "video" : "full"));
    if (b.action === "phase") return NextResponse.json(await runPhase(String(b.id || ""), Number(b.index)));
    if (b.action === "abort") return NextResponse.json({ ok: true, cleaned: await abortRun(String(b.id || "")) });
    return NextResponse.json({ error: "ação inválida" }, { status: 400 });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}

// GET → resumo do último teste
export async function GET(req: Request) {
  if (!(await assertAdmin(req))) return no();
  const run = new URL(req.url).searchParams.get("run");
  if (run) return NextResponse.json({ run: await getRun(run).catch(() => null) });
  const r = await queryFirst<{ v: string }>("SELECT v FROM app_kv WHERE k = 'selftest_last'");
  return NextResponse.json({ last: r ? JSON.parse(r.v) : null });
}
