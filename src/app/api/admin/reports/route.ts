import { NextResponse } from "next/server";
import { assertAdmin } from "@/lib/auth";
import { exec, queryAll } from "@/lib/db";

export const dynamic = "force-dynamic";

const unauthorized = () => NextResponse.json({ error: "unauthorized" }, { status: 401 });

export async function GET(req: Request) {
  if (!(await assertAdmin(req))) return unauthorized();
  const items = await queryAll(
    `SELECT r.media_id, COUNT(*) AS total, GROUP_CONCAT(DISTINCT r.reason) AS reasons, 0 AS hidden
     FROM media_reports r WHERE r.media_id NOT IN (SELECT media_id FROM hidden_media) GROUP BY r.media_id
     UNION ALL
     SELECT h.media_id, (SELECT COUNT(*) FROM media_reports r WHERE r.media_id = h.media_id),
       (SELECT GROUP_CONCAT(DISTINCT reason) FROM media_reports r WHERE r.media_id = h.media_id), 1 FROM hidden_media h
     ORDER BY hidden ASC, total DESC`
  );
  return NextResponse.json({ items });
}

/** action: hide (oculta) | restore (volta a exibir) | dismiss (descarta denúncias) */
export async function POST(req: Request) {
  if (!(await assertAdmin(req))) return unauthorized();
  const { media, action } = await req.json().catch(() => ({}));
  if (!media || !["hide", "restore", "dismiss"].includes(action)) return NextResponse.json({ error: "inválido" }, { status: 400 });
  if (action === "hide") await exec("INSERT OR IGNORE INTO hidden_media (media_id) VALUES (?)", String(media));
  else {
    await exec("DELETE FROM hidden_media WHERE media_id = ?", String(media));
    await exec("DELETE FROM media_reports WHERE media_id = ?", String(media));
  }
  return NextResponse.json({ ok: true });
}
