import { NextResponse } from "next/server";
import { queryAll } from "@/lib/db";
import { findAccess, stateOf } from "@/lib/access";
import { getCatalog } from "@/lib/catalog";

export const dynamic = "force-dynamic";

type Counter = { media_id: string; n: number };

// Feed da rede: catálogo + curtidas, comentários e visualizações, já com a pontuação de "Em alta".
export async function GET(req: Request) {
  try {
    const a = await findAccess(req);
    const st = stateOf(a);
    if (!a || !st.allowed) return NextResponse.json({ categories: [], media: [], locked: true }, { status: 402 });

    const [catalog, likes, comments, views, mine, seenRows, savedRows] = await Promise.all([
      getCatalog(),
      queryAll<Counter>("SELECT media_id, COUNT(*) AS n FROM media_likes GROUP BY media_id"),
      queryAll<Counter>("SELECT media_id, COUNT(*) AS n FROM media_comments WHERE is_hidden = 0 GROUP BY media_id"),
      queryAll<{ media_id: string; v: number; c: number }>(
        "SELECT media_id, COALESCE(SUM(views),0) AS v, COALESCE(SUM(completed),0) AS c FROM media_views GROUP BY media_id"
      ),
      queryAll<{ media_id: string }>("SELECT media_id FROM media_likes WHERE session_id = ?", a.session_id),
      queryAll<{ media_id: string }>("SELECT media_id FROM media_views WHERE session_id = ? AND views > 0", a.session_id),
      queryAll<{ media_id: string }>("SELECT media_id FROM media_saves WHERE session_id = ?", a.session_id),
    ]);

    const L = new Map(likes.map((r): [string, number] => [r.media_id, Number(r.n)]));
    const C = new Map(comments.map((r): [string, number] => [r.media_id, Number(r.n)]));
    const V = new Map(views.map((r): [string, { v: number; c: number }] => [r.media_id, { v: Number(r.v), c: Number(r.c) }]));
    const M = new Set(mine.map((r) => r.media_id));
    const SV = new Set(savedRows.map((r) => r.media_id));
    const S = new Set(seenRows.map((r) => r.media_id));
    const now = Date.now();

    const media = (catalog.media as Record<string, unknown>[]).map((m) => {
      const id = String(m.id);
      const likesN = L.get(id) || 0;
      const commentsN = C.get(id) || 0;
      const viewsN = V.get(id)?.v || 0;
      const doneN = V.get(id)?.c || 0;
      const when = Date.parse(String(m.published_at || "")) || now;
      const ageDays = Math.max(0, (now - when) / 86400000);
      // só engajamento real (curtidas, comentários, views) com queda suave pela idade; destaque não entra no Em alta
      const score = (likesN * 3 + commentsN * 4 + viewsN + doneN * 2) / Math.pow(1 + ageDays / 7, 0.6);
      return { ...m, likes: likesN, comments: commentsN, views: viewsN, liked: M.has(id), saved: SV.has(id), seen: S.has(id), score: Math.round(score * 100) / 100 };
    });
    return NextResponse.json({ categories: catalog.categories, media });
  } catch {
    return NextResponse.json({ categories: [], media: [], error: "db_unavailable" });
  }
}
