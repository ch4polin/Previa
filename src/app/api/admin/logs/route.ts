import { NextResponse } from "next/server";
import { assertAdmin } from "@/lib/auth";
import { buildReport, clearLogs, listLogs, listReports, runAudit, saveReport, writeLogs, type ReportKind } from "@/lib/applog";

export const dynamic = "force-dynamic";

const no = () => NextResponse.json({ error: "unauthorized" }, { status: 401 });
const fail = (e: unknown) => NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });

// GET ?format=md → baixa o relatório avançado · GET → lista de logs (?level=&kind=&q=&limit=)
export async function GET(req: Request) {
  if (!(await assertAdmin(req))) return no();
  try {
    const u = new URL(req.url);
    if (u.searchParams.get("format") === "md") {
      const md = await buildReport();
      return new Response(md, {
        headers: {
          "Content-Type": "text/markdown; charset=utf-8",
          "Content-Disposition": `attachment; filename="vipflix-log-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.md"`,
          "Cache-Control": "no-store",
        },
      });
    }
    const rk = u.searchParams.get("report");
    if (rk === "audit" || rk === "selftest") return NextResponse.json({ reports: await listReports(rk as ReportKind, Number(u.searchParams.get("limit")) || 1) });
    const logs = await listLogs({ limit: Number(u.searchParams.get("limit")) || 200, level: u.searchParams.get("level") || undefined, kind: u.searchParams.get("kind") || undefined, q: u.searchParams.get("q") || undefined, after: Number(u.searchParams.get("after")) || undefined });
    return NextResponse.json({ logs });
  } catch (e) {
    return fail(e);
  }
}

// POST {action:"audit"} → auditoria com nota 0–10
export async function POST(req: Request) {
  if (!(await assertAdmin(req))) return no();
  try {
    const b = await req.json().catch(() => ({}));
    if (b.action === "audit") {
      const audit = await runAudit();
      await writeLogs([
        { source: "server", kind: "audit", level: audit.score < 5 ? "error" : audit.score < 8 ? "warn" : "info", message: `Auditoria: nota ${audit.score}/10 (${audit.findings.length} achados)` },
        ...audit.findings.map((f) => ({ source: "server" as const, kind: "audit", level: (f.sev === "critico" ? "error" : f.sev === "aviso" ? "warn" : "info") as "error" | "warn" | "info", path: f.area, message: `[${f.sev}] ${f.title}`, detail: `${f.detail}${f.fix ? ` | Correção: ${f.fix}` : ""}` })),
        ...audit.checks.filter((c) => !c.ok).map((c) => ({ source: "server" as const, kind: "audit", level: "warn" as const, message: `Verificação falhou: ${c.name}`, detail: c.note })),
      ]);
      await saveReport("audit", audit.at, `Auditoria ${audit.score}/10 — ${audit.grade}`, audit);
      return NextResponse.json({ audit });
    }
    return NextResponse.json({ error: "ação inválida" }, { status: 400 });
  } catch (e) {
    return fail(e);
  }
}

// Limpeza manual pelo ADM (logs + auditoria + teste salvos); a limpeza em si fica registrada.
export async function DELETE(req: Request) {
  if (!(await assertAdmin(req))) return no();
  try {
    await clearLogs();
    await writeLogs([{ source: "server", kind: "audit", level: "warn", message: "Logs limpos pelo ADM" }]);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return fail(e);
  }
}
