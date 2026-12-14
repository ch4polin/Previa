import { NextResponse } from "next/server";
import { assertAdmin } from "@/lib/auth";
import { getDB, type D1Db } from "@/lib/db";
import { getSbConfig, listBuckets, listFolder, removePaths, invalidateLiveCache } from "@/lib/supabase";

export const dynamic = "force-dynamic";
const unauthorized = () => NextResponse.json({ error: "unauthorized" }, { status: 401 });
const fail = (e: unknown, status = 500) => NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status });
const PRESERVED_TABLES = new Set(["supabase_config"]);

async function inspectD1(db: D1Db) {
  const rows = await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all<{ name: string }>();
  const tables = [];
  for (const row of rows.results || []) {
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(row.name)) continue;
    const count = await db.prepare(`SELECT COUNT(*) AS n FROM "${row.name}"`).first<{ n: number }>();
    tables.push({ name: row.name, records: Number(count?.n || 0), preserved: PRESERVED_TABLES.has(row.name) });
  }
  return tables;
}
async function countObjects(cfg: NonNullable<Awaited<ReturnType<typeof getSbConfig>>>, bucket: string, prefix = ""): Promise<number> {
  const rows = await listFolder(cfg, bucket, prefix);
  let total = 0;
  for (const row of rows) total += row.isFolder ? await countObjects(cfg, bucket, row.path) : 1;
  return total;
}
async function clearSbBucket(cfg: NonNullable<Awaited<ReturnType<typeof getSbConfig>>>, name: string) {
  const roots = await listFolder(cfg, name, "");
  let removed = 0;
  for (const entry of roots) removed += await removePaths(cfg, name, [entry.path]);
  return removed;
}

export async function GET(req: Request) {
  if (!(await assertAdmin(req))) return unauthorized();
  const result: Record<string, unknown> = { d1: null, supabaseStorage: null, notes: [] as string[] };
  try { const db = await getDB(); result.d1 = { configured: true, tables: await inspectD1(db) }; }
  catch (e) { result.d1 = { configured: false, error: e instanceof Error ? e.message : String(e), tables: [] }; }
  try {
    const cfg = await getSbConfig();
    if (!cfg) result.supabaseStorage = { configured: false, buckets: [], error: "Supabase Storage não conectado" };
    else {
      const buckets = await listBuckets(cfg), details = [];
      for (const b of buckets) {
        try { details.push({ ...b, objects: await countObjects(cfg, b.name) }); }
        catch (e) { details.push({ ...b, objects: null, error: e instanceof Error ? e.message : String(e) }); }
      }
      result.supabaseStorage = { configured: true, url: cfg.url, buckets: details };
    }
  } catch (e) { result.supabaseStorage = { configured: false, buckets: [], error: e instanceof Error ? e.message : String(e) }; }
  (result.notes as string[]).push("A integração Supabase disponível neste projeto é Storage; não há conexão SQL configurada para inspecionar tabelas do banco Supabase.");
  (result.notes as string[]).push("A tabela supabase_config é preservada para manter a conexão com o Storage após a limpeza.");
  return NextResponse.json(result);
}

export async function POST(req: Request) {
  if (!(await assertAdmin(req))) return unauthorized();
  let body: { confirmation?: string };
  try { body = await req.json(); } catch { return fail("Corpo inválido", 400); }
  if (body.confirmation !== "ZERAR VIPFLIX") return fail("Confirmação inválida. Digite ZERAR VIPFLIX.", 400);
  const report: { d1?: { deletedTables: number; deletedRecords: number }; supabaseStorage?: { buckets: number; objects: number }; errors: string[] } = { errors: [] };
  try {
    const cfg = await getSbConfig();
    if (cfg) {
      const buckets = await listBuckets(cfg); let objects = 0;
      for (const b of buckets) try { objects += await clearSbBucket(cfg, b.name); } catch (e) { report.errors.push(`Supabase Storage (${b.name}): ${e instanceof Error ? e.message : String(e)}`); }
      report.supabaseStorage = { buckets: buckets.length, objects }; invalidateLiveCache();
    } else report.supabaseStorage = { buckets: 0, objects: 0 };
  } catch (e) { report.errors.push(`Supabase Storage: ${e instanceof Error ? e.message : String(e)}`); }
  if (report.errors.length) {
    return NextResponse.json({ ok: false, report, message: "Limpeza interrompida antes de apagar o D1 porque houve falha em um armazenamento. Corrija os erros e tente novamente." }, { status: 207 });
  }
  try {
    const db = await getDB(), tables = await inspectD1(db), deletable = tables.filter((t) => !PRESERVED_TABLES.has(t.name));
    // Descobre relações FK e ordena filhos antes dos pais para respeitar integridade referencial.
    const names = new Set(deletable.map((t) => t.name));
    const indegree = new Map(deletable.map((t) => [t.name, 0]));
    const children = new Map<string, string[]>();
    for (const t of deletable) {
      const fk = await db.prepare(`PRAGMA foreign_key_list("${t.name}")`).all<{ table: string }>();
      for (const rel of fk.results || []) {
        if (!names.has(rel.table)) continue;
        children.set(t.name, [...(children.get(t.name) || []), rel.table]);
        indegree.set(rel.table, (indegree.get(rel.table) || 0) + 1);
      }
    }
    const queue = [...indegree].filter(([, n]) => n === 0).map(([name]) => name);
    const order: string[] = [];
    while (queue.length) {
      const name = queue.shift()!;
      order.push(name);
      for (const parent of children.get(name) || []) {
        const next = (indegree.get(parent) || 0) - 1;
        indegree.set(parent, next);
        if (next === 0) queue.push(parent);
      }
    }
    // Em eventual ciclo FK, adia a validação até o fim do lote transacional.
    const cyclic = deletable.map((t) => t.name).filter((name) => !order.includes(name));
    const statements = [
      ...(cyclic.length ? [db.prepare("PRAGMA defer_foreign_keys = ON")] : []),
      ...[...order, ...cyclic].map((name) => db.prepare(`DELETE FROM "${name}"`)),
    ];
    await db.batch(statements);
    // Marca o reset intencional para o bootstrap não semear agente, planos ou conteúdo novamente.
    await db.prepare("INSERT OR REPLACE INTO app_kv (k, v) VALUES ('system_reset_complete', '1')").run();
    report.d1 = { deletedTables: deletable.length, deletedRecords: deletable.reduce((n, t) => n + t.records, 0) };
  } catch (e) { report.errors.push(`D1: ${e instanceof Error ? e.message : String(e)}`); }
  return NextResponse.json({ ok: report.errors.length === 0, report, message: report.errors.length ? "Limpeza parcial: verifique os erros antes de repetir." : "Dados removidos. Estruturas e conexões foram preservadas." }, { status: report.errors.length ? 207 : 200 });
}
