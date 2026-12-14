// Motor de tráfego dos anúncios (feed e AD dos vídeos): chance base de 0 a 100 + bônus por engajamento.
export type AdStats = {
  impressions?: number;
  clicks?: number;
  likes?: number;
  comments?: number;
  shares?: number;
  saves?: number;
  completes?: number;
};

const n = (v: unknown) => (Number.isFinite(Number(v)) ? Number(v) : 0);

/** Pontos de engajamento: compartilhar e comentar valem mais que curtir. */
export function engagementScore(s: AdStats): number {
  return n(s.likes) * 3 + n(s.comments) * 4 + n(s.shares) * 5 + n(s.saves) * 4 + n(s.clicks) * 3 + n(s.completes);
}

/** Engajamento por impressão (com piso de 20 impressões para não disparar com poucos dados). */
export function engagementRate(s: AdStats): number {
  return engagementScore(s) / Math.max(n(s.impressions), 20);
}

/** Multiplicador de 1x (sem engajamento) até 2,5x. */
export function engagementMultiplier(s: AdStats): number {
  return 1 + Math.min(1.5, engagementRate(s) * 3);
}

/** Chance real (0 a 100): chance base × engajamento. Base 0 nunca aparece. */
export function effectiveChance(base: unknown, s: AdStats): number {
  const b = Math.min(100, Math.max(0, Math.round(n(base))));
  if (!b) return 0;
  return Math.min(100, Math.round(b * engagementMultiplier(s)));
}

/** Sorteia com a chance em %. */
export function roll(pct: number): boolean {
  return (crypto.getRandomValues(new Uint32Array(1))[0] / 4294967296) * 100 < pct;
}
