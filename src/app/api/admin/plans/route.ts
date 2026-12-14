import { NextResponse } from "next/server";
import { assertAdmin } from "@/lib/auth";
import { exec } from "@/lib/db";
import { listPlans } from "@/lib/plans-db";

export const dynamic = "force-dynamic";

const no = () => NextResponse.json({ error: "unauthorized" }, { status: 401 });
const fail = (e: unknown, s = 500) => NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: s });

export async function GET(req: Request) {
  if (!(await assertAdmin(req))) return no();
  try {
    return NextResponse.json({ plans: await listPlans(false) });
  } catch (e) {
    return fail(e);
  }
}

// Cria/atualiza um plano. days vazio/0 = permanente. discount_percent 0–100.
export async function POST(req: Request) {
  if (!(await assertAdmin(req))) return no();
  try {
    const b = await req.json();
    const label = String(b.label || "").trim();
    const price = Number(b.price);
    if (!label || !(price > 0)) return fail("Informe nome e preço maior que zero", 400);
    const days = Number(b.days) > 0 ? Math.floor(Number(b.days)) : null;
    const discount = Math.min(100, Math.max(0, Number(b.discount_percent) || 0));
    const id = String(b.id || "") || "pl" + crypto.randomUUID().slice(0, 8);
    await exec(
      `INSERT INTO plans (id, label, days, price, discount_percent, is_active, position)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET label = excluded.label, days = excluded.days, price = excluded.price,
         discount_percent = excluded.discount_percent, is_active = excluded.is_active, position = excluded.position`,
      id,
      label,
      days,
      price,
      discount,
      b.is_active === false ? 0 : 1,
      Number(b.position) || 0
    );
    return NextResponse.json({ ok: true, id });
  } catch (e) {
    return fail(e);
  }
}

export async function DELETE(req: Request) {
  if (!(await assertAdmin(req))) return no();
  try {
    const id = new URL(req.url).searchParams.get("id");
    if (!id) return fail("id required", 400);
    await exec("DELETE FROM plans WHERE id = ?", id);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return fail(e);
  }
}
