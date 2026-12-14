import { exec, queryFirst } from "@/lib/db";

const DEFAULT_BASE = "https://api.syncpayments.com.br";

export interface GatewayCfg {
  client_id: string;
  client_secret: string;
  base_url: string;
}

export async function getGateway(): Promise<GatewayCfg | null> {
  let row: { client_id: string | null; client_secret: string | null; base_url: string | null } | null = null;
  try {
    row = await queryFirst("SELECT client_id, client_secret, base_url FROM gateway_config WHERE id = 'syncpay'");
  } catch {
    /* sem banco: tenta variáveis */
  }
  const client_id = row?.client_id || process.env.SYNCPAY_CLIENT_ID || "";
  const client_secret = row?.client_secret || process.env.SYNCPAY_CLIENT_SECRET || "";
  if (!client_id || !client_secret) return null;
  return { client_id, client_secret, base_url: (row?.base_url || process.env.SYNCPAY_BASE_URL || DEFAULT_BASE).replace(/\/+$/, "") };
}

export async function saveGateway(c: { client_id: string; client_secret?: string; base_url?: string }): Promise<void> {
  const cur = await queryFirst<{ client_secret: string | null }>("SELECT client_secret FROM gateway_config WHERE id = 'syncpay'");
  const secret = c.client_secret || cur?.client_secret || "";
  await exec(
    `INSERT INTO gateway_config (id, client_id, client_secret, base_url, updated_at)
     VALUES ('syncpay', ?, ?, ?, datetime('now'))
     ON CONFLICT(id) DO UPDATE SET client_id = excluded.client_id, client_secret = excluded.client_secret,
       base_url = excluded.base_url, updated_at = excluded.updated_at`,
    c.client_id,
    secret,
    c.base_url || DEFAULT_BASE
  );
}

async function token(cfg: GatewayCfg): Promise<string> {
  const r = await fetch(`${cfg.base_url}/api/partner/v1/auth-token`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ client_id: cfg.client_id, client_secret: cfg.client_secret }),
  });
  const j = (await r.json().catch(() => ({}))) as { access_token?: string; message?: string };
  if (!r.ok || !j.access_token) throw new Error(j.message || `SyncPay auth falhou (${r.status})`);
  return j.access_token;
}

export interface Payer {
  name: string;
  cpf: string;
  email: string;
  phone: string;
}

export async function createPix(cfg: GatewayCfg, amount: number, description: string, webhookUrl: string, payer: Payer) {
  const t = await token(cfg);
  const r = await fetch(`${cfg.base_url}/api/partner/v1/cash-in`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json", Authorization: `Bearer ${t}` },
    body: JSON.stringify({ amount, description, webhook_url: webhookUrl, client: payer }),
  });
  const j = (await r.json().catch(() => ({}))) as { pix_code?: string; identifier?: string; message?: string };
  if (!r.ok || !j.pix_code || !j.identifier) throw new Error(j.message || `SyncPay cash-in falhou (${r.status})`);
  return { pixCode: j.pix_code, identifier: j.identifier };
}

/** Consulta o status real na SyncPay (usado para validar o webhook e como reforço). */
export async function isPaidOnGateway(cfg: GatewayCfg, identifier: string): Promise<boolean> {
  const t = await token(cfg);
  const r = await fetch(`${cfg.base_url}/api/partner/v1/transaction/${encodeURIComponent(identifier)}`, {
    headers: { Accept: "application/json", Authorization: `Bearer ${t}` },
  });
  if (!r.ok) return false;
  const j = (await r.json().catch(() => ({}))) as { data?: { status?: string }; status?: string };
  const st = String(j.data?.status ?? j.status ?? "").toLowerCase();
  return ["completed", "paid", "approved", "confirmed"].includes(st);
}

/** Testa as chaves pedindo um token de autenticação. */
export async function testGateway(cfg: GatewayCfg): Promise<{ ok: boolean; error?: string }> {
  try {
    await token(cfg);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}
