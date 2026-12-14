import { NextResponse } from "next/server";
import { exec, queryFirst } from "@/lib/db";
import { findAccess } from "@/lib/access";
import { REPORT_REASONS } from "@/lib/report";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const a = await findAccess(req);
  if (!a) return NextResponse.json({ error: "Sessão não encontrada" }, { status: 401 });
  const b = await req.json().catch(() => ({}));
  const media = String(b.media || "").slice(0, 500);
  const reason = String(b.reason || "");
  if (!media || !Object.hasOwn(REPORT_REASONS, reason)) return NextResponse.json({ error: "Denúncia inválida" }, { status: 400 });
  await exec(
    "INSERT INTO media_reports (media_id, session_id, reason) VALUES (?, ?, ?) ON CONFLICT(media_id, session_id) DO UPDATE SET reason = excluded.reason",
    media,
    a.session_id,
    reason
  );
  // Casos graves: 3 denúncias de sessões diferentes ocultam até a revisão no painel
  const n = await queryFirst<{ n: number }>("SELECT COUNT(*) AS n FROM media_reports WHERE media_id = ? AND reason IN ('minor','consent')", media);
  if ((n?.n || 0) >= 3) await exec("INSERT OR IGNORE INTO hidden_media (media_id) VALUES (?)", media);
  return NextResponse.json({ ok: true });
}
