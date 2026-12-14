import { NextResponse } from "next/server";
import { assertAdmin } from "@/lib/auth";
import { exec } from "@/lib/db";
import { getPlayerCfg, sanitizePlayerCfg } from "@/lib/player-config";

export const dynamic = "force-dynamic";

const no = () => NextResponse.json({ error: "unauthorized" }, { status: 401 });

export async function GET(req: Request) {
  if (!(await assertAdmin(req))) return no();
  return NextResponse.json(await getPlayerCfg());
}

export async function PUT(req: Request) {
  if (!(await assertAdmin(req))) return no();
  try {
    const cfg = sanitizePlayerCfg(await req.json().catch(() => ({})));
    if (cfg.ad.enabled && !cfg.ad.url) return NextResponse.json({ error: "Informe o arquivo ou link do anúncio" }, { status: 400 });
    if (cfg.ad.url && !/^(https?:\/\/|\/api\/files\/)/i.test(cfg.ad.url)) return NextResponse.json({ error: "Link do anúncio inválido" }, { status: 400 });
    if (cfg.ad.click_url && !/^https?:\/\//i.test(cfg.ad.click_url)) return NextResponse.json({ error: "Link de clique deve começar com https://" }, { status: 400 });
    await exec("INSERT INTO app_kv (k, v) VALUES ('player_cfg', ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v", JSON.stringify(cfg));
    return NextResponse.json(cfg);
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
