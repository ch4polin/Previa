import { NextResponse } from "next/server";
import { assertAdmin } from "@/lib/auth";
import { serverLog } from "@/lib/applog";

export const dynamic = "force-dynamic";

const apiBase = "https://api.cloudflare.com/client/v4";
type CfEnvelope<T> = { success?: boolean; errors?: { code?: number; message?: string }[]; result?: T; messages?: unknown[] };
type D1Database = { uuid: string; name: string; file_size?: number; created_at?: string; version?: string };
type QueryResult<T> = { results?: T[]; success?: boolean; error?: string; meta?: Record<string, unknown> };

type Step = {
  step: number;
  name: string;
  ok: boolean;
  ms: number;
  detail?: string;
  http?: number;
  path?: string;
  rawError?: string;
};

function config() {
  return {
    token: process.env.CLOUDFLARE_API_TOKEN?.trim() || "",
    accountId: process.env.CLOUDFLARE_ACCOUNT_ID?.trim() || "",
    databaseId: process.env.CLOUDFLARE_D1_DATABASE_ID?.trim() || "",
    databaseName: process.env.CLOUDFLARE_D1_DATABASE_NAME?.trim() || "vipflix_db",
  };
}

function mask(v: string) {
  if (!v) return "(vazio)";
  if (v.length <= 8) return "***";
  return `${v.slice(0, 4)}…${v.slice(-4)} (len=${v.length})`;
}

