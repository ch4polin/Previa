import { queryFirst } from "@/lib/db";
import { effectiveChance, type AdStats } from "@/lib/ads-engine";
import { DEFAULT_PLAYER_CFG, sanitizePlayerCfg, type PlayerCfg } from "@/lib/player-shared";

export * from "@/lib/player-shared";

export async function getPlayerCfg(): Promise<PlayerCfg> {
  try {
    const r = await queryFirst<{ v: string }>("SELECT v FROM app_kv WHERE k = 'player_cfg'");
    const cfg = sanitizePlayerCfg(r?.v ? JSON.parse(r.v) : {});
    // Chance real do AD dos vídeos: base + engajamento (cliques e anúncios assistidos até o fim).
    const st = await queryFirst<AdStats>("SELECT impressions, clicks, completes FROM ad_campaigns WHERE id = 'player-ad'").catch(() => null);
    cfg.ad.chance_eff = effectiveChance(cfg.ad.chance, st || {});
    return cfg;
  } catch {
    return DEFAULT_PLAYER_CFG;
  }
}
