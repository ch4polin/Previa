import { NextResponse } from "next/server";
import { assertAdmin } from "@/lib/auth";
import { parseTags, tagsToString } from "@/lib/tags";
import { getSbConfig, removePaths, sbPathOf } from "@/lib/supabase";
import { DEFAULT_CAPTION, isCodeName } from "@/lib/caption";
import { exec, queryAll, queryFirst, updateById, withBools } from "@/lib/db";

const unauthorized = () => NextResponse.json({ error: "unauthorized" }, { status: 401 });
const fail = (e: unknown, status = 500) =>
  NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status });

export async function GET(req: Request) {
  if (!(await assertAdmin(req))) return unauthorized();
  try {
    const rows = await queryAll("SELECT * FROM media_contents ORDER BY position ASC, created_at DESC");
    return NextResponse.json({ media: rows.map(withBools) });
  } catch (e) {
    return fail(e);
  }
}

export async function POST(req: Request) {
  if (!(await assertAdmin(req))) return unauthorized();
  try {
    const body = await req.json();
    const file_url = String(body.file_url || "").trim();
    // Sem renomear: o título vem do nome do arquivo enviado
    const fromUrl = decodeURIComponent((file_url.split(/[?#]/)[0].split("/").pop() || "").replace(/\.[^.]+$/, "").replace(/^\d{10,}-/, "")).replace(/[-_]+/g, " ").trim();
    const type = body.type === "photo" ? "photo" : "video";
    // Legenda fixa quando o título vem vazio ou é só o código gerado no envio
    const given = String(body.title || "").trim();
    const title = given && !isCodeName(given) ? given : isCodeName(fromUrl) ? DEFAULT_CAPTION : fromUrl.charAt(0).toUpperCase() + fromUrl.slice(1);
    if (!file_url) return fail("file_url required", 400);
    const id = crypto.randomUUID();
    await exec(
      `INSERT INTO media_contents
        (id, title, description, type, file_url, cover_url, thumbnail_url, category_id, position, is_active, is_featured, tags)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      title,
      body.description || null,
      type,
      file_url,
      body.cover_url || null,
      body.thumbnail_url || body.cover_url || null,
      body.category_id || null,
      Number(body.position) || 0,
      body.is_active === false ? 0 : 1,
      body.is_featured ? 1 : 0,
      tagsToString(parseTags(body.tags))
    );
    const row = await queryFirst("SELECT * FROM media_contents WHERE id = ?", id);
    return NextResponse.json({ media: row && withBools(row) });
  } catch (e) {
    return fail(e);
  }
}

export async function PATCH(req: Request) {
  if (!(await assertAdmin(req))) return unauthorized();
  try {
    const body = await req.json();
    if (!body.id) return fail("id required", 400);
    if (body.tags !== undefined) body.tags = tagsToString(parseTags(body.tags));
    await updateById("media_contents", body.id, body, [
      "title",
      "description",
      "type",
      "file_url",
      "cover_url",
      "thumbnail_url",
      "category_id",
      "position",
      "is_active",
      "is_featured",
      "tags",
    ]);
    const row = await queryFirst("SELECT * FROM media_contents WHERE id = ?", body.id);
    return NextResponse.json({ media: row && withBools(row) });
  } catch (e) {
    return fail(e);
  }
}

export async function DELETE(req: Request) {
  if (!(await assertAdmin(req))) return unauthorized();
  try {
    const id = new URL(req.url).searchParams.get("id");
    if (!id) return fail("id required", 400);
    const row = await queryFirst<{ file_url: string; cover_url: string | null }>(
      "SELECT file_url, cover_url FROM media_contents WHERE id = ?",
      id
    );
    await exec("DELETE FROM media_contents WHERE id = ?", id);
    if (row) {
      try {
        // Arquivo no bucket do dashboard: apaga de lá também (evita sobra órfã).
        const cfg = await getSbConfig();
        const mName = cfg?.bucket || "";
        if (mName && cfg) {
          for (const u of [row.file_url, row.cover_url]) {
            const path = sbPathOf(cfg, mName, u);
            if (path && !path.includes("/")) await removePaths(cfg, mName, [path]);
          }
        }
      } catch {
        /* arquivo órfão não impede a exclusão */
      }

    }
    return NextResponse.json({ ok: true });
  } catch (e) {
    return fail(e);
  }
}