async function cfRaw(path: string, token: string, init?: RequestInit): Promise<{
  ok: boolean;
  status: number;
  payload: CfEnvelope<unknown>;
  ms: number;
  textSnippet: string;
}> {
  const t0 = Date.now();
  const response = await fetch(`${apiBase}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      ...(init?.headers || {}),
    },
    cache: "no-store",
  });
  const text = await response.text().catch(() => "");
  let payload: CfEnvelope<unknown> = {};
  try {
    payload = JSON.parse(text) as CfEnvelope<unknown>;
  } catch {
    payload = {};
  }
  return {
    ok: response.ok && payload.success !== false,
    status: response.status,
    payload,
    ms: Date.now() - t0,
    textSnippet: text.slice(0, 400),
  };
}

function errMsg(payload: CfEnvelope<unknown>, fallback: string) {
  const detail = payload.errors?.map((e) => [e.code, e.message].filter(Boolean).join(":")).filter(Boolean).join("; ");
  return detail || fallback;
}

export async function GET(req: Request) {
  if (!(await assertAdmin(req))) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const cfg = config();
  const steps: Step[] = [];
  const tokenPresent = !!cfg.token;
  const accountPresent = !!cfg.accountId;

  steps.push({
    step: 1,
    name: "Secrets presentes no Worker",
    ok: tokenPresent && accountPresent,
    ms: 0,
    detail: `TOKEN=${mask(cfg.token)} · ACCOUNT_ID=${mask(cfg.accountId)} · D1_ID=${cfg.databaseId ? mask(cfg.databaseId) : "(não definido, busca por nome)"} · NOME=${cfg.databaseName}`,
  });

  if (!tokenPresent || !accountPresent) {
    const missing = [!tokenPresent ? "CLOUDFLARE_API_TOKEN" : "", !accountPresent ? "CLOUDFLARE_ACCOUNT_ID" : ""].filter(Boolean);
    void serverLog({ level: "error", kind: "cf-diag", path: "/api/admin/database/cloudflare", message: "secrets ausentes", detail: missing.join(",") });
    return NextResponse.json({
      configured: false,
      connected: false,
      databaseName: cfg.databaseName,
      missing,
      message: "Configure os segredos do Worker e publique uma nova versão.",
      error: `Faltam secrets: ${missing.join(", ")}`,
      steps,
      tables: [],
    });
  }

  // Step 2: token verify (accounts or user)
  {
    const path = "/user/tokens/verify";
    const r = await cfRaw(path, cfg.token);
    steps.push({
      step: 2,
      name: "Verificar token (GET /user/tokens/verify)",
      ok: r.ok,
      ms: r.ms,
      http: r.status,
      path,
      detail: r.ok ? "Token válido e ativo" : errMsg(r.payload, `HTTP ${r.status}`),
      rawError: r.ok ? undefined : r.textSnippet,
    });
    if (!r.ok) {
      void serverLog({ level: "error", kind: "cf-diag", path: "/api/admin/database/cloudflare", message: "token inválido", detail: steps[steps.length - 1].detail, ms: r.ms });
      return NextResponse.json({
        configured: true,
        connected: false,
        databaseName: cfg.databaseName,
        error: steps[steps.length - 1].detail,
        steps,
        tables: [],
      });
    }
  }

  // Step 3: list D1 databases (needs Account D1 Read)
  let listed: D1Database[] = [];
  {
    const path = `/accounts/${encodeURIComponent(cfg.accountId)}/d1/database?per_page=100`;
    const r = await cfRaw(path, cfg.token);
    const result = (r.payload.result as D1Database[] | undefined) || [];
    listed = Array.isArray(result) ? result : [];
    steps.push({
      step: 3,
      name: "Listar bancos D1 da conta",
      ok: r.ok,
      ms: r.ms,
      http: r.status,
      path,
      detail: r.ok
        ? `OK · ${listed.length} banco(s): ${listed.map((d) => d.name).join(", ") || "(nenhum)"}`
        : errMsg(r.payload, `HTTP ${r.status}`),
      rawError: r.ok ? undefined : r.textSnippet,
    });
    if (!r.ok) {
      void serverLog({ level: "error", kind: "cf-diag", path: "/api/admin/database/cloudflare", message: "list D1 falhou", detail: steps[steps.length - 1].detail, ms: r.ms });
      return NextResponse.json({
        configured: true,
        connected: false,
        databaseName: cfg.databaseName,
        error: steps[steps.length - 1].detail,
        steps,
        tables: [],
      });
    }
  }

  // Resolve database id
  let databaseId = cfg.databaseId;
  let database: D1Database | undefined;
  if (databaseId) {
    database = listed.find((d) => d.uuid === databaseId);
    if (!database) {
      const path = `/accounts/${encodeURIComponent(cfg.accountId)}/d1/database/${encodeURIComponent(databaseId)}`;
      const r = await cfRaw(path, cfg.token);
      if (r.ok) database = r.payload.result as D1Database;
      steps.push({
        step: 4,
        name: "Obter D1 pelo ID configurado",
        ok: r.ok,
        ms: r.ms,
        http: r.status,
        path,
        detail: r.ok ? `Encontrado: ${(r.payload.result as D1Database)?.name}` : errMsg(r.payload, `HTTP ${r.status}`),
        rawError: r.ok ? undefined : r.textSnippet,
      });
      if (!r.ok) {
        return NextResponse.json({
          configured: true,
          connected: false,
          databaseName: cfg.databaseName,
          error: steps[steps.length - 1].detail,
          steps,
          tables: [],
        });
      }
    } else {
      steps.push({
        step: 4,
        name: "Resolver D1 pelo ID (já listado)",
        ok: true,
        ms: 0,
        detail: `ID ${mask(databaseId)} → ${database.name}`,
      });
    }
  } else {
    database = listed.find((d) => d.name === cfg.databaseName);
    databaseId = database?.uuid || "";
    steps.push({
      step: 4,
      name: `Resolver D1 pelo nome "${cfg.databaseName}"`,
      ok: !!databaseId,
      ms: 0,
      detail: databaseId ? `Encontrado uuid=${mask(databaseId)}` : `Nome "${cfg.databaseName}" não existe nesta conta. Bancos: ${listed.map((d) => d.name).join(", ") || "(nenhum)"}`,
    });
    if (!databaseId) {
      return NextResponse.json({
        configured: true,
        connected: false,
        databaseName: cfg.databaseName,
        error: steps[steps.length - 1].detail,
        steps,
        tables: [],
      });
    }
  }

  // Step 5: SELECT 1 via query API (this is where SQLITE_AUTH usually appears)
  {
    const path = `/accounts/${encodeURIComponent(cfg.accountId)}/d1/database/${encodeURIComponent(databaseId)}/query`;
    const r = await cfRaw(path, cfg.token, {
      method: "POST",
      body: JSON.stringify({ sql: "SELECT 1 AS ok" }),
    });
    const first = Array.isArray(r.payload.result) ? (r.payload.result as QueryResult<{ ok: number }>[])[0] : undefined;
    const queryOk = r.ok && first?.success !== false;
    const queryErr = first?.error || errMsg(r.payload, `HTTP ${r.status}`);
    steps.push({
      step: 5,
      name: "Query D1 (POST …/query · SELECT 1)",
      ok: !!queryOk,
      ms: r.ms,
      http: r.status,
      path,
      detail: queryOk ? `OK · meta=${JSON.stringify(first?.meta || {})}` : queryErr,
      rawError: queryOk ? undefined : r.textSnippet,
    });
    if (!queryOk) {
      void serverLog({
        level: "error",
        kind: "cf-diag",
        path: "/api/admin/database/cloudflare",
        message: "D1 query SQLITE_AUTH ou falha",
        detail: `${queryErr} | account=${mask(cfg.accountId)} db=${mask(databaseId)}`,
        ms: r.ms,
      });
      return NextResponse.json({
        configured: true,
        connected: false,
        databaseName: cfg.databaseName,
        database: database ? { id: databaseId, name: database.name, fileSize: database.file_size ?? null } : undefined,
        error: queryErr,
        steps,
        tables: [],
        hint:
          queryErr.includes("SQLITE_AUTH") || queryErr.includes("not authorized")
            ? "SQLITE_AUTH no endpoint /query: token consegue listar o D1, mas a plataforma recusou a execução SQL. Verifique se o token tem D1 Read na MESMA conta do ACCOUNT_ID, se o secret foi republicado após o put, e se não está usando Global API Key. Tente recriar o token só com Account → D1 → Read (sem outras policies amplas) e republicar o Worker."
            : undefined,
      });
    }
  }

  // Step 6: list tables
  let tables: { name: string; records: number }[] = [];
  {
    const path = `/accounts/${encodeURIComponent(cfg.accountId)}/d1/database/${encodeURIComponent(databaseId)}/query`;
    const r = await cfRaw(path, cfg.token, {
      method: "POST",
      body: JSON.stringify({
        sql: "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
      }),
    });
    const first = Array.isArray(r.payload.result) ? (r.payload.result as QueryResult<{ name: string }>[])[0] : undefined;
    const queryOk = r.ok && first?.success !== false;
    const names = (first?.results || []).map((row) => row.name).filter((n) => /^[A-Za-z_][A-Za-z0-9_]*$/.test(n));
    steps.push({
      step: 6,
      name: "Listar tabelas (sqlite_master)",
      ok: !!queryOk,
      ms: r.ms,
      http: r.status,
      path,
      detail: queryOk ? `${names.length} tabela(s)` : first?.error || errMsg(r.payload, `HTTP ${r.status}`),
      rawError: queryOk ? undefined : r.textSnippet,
    });
    if (!queryOk) {
      return NextResponse.json({
        configured: true,
        connected: false,
        databaseName: cfg.databaseName,
        database: { id: databaseId, name: database?.name || cfg.databaseName, fileSize: database?.file_size ?? null },
        error: steps[steps.length - 1].detail,
        steps,
        tables: [],
      });
    }

    // counts (best-effort)
    if (names.length) {
      const batchBody = {
        batch: names.map((name) => ({ sql: `SELECT COUNT(*) AS n FROM "${name}"` })),
      };
      const br = await cfRaw(path, cfg.token, { method: "POST", body: JSON.stringify(batchBody) });
      const batchResult = Array.isArray(br.payload.result) ? (br.payload.result as QueryResult<{ n: number }>[]) : [];
      tables = names.map((name, i) => ({
        name,
        records: Number(batchResult[i]?.results?.[0]?.n || 0),
      }));
      steps.push({
        step: 7,
        name: "Contagem de registros (batch COUNT)",
        ok: br.ok,
        ms: br.ms,
        http: br.status,
        path,
        detail: br.ok ? `OK · ${tables.length} tabelas` : errMsg(br.payload, `HTTP ${br.status}`),
      });
    } else {
      tables = [];
      steps.push({ step: 7, name: "Contagem de registros", ok: true, ms: 0, detail: "Nenhuma tabela para contar" });
    }
  }

  void serverLog({
    level: "info",
    kind: "cf-diag",
    path: "/api/admin/database/cloudflare",
    message: "diagnóstico Cloudflare OK",
    detail: `db=${database?.name} tables=${tables.length}`,
  });

  return NextResponse.json({
    configured: true,
    connected: true,
    database: { id: databaseId, name: database?.name || cfg.databaseName, fileSize: database?.file_size ?? null },
    tables,
    readOnly: true,
    steps,
  });
}
