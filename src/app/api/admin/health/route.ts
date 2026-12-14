import { NextResponse } from "next/server";
import { assertAdmin } from "@/lib/auth";
import { queryFirst } from "@/lib/db";
import { getGateway } from "@/lib/syncpay";
import { getSbConfig } from "@/lib/supabase";

export const dynamic = "force-dynamic";

// Resumo do que está salvo no banco D1 (para o painel mostrar "conectado" em vez de pedir de novo)
export async function GET(req: Request) {
  if (!(await assertAdmin(req))) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const out: Record<string, unknown> = {};
  try {
    const c = await queryFirst<Record<string, number>>(
      `SELECT (SELECT COUNT(*) FROM media_contents) AS media,
              (SELECT COUNT(*) FROM content_categories) AS categories,
              (SELECT COUNT(*) FROM checklist_cards) AS cards,
              (SELECT COUNT(*) FROM plans WHERE is_active = 1) AS plans,
              (SELECT COUNT(*) FROM user_profiles) AS users,
              (SELECT COUNT(*) FROM payments WHERE status = 'paid') AS paid`
    );
    const prof = await queryFirst<{ profile_name: string; profile_photo_url: string | null }>(
      "SELECT profile_name, profile_photo_url FROM site_settings LIMIT 1"
    );
    const footer = await queryFirst<{ v: string }>("SELECT v FROM app_kv WHERE k = 'footer_text'");
    out.d1 = { ok: true, counts: c };
    out.profile = { name: prof?.profile_name || "", photo: !!prof?.profile_photo_url, footer: !!footer?.v };
  } catch (e) {
    out.d1 = { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
  const g = await getGateway().catch(() => null);
  out.syncpay = { configured: !!g, hint: g ? "••••" + g.client_id.slice(-4) : "" };
  const sb = await getSbConfig().catch(() => null);
  out.supabase = { configured: !!sb, url: sb?.url || "", bucket: sb?.bucket || "" };
  return NextResponse.json(out);
}
