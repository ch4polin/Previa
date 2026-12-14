import { NextResponse } from "next/server";
import { processJobs, enqueueJob } from "@/lib/agents/jobs";
import { ensureTenAgents } from "@/lib/agents";
import { rotateAgents } from "@/lib/agents/sessions";
import { tickRotation } from "@/lib/agents/rotation";

export const dynamic = "force-dynamic";

/** Processa fila + seed + rotação. CRON_SECRET opcional no MVP. */
export async function POST(req: Request) {
  const secret = process.env.CRON_SECRET || "";
  const auth = req.headers.get("authorization") || "";
  if (secret && auth !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  try {
    const seeded = await ensureTenAgents();
    await enqueueJob("rotate_sessions", { source: "cron" });
    const results = await processJobs(8, "cron");
    const rotation = await rotateAgents();
    const accountsRotation = await tickRotation(true);
    return NextResponse.json({ ok: true, seeded, processed: results.length, results, rotation, accountsRotation });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}

export async function GET(req: Request) {
  return POST(req);
}
