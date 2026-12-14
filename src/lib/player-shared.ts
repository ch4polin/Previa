export interface PlayerCfg {
  ad: {
    enabled: boolean;
    kind: "video" | "image";
    url: string;
    click_url: string;
    label: string;
    skippable: boolean;
    skip_after: number; // segundos até liberar "Pular"
    image_seconds: number; // duração do anúncio em imagem
    frequency: "every" | "session"; // todo vídeo ou 1x por sessão
    chance: number; // 0 a 100: chance base de aparecer
    chance_eff: number; // chance real (base + engajamento), calculada no servidor
  };
  share: { enabled: boolean };
  protection: { anti_download: boolean; anti_print: boolean; watermark: boolean };
}

export const DEFAULT_PLAYER_CFG: PlayerCfg = {
  ad: { enabled: false, kind: "video", url: "", click_url: "", label: "Anúncio", skippable: true, skip_after: 5, image_seconds: 5, frequency: "every", chance: 100, chance_eff: 100 },
  share: { enabled: true },
  protection: { anti_download: true, anti_print: true, watermark: true },
};

const num = (v: unknown, d: number, min: number, max: number) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : d;
};
const bool = (v: unknown, d: boolean) => (typeof v === "boolean" ? v : d);
const str = (v: unknown, max = 1000) => (typeof v === "string" ? v.trim().slice(0, max) : "");

/** Valida e completa qualquer entrada com os valores padrão. */
export function sanitizePlayerCfg(raw: unknown): PlayerCfg {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, Record<string, unknown>>;
  const D = DEFAULT_PLAYER_CFG;
  const ad = r.ad || {};
  const sh = r.share || {};
  const pr = r.protection || {};
  return {
    ad: {
      enabled: bool(ad.enabled, D.ad.enabled),
      kind: ad.kind === "image" ? "image" : "video",
      url: str(ad.url),
      click_url: str(ad.click_url),
      label: str(ad.label, 40) || D.ad.label,
      skippable: bool(ad.skippable, D.ad.skippable),
      skip_after: num(ad.skip_after, D.ad.skip_after, 0, 60),
      image_seconds: num(ad.image_seconds, D.ad.image_seconds, 1, 60),
      frequency: ad.frequency === "session" ? "session" : "every",
      chance: num(ad.chance, D.ad.chance, 0, 100),
      chance_eff: num(ad.chance_eff, num(ad.chance, D.ad.chance, 0, 100), 0, 100),
    },
    share: { enabled: bool(sh.enabled, D.share.enabled) },
    protection: {
      anti_download: bool(pr.anti_download, D.protection.anti_download),
      anti_print: bool(pr.anti_print, D.protection.anti_print),
      watermark: bool(pr.watermark, D.protection.watermark),
    },
  };
}

/** Identificador público (URL segura) de uma mídia para o link de compartilhamento. */
export function shareToken(id: string): string {
  const b = btoa(unescape(encodeURIComponent(id)));
  return b.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function idFromShareToken(token: string): string | null {
  try {
    const b = token.replace(/-/g, "+").replace(/_/g, "/");
    const pad = b + "=".repeat((4 - (b.length % 4)) % 4);
    return decodeURIComponent(escape(atob(pad)));
  } catch {
    return null;
  }
}
