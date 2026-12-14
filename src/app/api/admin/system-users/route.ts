import { NextResponse } from "next/server";
import { assertAdmin } from "@/lib/auth";
import { queryAll, queryFirst } from "@/lib/db";
import { createAccount } from "@/lib/system-accounts";

export const dynamic = "force-dynamic";

/** Lista contas reais criadas pelo administrador, na mesma estrutura dos demais usuários. */
export async function GET(req: Request) {
  if (!(await assertAdmin(req))) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  try {
    const url = new URL(req.url);
    const page = Math.max(1, Number(url.searchParams.get("page") || 1));
    const limit = Math.min(100, Math.max(1, Number(url.searchParams.get("limit") || 50)));
    const q = (url.searchParams.get("q") || "").trim();
    const where = q ? "AND (p.name LIKE ? OR p.session_id LIKE ?)" : "";
    const args = q ? [`%${q}%`, `%${q}%`] : [];
    const total = await queryFirst<{ n: number }>(`SELECT COUNT(*) AS n FROM user_profiles p WHERE p.source = 'system' ${where}`, ...args);
    const items = await queryAll(
      `SELECT p.session_id AS id, p.session_id, p.name AS handle, p.name AS display_name,
        p.role, p.source, p.created_at, p.level, p.xp, l.agent_id
       FROM user_profiles p LEFT JOIN agent_accounts l ON l.session_id = p.session_id
       WHERE p.source = 'system' ${where}
       ORDER BY p.created_at DESC LIMIT ? OFFSET ?`,
      ...args, limit, (page - 1) * limit
    );
    return NextResponse.json({ items, page, limit, total: total?.n || 0, pages: Math.ceil((total?.n || 0) / limit) || 1 });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}

/** Compatibilidade: criar aqui também cria uma conta normal em user_profiles, nunca um registro paralelo. */
export async function POST(req: Request) {
  if (!(await assertAdmin(req))) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  try {
    const body = await req.json().catch(() => ({}));
    if (body.action && body.action !== "create") {
      return NextResponse.json({ error: "Ação indisponível: contas e progresso são gerenciados no cadastro unificado." }, { status: 400 });
    }
    const name = String(body.handle || body.display_name || "").trim();
    if (!name) return NextResponse.json({ error: "Informe o nick" }, { status: 400 });
    const sid = await createAccount({ name, role: "member", source: "system", days: 365, permanent: false });
    const item = await queryFirst("SELECT session_id AS id, session_id, name AS handle, name AS display_name, role, source, created_at, level, xp FROM user_profiles WHERE session_id = ?", sid);
    return NextResponse.json({ item, token: sid });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 400 });
  }
}
