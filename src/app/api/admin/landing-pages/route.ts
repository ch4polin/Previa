import { NextResponse } from "next/server";
import { assertAdmin } from "@/lib/auth";
import { exec, queryAll, queryFirst } from "@/lib/db";
import { cleanSlug, parseButtons, slugError, type LandingPageRow } from "@/lib/landing-pages";

export const dynamic = "force-dynamic";

const no = () => NextResponse.json({ error: "unauthorized" }, { status: 401 });
const bad = (m: string, s = 400) => NextResponse.json({ error: m }, { status: s });
const view = (r: LandingPageRow) => ({ ...r, is_active: !!r.is_active, buttons: parseButtons(r.buttons) });
const txt = (v: unknown, max: number, d = "") => (typeof v === "string" ? v.trim().slice(0, max) : d);

async function slugTaken(slug: string, exceptId = "") {
  return !!(await queryFirst("SELECT id FROM landing_pages WHERE slug = ? AND id <> ?", slug, exceptId));
}

export async function GET(req: Request) {
  if (!(await assertAdmin(req))) return no();
  try {
    const rows = await queryAll<LandingPageRow>("SELECT * FROM landing_pages ORDER BY created_at DESC");
    return NextResponse.json({ pages: rows.map(view) });
  } catch (e) {
    return bad(e instanceof Error ? e.message : String(e), 500);
  }
}

// Cria uma landing: { slug, profile_name }
export async function POST(req: Request) {
  if (!(await assertAdmin(req))) return no();
  try {
    const b = await req.json().catch(() => ({}));
    const slug = cleanSlug(b.slug);
    const err = slugError(slug);
    if (err) return bad(err);
    if (await slugTaken(slug)) return bad("Esse slug já está em uso", 409);
    const id = crypto.randomUUID();
    const src = b.clone_from ? await queryFirst<LandingPageRow>("SELECT * FROM landing_pages WHERE id = ?", String(b.clone_from)) : null;
    if (b.clone_from && !src) return bad("Landing de origem não encontrada", 404);
    if (src) {
      await exec(
        "INSERT INTO landing_pages (id, slug, profile_name, profile_photo_url, badge_text, preview_text, footer_text, terms_text, cta_title, buttons, is_active) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
        id, slug, src.profile_name, src.profile_photo_url, src.badge_text, src.preview_text, src.footer_text, src.terms_text, src.cta_title, src.buttons, src.is_active
      );
    } else {
      await exec("INSERT INTO landing_pages (id, slug, profile_name) VALUES (?, ?, ?)", id, slug, txt(b.profile_name, 80) || "VIPFlix");
    }
    const row = await queryFirst<LandingPageRow>("SELECT * FROM landing_pages WHERE id = ?", id);
    return NextResponse.json({ page: row && view(row) });
  } catch (e) {
    return bad(e instanceof Error ? e.message : String(e), 500);
  }
}

// Atualiza uma landing
export async function PUT(req: Request) {
  if (!(await assertAdmin(req))) return no();
  try {
    const b = await req.json().catch(() => ({}));
    const id = String(b.id || "");
    const cur = await queryFirst<LandingPageRow>("SELECT * FROM landing_pages WHERE id = ?", id);
    if (!cur) return bad("Landing não encontrada", 404);
    const slug = b.slug !== undefined ? cleanSlug(b.slug) : cur.slug;
    const err = slugError(slug);
    if (err) return bad(err);
    if (await slugTaken(slug, id)) return bad("Esse slug já está em uso", 409);
    await exec(
      `UPDATE landing_pages SET slug = ?, profile_name = ?, profile_photo_url = ?, badge_text = ?, preview_text = ?, footer_text = ?, terms_text = ?, cta_title = ?, buttons = ?, is_active = ?, updated_at = datetime('now') WHERE id = ?`,
      slug,
      txt(b.profile_name, 80, cur.profile_name) || "VIPFlix",
      b.profile_photo_url === undefined ? cur.profile_photo_url : b.profile_photo_url ? String(b.profile_photo_url).slice(0, 1000) : null,
      txt(b.badge_text, 60, cur.badge_text),
      txt(b.preview_text, 200, cur.preview_text),
      txt(b.footer_text, 300, cur.footer_text),
      txt(b.terms_text, 100, cur.terms_text),
      txt(b.cta_title, 30, cur.cta_title) || "PRÉVIAS",
      b.buttons === undefined ? cur.buttons : JSON.stringify(parseButtons(b.buttons)),
      b.is_active === undefined ? cur.is_active : b.is_active ? 1 : 0,
      id
    );
    const row = await queryFirst<LandingPageRow>("SELECT * FROM landing_pages WHERE id = ?", id);
    return NextResponse.json({ page: row && view(row) });
  } catch (e) {
    return bad(e instanceof Error ? e.message : String(e), 500);
  }
}

export async function DELETE(req: Request) {
  if (!(await assertAdmin(req))) return no();
  const id = new URL(req.url).searchParams.get("id") || "";
  if (!id) return bad("id required");
  await exec("DELETE FROM landing_pages WHERE id = ?", id);
  return NextResponse.json({ ok: true });
}
