import { NextResponse } from "next/server";
import { assertAdmin } from "@/lib/auth";
import { exec, queryAll, queryFirst, slugify, updateById, withBools } from "@/lib/db";

const unauthorized = () => NextResponse.json({ error: "unauthorized" }, { status: 401 });
const fail = (e: unknown, status = 500) =>
  NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status });

export async function GET(req: Request) {
  if (!(await assertAdmin(req))) return unauthorized();
  try {
    const rows = await queryAll("SELECT * FROM content_categories ORDER BY position ASC, created_at ASC");
    return NextResponse.json({ categories: rows.map(withBools) });
  } catch (e) {
    return fail(e);
  }
}

export async function POST(req: Request) {
  if (!(await assertAdmin(req))) return unauthorized();
  try {
    const body = await req.json();
    const name = String(body.name || "").trim();
    if (!name) return fail("name required", 400);
    const base = slugify(String(body.slug || name));
    let slug = base;
    for (let i = 2; await queryFirst("SELECT 1 AS x FROM content_categories WHERE slug = ?", slug); i++) {
      slug = `${base}-${i}`;
    }
    const id = crypto.randomUUID();
    await exec(
      `INSERT INTO content_categories (id, name, slug, description, cover_url, position, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      id,
      name,
      slug,
      body.description || null,
      body.cover_url || null,
      Number(body.position) || 0,
      body.is_active === false ? 0 : 1
    );
    const row = await queryFirst("SELECT * FROM content_categories WHERE id = ?", id);
    return NextResponse.json({ category: row && withBools(row) });
  } catch (e) {
    return fail(e);
  }
}

export async function PATCH(req: Request) {
  if (!(await assertAdmin(req))) return unauthorized();
  try {
    const body = await req.json();
    if (!body.id) return fail("id required", 400);
    await updateById("content_categories", body.id, body, [
      "name",
      "slug",
      "description",
      "cover_url",
      "position",
      "is_active",
    ]);
    const row = await queryFirst("SELECT * FROM content_categories WHERE id = ?", body.id);
    return NextResponse.json({ category: row && withBools(row) });
  } catch (e) {
    return fail(e);
  }
}

export async function DELETE(req: Request) {
  if (!(await assertAdmin(req))) return unauthorized();
  try {
    const id = new URL(req.url).searchParams.get("id");
    if (!id) return fail("id required", 400);
    await exec("UPDATE media_contents SET category_id = NULL WHERE category_id = ?", id);
    await exec("DELETE FROM content_categories WHERE id = ?", id);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return fail(e);
  }
}
