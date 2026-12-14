import { NextResponse } from "next/server";
import { assertAdmin } from "@/lib/auth";
import { enqueueJob, listJobs, claimJobs, completeJob } from "@/lib/agents/jobs";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  if (!(await assertAdmin(req))) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  try {
    const jobs = await listJobs(80);
    return NextResponse.json({ jobs });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}

export async function POST(req: Request) {
  if (!(await assertAdmin(req))) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  try {
    const body = await req.json().catch(() => ({}));
    const action = String(body.action || "enqueue");
    if (action === "enqueue") {
      const id = await enqueueJob(String(body.type || "ping"), body.payload || {}, body.agent_id, body.run_after);
      return NextResponse.json({ ok: true, id });
    }
    if (action === "process") {
      const claimed = await claimJobs(Number(body.limit) || 5);
      const results = [];
      for (const j of claimed) {
        try {
          // handlers mínimos
          if (j.type === "ping") {
            await completeJob(j.id, true);
            results.push({ id: j.id, ok: true });
          } else {
            await completeJob(j.id, true);
            results.push({ id: j.id, ok: true, note: "noop" });
          }
        } catch (e) {
          await completeJob(j.id, false, e instanceof Error ? e.message : String(e));
          results.push({ id: j.id, ok: false });
        }
      }
      return NextResponse.json({ ok: true, processed: results.length, results });
    }
    return NextResponse.json({ error: "unknown action" }, { status: 400 });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
