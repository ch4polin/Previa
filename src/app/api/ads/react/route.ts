import { NextResponse } from "next/server";
import { findAccess } from "@/lib/access";
import { exec, queryFirst } from "@/lib/db";

export const dynamic = "force-dynamic";

const COL: Record<string, string> = { like: "likes", save: "saves" };

// POST { id, type: "like" | "save" } → liga/desliga a reação da pessoa e atualiza o contador.
export async function POST(req: Request) {
  try {
    const a = await findAccess(req);
    if (!a) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    const b = await req.json().catch(() => ({}));
    const id = String(b.id || "");
    const type = String(b.type || "");
    const col = COL[type];
    if (!id || !col) return NextResponse.json({ error: "dados" }, { status: 400 });
    if (!(await queryFirst("SELECT 1 AS x FROM ad_campaigns WHERE id = ? AND placement = 'feed'", id))) return NextResponse.json({ error: "anúncio" }, { status: 404 });
    const had = await queryFirst("SELECT 1 AS x FROM ad_reactions WHERE ad_id = ? AND session_id = ? AND type = ?", id, a.session_id, type);
    if (had) {
      await exec("DELETE FROM ad_reactions WHERE ad_id = ? AND session_id = ? AND type = ?", id, a.session_id, type);
      await exec(`UPDATE ad_campaigns SET ${col} = CASE WHEN ${col} > 0 THEN ${col} - 1 ELSE 0 END WHERE id = ?`, id);
    } else {
      await exec("INSERT OR IGNORE INTO ad_reactions (ad_id, session_id, type, created_at) VALUES (?, ?, ?, ?)", id, a.session_id, type, new Date().toISOString());
      await exec(`UPDATE ad_campaigns SET ${col} = ${col} + 1 WHERE id = ?`, id);
    }
    const n = await queryFirst<Record<string, number>>(`SELECT ${col} AS n FROM ad_campaigns WHERE id = ?`, id);
    return NextResponse.json({ ok: true, active: !had, count: n?.n ?? 0 });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
