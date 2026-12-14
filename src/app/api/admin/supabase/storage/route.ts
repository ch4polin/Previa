import { NextResponse } from "next/server";
import { assertAdmin } from "@/lib/auth";
import {
  createBucket,
  createFolder,
  deleteBucket,
  downloadObject,
  getSbConfig,
  invalidateLiveCache,
  listBuckets,
  listFolder,
  publicUrl,
  removePaths,
  setBucketPublic,
  signedUpload,
  uploadObject,
} from "@/lib/supabase";
import { isNativeBucket } from "@/lib/native-buckets";
import { applyUserBackup, backupUser } from "@/lib/avatar";

export const dynamic = "force-dynamic";

const unauthorized = () => NextResponse.json({ error: "unauthorized" }, { status: 401 });
const fail = (e: unknown, status = 500) =>
  NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status });

const BUCKET_NAME = /^[a-z0-9][a-z0-9._-]{1,62}$/;
const cleanPath = (p: unknown) =>
  String(p || "")
    .split("/")
    .map((s) => s.trim())
    .filter((s) => s && s !== "." && s !== "..")
    .join("/");

// Lista pastas e arquivos: ?bucket=&prefix=  |  Lê texto: ?bucket=&path=
export async function GET(req: Request) {
  if (!(await assertAdmin(req))) return unauthorized();
  try {
    const cfg = await getSbConfig();
    if (!cfg) return fail("Supabase não conectado", 400);
    const u = new URL(req.url);
    const bucket = u.searchParams.get("bucket") || cfg.bucket;
    if (!bucket) return fail("bucket required", 400);
    const filePath = cleanPath(u.searchParams.get("path"));
    if (filePath) {
      const r = await downloadObject(cfg, bucket, filePath);
      if (!r.ok) return fail("arquivo não encontrado", 404);
      const text = await r.text();
      return NextResponse.json({ path: filePath, text, url: publicUrl(cfg, bucket, filePath) });
    }
    const entries = await listFolder(cfg, bucket, cleanPath(u.searchParams.get("prefix")));
    return NextResponse.json({
      entries: entries.map((e) => ({ ...e, url: e.isFolder ? null : publicUrl(cfg, bucket, e.path) })),
    });
  } catch (e) {
    return fail(e);
  }
}

// Ações: create-bucket, set-public, delete-bucket, create-folder, delete, sign
export async function POST(req: Request) {
  if (!(await assertAdmin(req))) return unauthorized();
  try {
    const cfg = await getSbConfig();
    if (!cfg) return fail("Supabase não conectado", 400);
    const body = await req.json();
    const bucket = String(body.bucket || cfg.bucket || "");

    switch (body.action) {
      case "create-bucket": {
        const name = String(body.name || "").trim().toLowerCase();
        if (!BUCKET_NAME.test(name)) return fail("Nome inválido (use letras minúsculas, números, - . _)", 400);
        await createBucket(cfg, name, body.public !== false);
        return NextResponse.json({ ok: true, buckets: await listBuckets(cfg) });
      }
      case "set-public": {
        if (!bucket) return fail("bucket required", 400);
        if (isNativeBucket(bucket)) return fail("Bucket nativo do app: não pode ser alterado", 400);
        await setBucketPublic(cfg, bucket, !!body.public);
        return NextResponse.json({ ok: true, buckets: await listBuckets(cfg) });
      }
      case "delete-bucket": {
        if (!bucket) return fail("bucket required", 400);
        if (isNativeBucket(bucket)) return fail("Bucket nativo do app: não pode ser alterado", 400);
        await deleteBucket(cfg, bucket);
        invalidateLiveCache();
        return NextResponse.json({ ok: true, buckets: await listBuckets(cfg) });
      }
      case "clear-all": {
        // Esvazia o conteúdo de todos os buckets (os buckets continuam existindo)
        let removed = 0;
        const errors: string[] = [];
        for (const b of await listBuckets(cfg)) {
          try {
            const top = await listFolder(cfg, b.name, "");
            if (!top.length) continue;
            removed += await removePaths(cfg, b.name, top.map((e) => e.path));
            // segunda passagem para resíduos de pastas/placeholders
            const again = await listFolder(cfg, b.name, "");
            if (again.length) removed += await removePaths(cfg, b.name, again.map((e) => e.path));
          } catch (e) {
            errors.push(`${b.name}: ${e instanceof Error ? e.message : String(e)}`);
          }
        }
        invalidateLiveCache();
        if (errors.length) return NextResponse.json({ ok: false, removed, errors }, { status: 207 });
        return NextResponse.json({ ok: true, removed });
      }
      case "create-folder": {
        const folder = cleanPath(body.folder);
        if (!bucket || !folder) return fail("bucket and folder required", 400);
        await createFolder(cfg, bucket, folder);
        invalidateLiveCache();
        return NextResponse.json({ ok: true });
      }
      case "delete": {
        const paths = (Array.isArray(body.paths) ? body.paths : []).map(cleanPath).filter(Boolean);
        if (!bucket || !paths.length) return fail("bucket and paths required", 400);
        const n = await removePaths(cfg, bucket, paths);
        invalidateLiveCache();
        return NextResponse.json({ ok: true, removed: n });
      }
      case "sign": {
        const path = cleanPath(body.path);
        if (!bucket || !path) return fail("bucket and path required", 400);
        const uploadUrl = await signedUpload(cfg, bucket, path);
        invalidateLiveCache();
        return NextResponse.json({ uploadUrl, publicUrl: publicUrl(cfg, bucket, path), path });
      }
      case "put-text": {
        const path = cleanPath(body.path);
        if (!bucket || !path) return fail("bucket and path required", 400);
        const text = typeof body.text === "string" ? body.text : "";
        if (text.length > 2_000_000) return fail("conteúdo muito grande", 400);
        await uploadObject(cfg, bucket, path, text, "application/json", true);
        invalidateLiveCache();
        return NextResponse.json({ ok: true, path });
      }
      case "apply-user-json": {
        const path = cleanPath(body.path);
        if (!bucket || !path) return fail("bucket and path required", 400);
        const parts = path.split("/");
        const file = parts[parts.length - 1] || "";
        const sid = parts.length >= 2 ? parts[0] : "";
        if (!sid || !/^[0-9a-f-]{36}$/i.test(sid)) return fail("caminho deve ser <sessionId>/progresso.json ou dados.json", 400);
        if (file !== "progresso.json" && file !== "dados.json") return fail("só progresso.json ou dados.json podem aplicar no D1", 400);
        let data: Record<string, unknown>;
        if (typeof body.text === "string" && body.text.trim()) {
          try { data = JSON.parse(body.text); } catch { return fail("JSON inválido", 400); }
        } else {
          const r = await downloadObject(cfg, bucket, path);
          if (!r.ok) return fail("arquivo não encontrado", 404);
          try { data = JSON.parse(await r.text()); } catch { return fail("JSON inválido no storage", 400); }
        }
        const kind = file === "dados.json" ? "dados" : "progresso";
        await applyUserBackup(sid, kind, data);
        if (typeof body.text === "string" && body.text.trim()) {
          await uploadObject(cfg, bucket, path, body.text, "application/json", true);
        }
        await backupUser(sid, true);
        return NextResponse.json({ ok: true, applied: kind, session_id: sid });
      }
      default:
        return fail("ação inválida", 400);
    }
  } catch (e) {
    return fail(e);
  }
}
