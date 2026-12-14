import { NextResponse } from "next/server";
import { queryFirst } from "@/lib/db";
import { getCatalog } from "@/lib/catalog";
import { getPlayerCfg, idFromShareToken } from "@/lib/player-config";

export const dynamic = "force-dynamic";

// Dados públicos de um vídeo compartilhado (somente leitura).
export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  try {
    const cfg = await getPlayerCfg();
    if (!cfg.share.enabled) return NextResponse.json({ error: "Compartilhamento desativado" }, { status: 403 });
    const { token } = await params;
    const id = idFromShareToken(token);
    if (!id) return NextResponse.json({ error: "Link inválido" }, { status: 404 });
    const { media } = await getCatalog();
    const m = media.find((x) => x.id === id);
    if (!m) return NextResponse.json({ error: "Vídeo indisponível" }, { status: 404 });
    const s = await queryFirst<{ likes: number; views: number }>(
      `SELECT (SELECT COUNT(*) FROM media_likes WHERE media_id = ?1) AS likes,
              (SELECT COALESCE(SUM(views),0) FROM media_views WHERE media_id = ?1) AS views`,
      id
    );
    return NextResponse.json({
      item: {
        id: m.id,
        title: m.title,
        type: m.type,
        file_url: m.file_url,
        cover_url: m.cover_url || m.thumbnail_url || null,
      },
      likes: s?.likes || 0,
      views: s?.views || 0,
    });
  } catch {
    return NextResponse.json({ error: "Indisponível" }, { status: 500 });
  }
}
