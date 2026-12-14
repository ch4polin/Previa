import { queryFirst } from "@/lib/db";
import { getLandingBySlug } from "@/lib/landing-pages";
import { downloadObject, getSbConfig } from "@/lib/supabase";

export const dynamic = "force-dynamic";

/** Foto de perfil da landing, servida pelo servidor (bucket público ou privado). */
export async function GET(req: Request) {
  const slug = new URL(req.url).searchParams.get("slug");
  const row = slug
    ? await getLandingBySlug(slug).catch(() => null)
    : await queryFirst<{ profile_photo_url: string | null }>("SELECT profile_photo_url FROM site_settings LIMIT 1").catch(() => null);
  const url = row?.profile_photo_url;
  if (!url) return new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });
  try {
    const cfg = await getSbConfig();
    const m = cfg && url.startsWith(`${cfg.url}/storage/v1/object/public/`)
      ? url.slice(`${cfg.url}/storage/v1/object/public/`.length).split(/[?#]/)[0].split("/")
      : null;
    if (cfg && m && m.length > 1) {
      const r = await downloadObject(cfg, decodeURIComponent(m[0]), m.slice(1).map(decodeURIComponent).join("/"));
      return new Response(r.body, {
        headers: {
          "Content-Type": r.headers.get("content-type") || "image/jpeg",
          "Cache-Control": "public, max-age=300",
        },
      });
    }
  } catch {
    /* cai para o redirecionamento abaixo */
  }
  return Response.redirect(new URL(url, req.url).toString(), 302);
}
