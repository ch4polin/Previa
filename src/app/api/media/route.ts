import { NextResponse } from "next/server";
import { findAccess, stateOf } from "@/lib/access";
import { getCatalog } from "@/lib/catalog";
import { queryFirst } from "@/lib/db";
import { purgeMedia } from "@/lib/purge";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  try {
    // Sem acesso válido (tempo acabou e sem pagamento/liberação) o catálogo não é entregue
    const st = stateOf(await findAccess(req));
    if (!st.allowed) return NextResponse.json({ categories: [], media: [], locked: true }, { status: 402 });
    return NextResponse.json(await getCatalog());
  } catch {
    return NextResponse.json({ categories: [], media: [], error: "db_unavailable" });
  }
}

// ADM logado no app apaga de vez a mídia (Mídias e Em alta).
export async function DELETE(req: Request) {
  try {
    const a = await findAccess(req);
    if (!a) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    const me = await queryFirst<{ role: string }>("SELECT role FROM user_profiles WHERE session_id = ?", a.session_id);
    if (me?.role !== "admin") return NextResponse.json({ error: "forbidden" }, { status: 403 });
    const id = new URL(req.url).searchParams.get("id") || "";
    if (!id) return NextResponse.json({ error: "id obrigatório" }, { status: 400 });
    await purgeMedia(id);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Falha" }, { status: 500 });
  }
}
