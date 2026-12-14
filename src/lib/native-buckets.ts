// Pastas (buckets) e carimbos nativos do app: fixos no código, não são editáveis pelo painel.
export const NATIVE_BUCKETS = {
  dashboard: "vipflix",
  users: "users",
  ads: "ads",
  landing: "landingpage",
  chat: "chat",
  checklist: "checklist",
} as const;

export const NATIVE_NAMES: string[] = Object.values(NATIVE_BUCKETS);
export const isNativeBucket = (name: string) => NATIVE_NAMES.includes(name);
