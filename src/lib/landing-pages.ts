import { queryFirst } from "./db";

/** Rotas fixas do app: não podem virar slug. */
export const RESERVED_SLUGS = ["api", "config", "dashboard", "dashboard-config", "termos", "tutorial", "v", "admin", "login", "_next", "favicon.ico", "icon.png", "apple-icon.png", "logo", "static", "public"];

export type LandingButtonCfg = { title: string; url: string; icon: string };
export type LandingPageRow = {
  id: string;
  slug: string;
  profile_name: string;
  profile_photo_url: string | null;
  badge_text: string;
  preview_text: string;
  footer_text: string;
  terms_text: string;
  cta_title: string;
  buttons: string;
  is_active: number;
  created_at: string;
  updated_at: string;
};

/** Normaliza para letras minúsculas, números e hífen (sem acentos), até 40 caracteres. */
export function cleanSlug(raw: unknown): string {
  return String(raw ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/g, "");
}

export function slugError(slug: string): string | null {
  if (slug.length < 2) return "O slug precisa ter pelo menos 2 caracteres";
  if (RESERVED_SLUGS.includes(slug)) return "Esse slug é reservado pelo sistema";
  return null;
}

export function parseButtons(raw: unknown): LandingButtonCfg[] {
  let arr: unknown = raw;
  if (typeof raw === "string") {
    try {
      arr = JSON.parse(raw);
    } catch {
      arr = [];
    }
  }
  if (!Array.isArray(arr)) return [];
  return arr
    .map((b) => ({
      title: String((b as LandingButtonCfg)?.title ?? "").trim().slice(0, 60),
      url: String((b as LandingButtonCfg)?.url ?? "").trim().slice(0, 500),
      icon: String((b as LandingButtonCfg)?.icon ?? "link").slice(0, 20) || "link",
    }))
    .filter((b) => b.title && b.url)
    .slice(0, 20);
}

export const getLandingBySlug = (slug: string) =>
  queryFirst<LandingPageRow>("SELECT * FROM landing_pages WHERE slug = ? AND is_active = 1", cleanSlug(slug));
