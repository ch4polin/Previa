import { NextResponse } from "next/server";
import { assertAdmin } from "@/lib/auth";
import { exec, queryAll, queryFirst, updateById, withBools } from "@/lib/db";

const unauthorized = () => NextResponse.json({ error: "unauthorized" }, { status: 401 });
const fail = (e: unknown, status = 500) =>
  NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status });

export async function GET(req: Request) {
  if (!(await assertAdmin(req))) return unauthorized();
  try {
    const [settings, buttons] = await Promise.all([
      queryFirst("SELECT * FROM site_settings LIMIT 1"),
      queryAll("SELECT * FROM landing_buttons ORDER BY position ASC, created_at ASC"),
    ]);
    return NextResponse.json({ settings, buttons: buttons.map(withBools) });
  } catch (e) {
    return fail(e);
  }
}

// Atualiza o perfil exibido na landing
export async function PUT(req: Request) {
  if (!(await assertAdmin(req))) return unauthorized();
  try {
    const body = await req.json();
    const name = String(body.profile_name ?? "").trim();
    const photo = body.profile_photo_url ? String(body.profile_photo_url) : null;
    const current = await queryFirst<{ id: string }>("SELECT id FROM site_settings LIMIT 1");
    if (current) {
      await exec(
        "UPDATE site_settings SET profile_name = ?, profile_photo_url = ?, updated_at = datetime('now') WHERE id = ?",
        name,
        photo,
        current.id
      );
    } else {
      await exec(
        "INSERT INTO site_settings (id, profile_name, profile_photo_url) VALUES (?, ?, ?)",
        crypto.randomUUID(),
        name,
        photo
      );
    }
    const settings = await queryFirst("SELECT * FROM site_settings LIMIT 1");
    return NextResponse.json({ settings });
  } catch (e) {
    return fail(e);
  }
}

export async function POST(req: Request) {
  if (!(await assertAdmin(req))) return unauthorized();
  try {
    const body = await req.json();
    const title = String(body.title || "").trim();
    if (!title) return fail("title required", 400);
    const id = crypto.randomUUID();
    await exec(
      `INSERT INTO landing_buttons (id, title, url, icon, position, is_active, is_special)
       VALUES (?, ?, ?, ?, ?, ?, 0)`,
      id,
      title,
      body.url ? String(body.url).trim() : null,
      body.icon || "link",
      Number(body.position) || 0,
      body.is_active === false ? 0 : 1
    );
    const row = await queryFirst("SELECT * FROM landing_buttons WHERE id = ?", id);
    return NextResponse.json({ button: row && withBools(row) });
  } catch (e) {
    return fail(e);
  }
}

export async function PATCH(req: Request) {
  if (!(await assertAdmin(req))) return unauthorized();
  try {
    const body = await req.json();
    if (!body.id) return fail("id required", 400);
    await updateById("landing_buttons", body.id, body, ["title", "url", "icon", "position", "is_active"]);
    const row = await queryFirst("SELECT * FROM landing_buttons WHERE id = ?", body.id);
    return NextResponse.json({ button: row && withBools(row) });
  } catch (e) {
    return fail(e);
  }
}

export async function DELETE(req: Request) {
  if (!(await assertAdmin(req))) return unauthorized();
  try {
    const id = new URL(req.url).searchParams.get("id");
    if (!id) return fail("id required", 400);
    const btn = await queryFirst<{ is_special: number }>("SELECT is_special FROM landing_buttons WHERE id = ?", id);
    if (btn?.is_special) return fail("O botão PRÉVIAS não pode ser excluído", 400);
    await exec("DELETE FROM landing_buttons WHERE id = ?", id);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return fail(e);
  }
}
