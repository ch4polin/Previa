export interface Plan {
  id: string;
  label: string;
  days: number | null; // null = permanente
  price: number; // preço cheio
  discount_percent: number;
  final: number; // preço com desconto
  is_active?: boolean;
}

export const FREE_DEFAULT_DAYS = 30;
export const TRIAL_SECONDS = 300;

export const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export function finalPrice(price: number, discount: number): number {
  const d = Math.min(100, Math.max(0, Number(discount) || 0));
  return Math.round(price * (100 - d)) / 100;
}
