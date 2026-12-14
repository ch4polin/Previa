import { NextResponse } from "next/server";
import { assertAdmin } from "@/lib/auth";
import { exec, queryAll, queryFirst } from "@/lib/db";
import { effectiveChance, engagementMultiplier } from "@/lib/ads-engine";
import { type AdRow, ensurePlayerAdRow, getAdsCfg, setAdsCfg, validMediaUrl } from "@/lib/ads";
import { getPlayerCfg } from "@/lib/player-config";

export const dynamic = "force-dynamic";

const no = () => NextResponse.json({ error: "unauthorized" }, { status: 401 });
const bad = (m: string, s = 400) => NextResponse.json({ error: m }, { status: s });

const metrics = (r: AdRow) => ({
  ...r,
  chance_eff: effectiveChance(r.chance, r),
  boost: Math.round(engagementMultiplier(r) * 100) / 100,
  ctr: r.impressions ? Math.round((r.clicks / r.impressions) * 1000) / 10 : 0,
});

// GET → configuração do contador, campanhas do feed com métricas e métricas do AD dos vídeos.
export async function GET(req: Request) {
  if (!(await assertAdmin(req))) return no();
  try {
    await ensurePlayerAdRow();
    const rows = await queryAll<AdRow>("SELECT * FROM ad_campaigns WHERE placement = 'feed' ORDER BY created_at DESC");
    const player = await queryFirst<AdRow>("SELECT * FROM ad_campaigns WHERE id = 'player-ad'");
    const pc = await getPlayerCfg();
    return NextResponse.json({
      cfg: await getAdsCfg(),
      campaigns: rows.map(metrics),
      player: player ? { ...metrics(player), chance: pc.ad.chance, chance_eff: pc.ad.chance_eff, enabled: pc.ad.enabled } : null,
    });
  } catch (e) {
    return bad(e instanceof Error ? e.message : String(e), 500);
  }
}

export async function PUT(req: Request) {
  if (!(await assertAdmin(req))) return no();
  try {
    const b = await req.json().catch(() => ({}));
    return NextResponse.json({ cfg: await setAdsCfg({ enabled: b.enabled, every: b.every }) });
  } catch (e) {
    return bad(e instanceof Error ? e.message : String(e), 500);
  }
}

const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");

export async function POST(req: Request) {
  if (!(await assertAdmin(req))) return no();
  try {
    const b = await req.json().catch(() => ({}));
    const action = String(b.action || "");

    if (action === "save") {
      const name = str(b.name, 80);
      const media_url = str(b.media_url, 500);
      const avatar_url = str(b.avatar_url, 500);
      const click_url = str(b.click_url, 500);
      const text = str(b.text, 2000);
      if (!name) return bad("Informe o nome da campanha");
      if (!media_url && !text) return bad("Informe a mídia ou o texto do anúncio");
      if (media_url && !validMediaUrl(media_url)) return bad("Link da mídia inválido");
      if (avatar_url && !validMediaUrl(avatar_url)) return bad("Link da foto do anunciante inválido");
      if (click_url && !/^https?:\/\//i.test(click_url)) return bad("Link de clique deve começar com https://");
      const chance = Math.min(100, Math.max(0, Math.round(Number(b.chance))));
      const f = {
        name,
        advertiser: str(b.advertiser, 60),
        avatar_url: avatar_url || null,
        kind: b.kind === "video" ? "video" : "image",
        media_url: media_url || null,
        text,
        cta_label: str(b.cta_label, 30) || "Saiba mais",
        click_url: click_url || null,
        chance: Number.isFinite(chance) ? chance : 50,
        enabled: b.enabled === false ? 0 : 1,
        starts_at: str(b.starts_at, 40) || null,
        ends_at: str(b.ends_at, 40) || null,
      };
      const id = String(b.id || "");
      if (id) {
        if (id === "player-ad") return bad("O AD dos vídeos é configurado em AD e Player");
        await exec(
          `UPDATE ad_campaigns SET name = ?, advertiser = ?, avatar_url = ?, kind = ?, media_url = ?, text = ?, cta_label = ?, click_url = ?, chance = ?, enabled = ?, starts_at = ?, ends_at = ? WHERE id = ? AND placement = 'feed'`,
          f.name, f.advertiser, f.avatar_url, f.kind, f.media_url, f.text, f.cta_label, f.click_url, f.chance, f.enabled, f.starts_at, f.ends_at, id
        );
        return NextResponse.json({ ok: true, id });
      }
      const nid = crypto.randomUUID();
      await exec(
        `INSERT INTO ad_campaigns (id, placement, name, advertiser, avatar_url, kind, media_url, text, cta_label, click_url, chance, enabled, starts_at, ends_at, created_at)
         VALUES (?, 'feed', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        nid, f.name, f.advertiser, f.avatar_url, f.kind, f.media_url, f.text, f.cta_label, f.click_url, f.chance, f.enabled, f.starts_at, f.ends_at, new Date().toISOString()
      );
      return NextResponse.json({ ok: true, id: nid });
    }

    if (action === "toggle") {
      await exec("UPDATE ad_campaigns SET enabled = ? WHERE id = ? AND placement = 'feed'", b.enabled ? 1 : 0, String(b.id || ""));
      return NextResponse.json({ ok: true });
    }

    if (action === "delete") {
      const id = String(b.id || "");
      if (!id || id === "player-ad") return bad("id inválido");
      await exec("DELETE FROM ad_reactions WHERE ad_id = ?", id);
      await exec("DELETE FROM ad_comments WHERE ad_id = ?", id);
      await exec("DELETE FROM ad_campaigns WHERE id = ? AND placement = 'feed'", id);
      return NextResponse.json({ ok: true });
    }

    if (action === "reset_stats") {
      const id = String(b.id || "");
      if (!id) return bad("id inválido");
      await exec("UPDATE ad_campaigns SET impressions = 0, clicks = 0, likes = 0, comments = 0, shares = 0, saves = 0, completes = 0, skips = 0 WHERE id = ?", id);
      await exec("DELETE FROM ad_reactions WHERE ad_id = ?", id);
      await exec("DELETE FROM ad_comments WHERE ad_id = ?", id);
      return NextResponse.json({ ok: true });
    }

    return bad("ação inválida");
  } catch (e) {
    return bad(e instanceof Error ? e.message : String(e), 500);
  }
}
