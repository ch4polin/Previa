import { NextResponse } from "next/server";
import { findAccess } from "@/lib/access";
import { queryAll } from "@/lib/db";
import { activeFeedAds, getAdsCfg, pickForSlots, toPublic } from "@/lib/ads";

export const dynamic = "force-dynamic";

// GET ?slots=N → configuração do contador e o anúncio sorteado para cada espaço do feed (ou null).
export async function GET(req: Request) {
  try {
    const a = await findAccess(req);
    const cfg = await getAdsCfg();
    const slots = Math.min(40, Math.max(0, Math.floor(Number(new URL(req.url).searchParams.get("slots")) || 0)));
    if (!cfg.enabled || !slots) return NextResponse.json({ enabled: cfg.enabled, every: cfg.every, ads: [] });
    const picks = pickForSlots(await activeFeedAds(), slots);
    const ids = [...new Set(picks.filter(Boolean).map((p) => p!.id))];
    const mine = new Map<string, Set<string>>();
    if (a && ids.length) {
      const rows = await queryAll<{ ad_id: string; type: string }>(
        `SELECT ad_id, type FROM ad_reactions WHERE session_id = ? AND ad_id IN (${ids.map(() => "?").join(",")})`,
        a.session_id,
        ...ids
      );
      for (const r of rows) mine.set(r.ad_id, (mine.get(r.ad_id) || new Set()).add(r.type));
    }
    return NextResponse.json({
      enabled: true,
      every: cfg.every,
      ads: picks.map((p) => (p ? toPublic(p, !!mine.get(p.id)?.has("like"), !!mine.get(p.id)?.has("save")) : null)),
    });
  } catch (e) {
    return NextResponse.json({ enabled: false, every: 5, ads: [], error: e instanceof Error ? e.message : String(e) });
  }
}
