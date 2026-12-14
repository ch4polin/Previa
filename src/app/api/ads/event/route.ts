import { NextResponse } from "next/server";
import { findAccess } from "@/lib/access";
import { exec, queryFirst } from "@/lib/db";
import { ensurePlayerAdRow } from "@/lib/ads";

export const dynamic = "force-dynamic";

const COL: Record<string, string> = { impression: "impressions", click: "clicks", share: "shares", complete: "completes", skip: "skips" };

// POST { id, type } → conta impressão, clique, compartilhamento (1 por pessoa), anúncio assistido ou pulado.
export async function POST(req: Request) {
  try {
    const a = await findAccess(req);
    if (!a) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    const b = await req.json().catch(() => ({}));
    const id = String(b.id || "");
    const type = String(b.type || "");
    const col = COL[type];
    if (!id || !col) return NextResponse.json({ error: "dados" }, { status: 400 });
    if (id === "player-ad") await ensurePlayerAdRow();
    if (!(await queryFirst("SELECT 1 AS x FROM ad_campaigns WHERE id = ?", id))) return NextResponse.json({ error: "anúncio" }, { status: 404 });
    if (type === "share") {
      if (await queryFirst("SELECT 1 AS x FROM ad_reactions WHERE ad_id = ? AND session_id = ? AND type = 'share'", id, a.session_id)) return NextResponse.json({ ok: true, counted: false });
      await exec("INSERT OR IGNORE INTO ad_reactions (ad_id, session_id, type, created_at) VALUES (?, ?, 'share', ?)", id, a.session_id, new Date().toISOString());
    }
    await exec(`UPDATE ad_campaigns SET ${col} = ${col} + 1 WHERE id = ?`, id);
    return NextResponse.json({ ok: true, counted: true });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
