import { exec, queryFirst } from "@/lib/db";
import { NATIVE_BUCKETS, NATIVE_NAMES } from "@/lib/native-buckets";

// Integração com o Supabase Storage via API REST (sem dependências extras).
// Conexão: URL do projeto + token de API (service_role / secret key).

export interface SbConfig {
  url: string;
  token: string;
  bucket: string | null;
}

export interface SbBucket {
  id: string;
  name: string;
  public: boolean;
}

export interface SbEntry {
  name: string;
  path: string;
  isFolder: boolean;
  size: number;
  mimetype: string;
  created_at: string | null;
}

const PLACEHOLDER = ".emptyFolderPlaceholder";
const VIDEO_EXT = /\.(mp4|webm|mov|m4v|ogg|ogv|mkv)$/i;
const IMAGE_EXT = /\.(jpe?g|png|gif|webp|avif|bmp|svg)$/i;

export function mediaTypeOf(name: string, mimetype?: string): "video" | "photo" | null {
  if (mimetype?.startsWith("video/") || VIDEO_EXT.test(name)) return "video";
  if (mimetype?.startsWith("image/") || IMAGE_EXT.test(name)) return "photo";
  return null;
}

export function normalizeUrl(u: string): string {
  let s = u.trim().replace(/\/+$/, "");
  if (s && !/^https?:\/\//i.test(s)) s = "https://" + s;
  return s.replace(/\/storage\/v1$/i, "");
}

export async function getSbConfig(): Promise<SbConfig | null> {
  try {
    const row = await queryFirst<{ url: string; token: string }>(
      "SELECT url, token FROM supabase_config WHERE id = 'main'"
    );
    if (row?.url && row?.token) return { url: row.url, token: row.token, bucket: NATIVE_BUCKETS.dashboard };
  } catch {
    /* tabela indisponível: tenta variáveis de ambiente */
  }
  const url = process.env.SUPABASE_URL;
  const token = process.env.SUPABASE_SERVICE_KEY;
  if (url && token) return { url: normalizeUrl(url), token, bucket: NATIVE_BUCKETS.dashboard };
  return null;
}

export async function saveSbConfig(c: SbConfig): Promise<void> {
  await exec(
    `INSERT INTO supabase_config (id, url, token, bucket, updated_at)
     VALUES ('main', ?, ?, ?, datetime('now'))
     ON CONFLICT(id) DO UPDATE SET url = excluded.url, token = excluded.token,
       bucket = excluded.bucket, updated_at = excluded.updated_at`,
    c.url,
    c.token,
    c.bucket
  );
}

export async function clearSbConfig(): Promise<void> {
  await exec("DELETE FROM supabase_config WHERE id = 'main'");
}

const enc = (p: string) => p.split("/").map(encodeURIComponent).join("/");

async function sb(cfg: SbConfig, path: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${cfg.token}`);
  headers.set("apikey", cfg.token);
  const r = await fetch(`${cfg.url}/storage/v1${path}`, { ...init, headers });
  if (!r.ok) {
    let detail = "";
    try {
      const j = (await r.json()) as { message?: string; error?: string };
      detail = j.message || j.error || "";
    } catch {
      /* sem corpo JSON */
    }
    throw new Error(`Supabase ${r.status}${detail ? ": " + detail : ""}`);
  }
  return r;
}

const jsonInit = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

export function publicUrl(cfg: SbConfig, bucket: string, path: string): string {
  return `${cfg.url}/storage/v1/object/public/${encodeURIComponent(bucket)}/${enc(path)}`;
}

/** Baixa um objeto com a chave do servidor (funciona mesmo com bucket privado). */
export async function downloadObject(cfg: SbConfig, bucket: string, path: string): Promise<Response> {
  return sb(cfg, `/object/${encodeURIComponent(bucket)}/${enc(path)}`);
}

export async function listBuckets(cfg: SbConfig): Promise<SbBucket[]> {
  const r = await sb(cfg, "/bucket");
  const rows = (await r.json()) as { id: string; name: string; public: boolean }[];
  return rows.map((b) => ({ id: b.id, name: b.name, public: !!b.public }));
}

export async function createBucket(cfg: SbConfig, name: string, isPublic: boolean): Promise<void> {
  await sb(cfg, "/bucket", jsonInit("POST", { id: name, name, public: isPublic }));
}

export async function setBucketPublic(cfg: SbConfig, name: string, isPublic: boolean): Promise<void> {
  await sb(cfg, `/bucket/${encodeURIComponent(name)}`, jsonInit("PUT", { public: isPublic }));
}

export async function deleteBucket(cfg: SbConfig, name: string): Promise<void> {
  // O "empty" do Supabase é assíncrono em buckets grandes: apaga os arquivos antes de remover o bucket.
  const root = await listFilesDeep(cfg, name, "");
  for (let i = 0; i < root.length; i += 100) {
    await sb(cfg, `/object/${encodeURIComponent(name)}`, jsonInit("DELETE", { prefixes: root.slice(i, i + 100) }));
  }
  await sb(cfg, `/bucket/${encodeURIComponent(name)}`, { method: "DELETE" });
}

/** Cria os buckets nativos que faltarem e garante que sejam públicos. Devolve a lista atualizada. */
export async function ensureNativeBuckets(cfg: SbConfig, have: SbBucket[]): Promise<SbBucket[]> {
  let changed = false;
  for (const name of NATIVE_NAMES) {
    const found = have.find((b) => b.name === name);
    if (found?.public) continue;
    try {
      if (found) await setBucketPublic(cfg, name, true);
      else await createBucket(cfg, name, true);
      changed = true;
    } catch {
      /* tenta de novo no próximo acesso ao painel */
    }
  }
  return changed ? listBuckets(cfg) : have;
}

/** Lista um nível (pasta) do bucket: pastas e arquivos. */
export async function listFolder(cfg: SbConfig, bucket: string, prefix = ""): Promise<SbEntry[]> {
  const out: SbEntry[] = [];
  for (let offset = 0; ; offset += 1000) {
    const r = await sb(
      cfg,
      `/object/list/${encodeURIComponent(bucket)}`,
      jsonInit("POST", {
        prefix,
        limit: 1000,
        offset,
        sortBy: { column: "created_at", order: "desc" },
      })
    );
    const rows = (await r.json()) as {
      name: string;
      id: string | null;
      created_at: string | null;
      metadata: { size?: number; mimetype?: string } | null;
    }[];
    for (const o of rows) {
      if (o.name === PLACEHOLDER) continue;
      out.push({
        name: o.name,
        path: prefix ? `${prefix}/${o.name}` : o.name,
        isFolder: o.id === null,
        size: o.metadata?.size || 0,
        mimetype: o.metadata?.mimetype || "",
        created_at: o.created_at,
      });
    }
    if (rows.length < 1000) break;
  }
  return out;
}

/** Todos os arquivos (recursivo) abaixo de um prefixo, incluindo placeholders. */
async function listFilesDeep(cfg: SbConfig, bucket: string, prefix: string, depth = 0): Promise<string[]> {
  const paths: string[] = [];
  for (let offset = 0; ; offset += 1000) {
    const r = await sb(
      cfg,
      `/object/list/${encodeURIComponent(bucket)}`,
      jsonInit("POST", { prefix, limit: 1000, offset })
    );
    const rows = (await r.json()) as { name: string; id: string | null }[];
    for (const o of rows) {
      const p = prefix ? `${prefix}/${o.name}` : o.name;
      if (o.id === null) {
        if (depth < 6) paths.push(...(await listFilesDeep(cfg, bucket, p, depth + 1)));
      } else paths.push(p);
    }
    if (rows.length < 1000) break;
  }
  return paths;
}

export async function removePaths(cfg: SbConfig, bucket: string, paths: string[]): Promise<number> {
  let total = 0;
  for (const p of paths) {
    const clean = p.replace(/^\/+|\/+$/g, "");
    if (!clean) continue;
    // Pasta: apaga tudo que há dentro (incluindo o placeholder); arquivo: apaga ele mesmo
    const inside = await listFilesDeep(cfg, bucket, clean);
    const targets = inside.length ? inside : [clean];
    for (let i = 0; i < targets.length; i += 100) {
      await sb(cfg, `/object/${encodeURIComponent(bucket)}`, jsonInit("DELETE", { prefixes: targets.slice(i, i + 100) }));
    }
    total += targets.length;
  }
  return total;
}

export async function createFolder(cfg: SbConfig, bucket: string, folder: string): Promise<void> {
  const path = `${folder.replace(/^\/+|\/+$/g, "")}/${PLACEHOLDER}`;
  const fd = new FormData();
  fd.append("cacheControl", "3600");
  fd.append("", new Blob([""], { type: "text/plain" }));
  await sb(cfg, `/object/${encodeURIComponent(bucket)}/${enc(path)}`, {
    method: "POST",
    headers: { "x-upsert": "true" },
    body: fd,
  });
}

/** Envio pelo servidor (arquivos pequenos, como fotos de perfil). */
export async function uploadObject(cfg: SbConfig, bucket: string, path: string, body: ArrayBuffer | string, type: string, upsert = false): Promise<void> {
  await sb(cfg, `/object/${encodeURIComponent(bucket)}/${enc(path)}`, {
    method: "POST",
    headers: upsert ? { "Content-Type": type, "x-upsert": "true" } : { "Content-Type": type },
    body,
  });
}

/** URL assinada para o navegador enviar o arquivo direto ao Supabase (sem passar pelo Worker). */
export async function signedUpload(cfg: SbConfig, bucket: string, path: string): Promise<string> {
  const r = await sb(cfg, `/object/upload/sign/${encodeURIComponent(bucket)}/${enc(path)}`, {
    method: "POST",
    headers: { "x-upsert": "false" },
  });
  const j = (await r.json()) as { url?: string };
  if (!j.url) throw new Error("Supabase não devolveu a URL de envio");
  const rel = j.url.startsWith("http") ? new URL(j.url).pathname + new URL(j.url).search : j.url;
  return `${cfg.url}/storage/v1${rel.replace(/^\/storage\/v1/, "")}`;
}

// ---------- Dashboard: sincronização ao vivo com o bucket ativo ----------

export function slugOf(input: string): string {
  return (
    input
      .toLowerCase()
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)/g, "") || "pasta"
  );
}

function prettify(name: string): string {
  const s = name.replace(/[-_]+/g, " ").trim();
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : name;
}

function titleOf(file: string): string {
  return prettify(file.replace(/\.[^.]+$/, "").replace(/^\d{10,}-/, ""));
}

export interface SbFolderMedia {
  folder: string;
  items: { path: string; name: string; type: "video" | "photo"; url: string; created_at: string | null }[];
}

let cache: { key: string; at: number; data: SbFolderMedia[] } | null = null;
const TTL_MS = 15_000;

/** Pastas e arquivos de mídia do bucket ativo (pasta raiz = folder ""). Cache curto. */
export async function liveMedia(cfg: SbConfig): Promise<SbFolderMedia[]> {
  if (!cfg.bucket) return [];
  const key = `${cfg.url}|${cfg.bucket}`;
  if (cache && cache.key === key && Date.now() - cache.at < TTL_MS) return cache.data;
  const bucket = cfg.bucket;
  const groups: SbFolderMedia[] = [];
  const collect = async (prefix: string, top: string, depth: number) => {
    const rows = await listFolder(cfg, bucket, prefix);
    let g = groups.find((x) => x.folder === top);
    for (const e of rows) {
      if (e.isFolder) {
        if (depth < 3) await collect(e.path, top || e.name, depth + 1);
        continue;
      }
      const type = mediaTypeOf(e.name, e.mimetype);
      if (!type) continue;
      if (!g) {
        g = { folder: top, items: [] };
        groups.push(g);
      }
      g.items.push({ path: e.path, name: e.name, type, url: publicUrl(cfg, bucket, e.path), created_at: e.created_at });
    }
  };
  await collect("", "", 0);
  cache = { key, at: Date.now(), data: groups };
  return groups;
}

export function invalidateLiveCache() {
  cache = null;
}

export { prettify, titleOf };

/** Caminho do objeto dentro do bucket, se a URL pública pertencer a ele (senão null). */
export function sbPathOf(cfg: SbConfig, bucket: string, url: string | null | undefined): string | null {
  if (!url) return null;
  const base = `${cfg.url}/storage/v1/object/public/${encodeURIComponent(bucket)}/`;
  if (!url.startsWith(base)) return null;
  try {
    return decodeURIComponent(url.slice(base.length).split(/[?#]/)[0]);
  } catch {
    return null;
  }
}
