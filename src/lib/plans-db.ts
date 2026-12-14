import { queryAll, queryFirst, withBools } from "@/lib/db";
import { finalPrice, type Plan } from "@/lib/plans";

type Row = { id: string; label: string; days: number | null; price: number; discount_percent: number; is_active: number };

const shape = (r: Row): Plan => ({
  id: r.id,
  label: r.label,
  days: r.days,
  price: r.price,
  discount_percent: r.discount_percent || 0,
  final: finalPrice(r.price, r.discount_percent),
  is_active: !!r.is_active,
});

export async function listPlans(onlyActive = true): Promise<Plan[]> {
  const rows = await queryAll<Row>(
    `SELECT * FROM plans ${onlyActive ? "WHERE is_active = 1" : ""} ORDER BY position ASC, price ASC`
  );
  return rows.map((r) => shape(withBools(r) as unknown as Row));
}

export async function getPlan(id: string): Promise<Plan | null> {
  const r = await queryFirst<Row>("SELECT * FROM plans WHERE id = ?", id);
  return r ? shape(r) : null;
}
