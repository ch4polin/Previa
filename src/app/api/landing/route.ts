import { NextResponse } from "next/server";
import { queryAll, queryFirst, withBools } from "@/lib/db";
import { getLandingBySlug, parseButtons } from "@/lib/landing-pages";

export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store, max-age=0" };

export async function GET(req: Request) {
  try {
    const slug = new URL(req.url).searchParams.get("slug");
    if (slug) {
      const pg = await getLandingBySlug(slug);
      if (!pg) return NextResponse.json({ settings: null, buttons: [], notFound: true }, { status: 404, headers: NO_STORE });
      return NextResponse.json({
        settings: {
          profile_name: pg.profile_name,
          profile_photo_url: pg.profile_photo_url ? `/api/landing/photo?slug=${encodeURIComponent(pg.slug)}&v=${encodeURIComponent(pg.updated_at)}` : null,
        },
        buttons: [
          { id: "previas", title: pg.cta_title || "PRÉVIAS", icon: "play", is_special: true },
          ...parseButtons(pg.buttons).map((b, i) => ({ id: "b" + i, title: b.title, url: b.url, icon: b.icon, is_special: false })),
        ],
        footer_text: pg.footer_text,
        badge_text: pg.badge_text,
        preview_text: pg.preview_text,
        terms_text: pg.terms_text,
      }, { headers: NO_STORE });
    }
    const [settings, buttons] = await Promise.all([
      queryFirst("SELECT profile_name, profile_bio, profile_photo_url, updated_at FROM site_settings LIMIT 1"),
      queryAll("SELECT id, title, url, icon, is_special FROM landing_buttons WHERE is_active = 1 ORDER BY position ASC"),
    ]);
    const st = settings as { profile_photo_url?: string | null; updated_at?: string | null } | null;
    // A foto passa pelo servidor: funciona com bucket privado e nunca fica em cache antigo
    if (st?.profile_photo_url) st.profile_photo_url = "/api/landing/photo?v=" + encodeURIComponent(String(st.updated_at || Date.now()));
    const kv = async (k: string) => (await queryFirst<{ v: string }>("SELECT v FROM app_kv WHERE k = ?", k))?.v ?? null;
    return NextResponse.json({
      settings,
      buttons: buttons.map(withBools),
      footer_text: await kv("footer_text"),
      badge_text: await kv("landing_badge"),
      preview_text: await kv("landing_preview"),
      terms_text: await kv("landing_terms"),
    }, { headers: NO_STORE });
  } catch {
    return NextResponse.json({ settings: null, buttons: [] }, { headers: NO_STORE });
  }
}
