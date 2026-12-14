import { NextResponse } from "next/server";
import { assertAdmin } from "@/lib/auth";
import { exec, queryAll, queryFirst, updateById, withBools } from "@/lib/db";
import { grantAccess } from "@/lib/access";
import { FREE_DEFAULT_DAYS } from "@/lib/plans";

export const dynamic = "force-dynamic";

const no = () => NextResponse.json({ error: "unauthorized" }, { status: 401 });
const bad = (m: string) => NextResponse.json({ error: m }, { status: 400 });
const fail = (e: unknown) => NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });

export async function GET(req: Request) {
  if (!(await assertAdmin(req))) return no();
  try {
    const cards = await queryAll("SELECT * FROM checklist_cards ORDER BY position ASC, created_at ASC");
    const requests = await queryAll(
      `SELECT f.id, f.status, f.created_at, f.decided_at, f.days, f.session_id, a.ip
       FROM free_requests f LEFT JOIN access_ips a ON a.ip_hash = f.ip_hash
       ORDER BY (f.status = 'pending') DESC, f.created_at DESC LIMIT 100`
    );
    return NextResponse.json({ cards: cards.map(withBools), requests });
  } catch (e) {
    return fail(e);
  }
}

export async function POST(req: Request) {
  if (!(await assertAdmin(req))) return no();
  try {
    const b = await req.json();
    const title = String(b.title || "").trim();
    if (!title) return bad("title required");
    const pos = await queryFirst<{ n: number }>("SELECT COALESCE(MAX(position), 0) + 1 AS n FROM checklist_cards");
    const id = crypto.randomUUID();
    const url = String(b.media_url || "").trim();
    const link = String(b.link_url || "").trim() || null;
    await exec(
      "INSERT INTO checklist_cards (id, title, text, media_url, media_type, link_url, position, is_active) VALUES (?, ?, ?, ?, ?, ?, ?, 1)",
      id,
      title,
      String(b.text || ""),
      url || null,
      url ? (b.media_type === "video" ? "video" : "image") : "none",
      link,
      Number(b.position) || pos?.n || 1
    );
    return NextResponse.json({ card: await queryFirst("SELECT * FROM checklist_cards WHERE id = ?", id) });
  } catch (e) {
    return fail(e);
  }
}

// PATCH: edita card, ou decide pedido grátis ({ request_id, action: approve|reject, days })
export async function PATCH(req: Request) {
  if (!(await assertAdmin(req))) return no();
  try {
    const b = await req.json();
    if (b.request_id) {
      const r = await queryFirst<{ ip_hash: string; status: string }>("SELECT ip_hash, status FROM free_requests WHERE id = ?", b.request_id);
      if (!r) return bad("pedido não encontrado");
      if (b.action === "approve") {
        const days = Number(b.days) > 0 ? Math.floor(Number(b.days)) : FREE_DEFAULT_DAYS;
        if (r.status !== "approved") await grantAccess(r.ip_hash, days, "free");
        await exec("UPDATE free_requests SET status = 'approved', days = ?, decided_at = ? WHERE id = ?", days, new Date().toISOString(), b.request_id);
      } else {
        await exec("UPDATE free_requests SET status = 'rejected', decided_at = ? WHERE id = ?", new Date().toISOString(), b.request_id);
      }
      return NextResponse.json({ ok: true });
    }
    if (!b.id) return bad("id required");
    if (b.media_url !== undefined) b.media_type = b.media_url ? (b.media_type === "video" ? "video" : "image") : "none";
    await updateById("checklist_cards", b.id, b, ["title", "text", "media_url", "media_type", "link_url", "position", "is_active"]);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return fail(e);
  }
}

export async function DELETE(req: Request) {
  if (!(await assertAdmin(req))) return no();
  try {
    const id = new URL(req.url).searchParams.get("id");
    if (!id) return bad("id required");
    await exec("DELETE FROM checklist_cards WHERE id = ?", id);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return fail(e);
  }
}
