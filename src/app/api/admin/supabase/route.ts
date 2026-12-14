import { NextResponse } from "next/server";
import { assertAdmin } from "@/lib/auth";
import {
  clearSbConfig,
  ensureNativeBuckets,
  getSbConfig,
  invalidateLiveCache,
  listBuckets,
  normalizeUrl,
  saveSbConfig,
} from "@/lib/supabase";

export const dynamic = "force-dynamic";

const unauthorized = () => NextResponse.json({ error: "unauthorized" }, { status: 401 });
const fail = (e: unknown, status = 500) =>
  NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status });

const hint = (t: string) => "••••" + t.slice(-4);

// Estado da conexão (o token nunca é devolvido por inteiro)
export async function GET(req: Request) {
  if (!(await assertAdmin(req))) return unauthorized();
  try {
    const cfg = await getSbConfig();
    if (!cfg) return NextResponse.json({ configured: false });
    try {
      const buckets = await ensureNativeBuckets(cfg, await listBuckets(cfg));
      return NextResponse.json({
        configured: true,
        url: cfg.url,
        token_hint: hint(cfg.token),
        bucket: cfg.bucket,
        buckets,
      });
    } catch (e) {
      return NextResponse.json({
        configured: true,
        url: cfg.url,
        token_hint: hint(cfg.token),
        bucket: cfg.bucket,
        buckets: [],
        connection_error: e instanceof Error ? e.message : String(e),
      });
    }
  } catch (e) {
    return fail(e);
  }
}

// Salva a conexão (URL + token) e/ou o bucket ativo
export async function PUT(req: Request) {
  if (!(await assertAdmin(req))) return unauthorized();
  try {
    const body = await req.json();
    const current = await getSbConfig();
    const url = body.url ? normalizeUrl(String(body.url)) : current?.url || "";
    const token = body.token ? String(body.token).trim() : current?.token || "";
    if (!url || !token) return fail("Informe a URL do projeto e o token de API", 400);
    const bucket = current?.bucket || "vipflix"; // nativo, não editável
    const next = { url, token, bucket };
    const buckets = await listBuckets(next).catch((e) => {
      throw new Error("Não foi possível conectar: " + (e instanceof Error ? e.message : String(e)));
    });
    await saveSbConfig(next);
    invalidateLiveCache();
    return NextResponse.json({ ok: true, buckets: await ensureNativeBuckets(next, buckets) });
  } catch (e) {
    return fail(e);
  }
}

export async function DELETE(req: Request) {
  if (!(await assertAdmin(req))) return unauthorized();
  try {
    await clearSbConfig();
    invalidateLiveCache();
    return NextResponse.json({ ok: true });
  } catch (e) {
    return fail(e);
  }
}
