import { exec, queryAll, queryFirst } from "@/lib/db";
import { effectiveChance, roll } from "@/lib/ads-engine";

export type AdRow = {
  id: string;
  placement: string;
  name: string;
  advertiser: string | null;
  avatar_url: string | null;
  kind: string;
  media_url: string | null;
  text: string | null;
  cta_label: string | null;
  click_url: string | null;
  chance: number;
  enabled: number;
  starts_at: string | null;
  ends_at: string | null;
  impressions: number;
  clicks: number;
  likes: number;
  comments: number;
  shares: number;
  saves: number;
  completes: number;
  skips: number;
  created_at: string;
};

export type AdsCfg = { enabled: boolean; every: number };
export const DEFAULT_ADS_CFG: AdsCfg = { enabled: true, every: 5 };

export async function getAdsCfg(): Promise<AdsCfg> {
  try {
    const r = await queryFirst<{ v: string }>("SELECT v FROM app_kv WHERE k = 'ads_cfg'");
    const j = r?.v ? JSON.parse(r.v) : {};
    const every = Math.round(Number(j.every));
    return {
      enabled: typeof j.enabled === "boolean" ? j.enabled : DEFAULT_ADS_CFG.enabled,
      every: Number.isFinite(every) ? Math.min(50, Math.max(1, every)) : DEFAULT_ADS_CFG.every,
    };
  } catch {
    return DEFAULT_ADS_CFG;
  }
}

export async function setAdsCfg(c: Partial<AdsCfg>): Promise<AdsCfg> {
  const cur = await getAdsCfg();
  const every = Math.round(Number(c.every));
  const next: AdsCfg = {
    enabled: typeof c.enabled === "boolean" ? c.enabled : cur.enabled,
    every: Number.isFinite(every) ? Math.min(50, Math.max(1, every)) : cur.every,
  };
  await exec("INSERT INTO app_kv (k, v) VALUES ('ads_cfg', ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v", JSON.stringify(next));
  return next;
}

/** Linha que guarda as métricas do AD dos vídeos (configuração fica em "AD e Player"). */
export async function ensurePlayerAdRow(): Promise<void> {
  await exec(
    "INSERT OR IGNORE INTO ad_campaigns (id, placement, name, kind, chance, enabled, created_at) VALUES ('player-ad', 'video', 'AD dos vídeos', 'video', 100, 1, ?)",
    new Date().toISOString()
  );
}

export const validMediaUrl = (u: string) => /^(https?:\/\/|\/api\/files\/)/i.test(u);

const rnd = () => crypto.getRandomValues(new Uint32Array(1))[0] / 4294967296;

/** Campanhas do feed ativas agora (data, ligado e chance > 0). */
export async function activeFeedAds(): Promise<AdRow[]> {
  const now = new Date().toISOString();
  return queryAll<AdRow>(
    `SELECT * FROM ad_campaigns
     WHERE placement = 'feed' AND enabled = 1 AND chance > 0
       AND (starts_at IS NULL OR starts_at = '' OR starts_at <= ?)
       AND (ends_at IS NULL OR ends_at = '' OR ends_at >= ?)
       AND (media_url IS NOT NULL AND media_url <> '' OR text <> '')`,
    now,
    now
  );
}

/**
 * Sorteia o anúncio de cada "espaço" do feed. Cada campanha entra com a chance real (base + engajamento);
 * entre as sorteadas, a escolha é proporcional à chance. Sem ninguém sorteado, o espaço fica vazio.
 */
export function pickForSlots(rows: AdRow[], slots: number): (AdRow | null)[] {
  const out: (AdRow | null)[] = [];
  let prev = "";
  for (let i = 0; i < slots; i++) {
    const elig = rows.map((r) => ({ r, e: effectiveChance(r.chance, r) })).filter((x) => roll(x.e));
    let pool = elig.filter((x) => x.r.id !== prev);
    if (!pool.length) pool = elig;
    if (!pool.length) {
      out.push(null);
      continue;
    }
    let t = rnd() * pool.reduce((a, x) => a + x.e, 0);
    let pick = pool[pool.length - 1].r;
    for (const x of pool) {
      if ((t -= x.e) <= 0) {
        pick = x.r;
        break;
      }
    }
    out.push(pick);
    prev = pick.id;
  }
  return out;
}

export function toPublic(r: AdRow, liked = false, saved = false) {
  return {
    id: r.id,
    advertiser: r.advertiser || r.name,
    avatar_url: r.avatar_url,
    kind: r.kind === "video" ? "video" : "image",
    media_url: r.media_url,
    text: r.text || "",
    cta_label: r.cta_label || "Saiba mais",
    click_url: r.click_url,
    likes: r.likes,
    comments: r.comments,
    shares: r.shares,
    saves: r.saves,
    liked,
    saved,
  };
}
