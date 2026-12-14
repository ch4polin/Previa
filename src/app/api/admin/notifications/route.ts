import { NextResponse } from "next/server";
import { assertAdmin } from "@/lib/auth";
import { exec, queryAll, queryFirst } from "@/lib/db";

export const dynamic = "force-dynamic";

// Dias no horário de Brasília. [filtro SQL do intervalo]
const RANGES: Record<string, (c: string) => string> = {
  today: (c) => `date(${c},'-3 hours') = date('now','-3 hours')`,
  yesterday: (c) => `date(${c},'-3 hours') = date('now','-3 hours','-1 day')`,
  "7d": (c) => `date(${c},'-3 hours') >= date('now','-3 hours','-6 days')`,
  all: () => "1=1",
};

// Lead = conta criada pela própria pessoa com o token (contas System ficam de fora)
const isLead = "COALESCE(a.ip,'') <> 'system' AND COALESCE(u.source,'') <> 'system' AND u.name_key IS NOT NULL AND u.pass_hash IS NOT NULL";
const leadAt = "COALESCE((SELECT unlocked_at FROM user_achievements h WHERE h.session_id = u.session_id AND h.achievement_id = 'ach_welcome'), u.created_at)";

export async function GET(req: Request) {
  if (!(await assertAdmin(req))) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  try {
    const sp = new URL(req.url).searchParams;
    const w = RANGES[sp.get("range") || ""] || RANGES.today;
    const kind = sp.get("kind") || "";
    // Visitas que não podem ser apagadas (acesso pago/permanente) somem só da tela: contam apenas as posteriores ao último Limpar.
    const mark = (await queryFirst<{ v: string }>("SELECT v FROM app_kv WHERE k = 'panel_cleared_at'"))?.v || "";
    const vis = /^[0-9: -]+$/.test(mark) ? ` AND datetime(COALESCE(started_at,last_activity)) > datetime('${mark}')` : "";
    const limit = Math.min(Math.max(Number(sp.get("limit")) || 100, 1), 1000);
    // D1 limita UNION a 5 termos: cada tipo é uma consulta própria, unidas aqui.
    const Q: Record<string, string> = {
      pix: `SELECT 'gateway' AS go, 'pix' AS kind, 'Pix gerado' AS title, '#' || substr(COALESCE(session_id,'--------'),1,8) || ' · ' || COALESCE(payer_name,'Visitante') || ' · R$ ' || printf('%.2f', amount) AS text, datetime(created_at) AS at FROM payments pm WHERE ${w("created_at")}`,
      paid: `SELECT 'gateway' AS go, 'paid' AS kind, 'Pix pago' AS title, '#' || substr(COALESCE(session_id,'--------'),1,8) || ' · ' || COALESCE(payer_name,'Visitante') || ' · R$ ' || printf('%.2f', amount) AS text, datetime(paid_at) AS at FROM payments WHERE status='paid' AND paid_at IS NOT NULL AND ${w("paid_at")}`,
      visits: `SELECT 'users' AS go, 'visits' AS kind, 'Visitante #' || substr(session_id,1,8) AS title, COALESCE(ip,'sem IP') AS text, datetime(started_at) AS at FROM access_ips WHERE COALESCE(ip,'') <> 'system' AND started_at IS NOT NULL AND ${w("started_at")}${vis}`,
      leads: `SELECT 'users' AS go, 'leads' AS kind, 'Lead #' || substr(u.session_id,1,8) || ' criou conta' AS title, '@' || u.name || CASE u.gender WHEN 'm' THEN ' · Homem' WHEN 'f' THEN ' · Mulher' ELSE '' END || ' · plano ' || a.plan || ' · ' || COALESCE(a.ip,'sem IP') AS text, datetime(${leadAt}) AS at
        FROM user_profiles u JOIN access_ips a ON a.session_id = u.session_id WHERE ${isLead} AND ${w(leadAt)}`,
      free: `SELECT 'checklist' AS go, 'free' AS kind, 'Pedido de acesso grátis' AS title, status AS text, datetime(created_at) AS at FROM free_requests WHERE ${w("created_at")}`,
      chat: `SELECT 'chat' AS go, 'chat' AS kind, 'Mensagem no chat' AS title, '#' || substr(session_id,1,8) || ' · ' || substr(text,1,80) AS text, datetime(created_at) AS at FROM chat_messages WHERE sender='user' AND ${w("created_at")}`,
      reports: `SELECT 'reports' AS go, 'reports' AS kind, 'Denúncia de mídia' AS title, substr(reason,1,80) AS text, datetime(created_at) AS at FROM media_reports WHERE ${w("created_at")}`,
    };
    // Linha do tempo única do funil: visitante → lead → Pix gerado → Pix pago, mais recente primeiro.
    const who = (col: string) => `COALESCE((SELECT '@' || name FROM user_profiles up WHERE up.session_id = ${col}), '#' || substr(COALESCE(${col},'--------'),1,8))`;
    const A: Record<string, string> = {
      visits: `SELECT 'users' AS go, 'visits' AS kind, 'Visitante #' || substr(session_id,1,8) AS title, 'entrou · ' || COALESCE(ip,'sem IP') AS text, datetime(started_at) AS at FROM access_ips WHERE COALESCE(ip,'') <> 'system' AND started_at IS NOT NULL AND ${w("started_at")}${vis}`,
      leads: `SELECT 'users' AS go, 'leads' AS kind, '@' || u.name || ' virou lead' AS title, 'plano ' || a.plan || ' · ' || COALESCE(a.ip,'sem IP') AS text, datetime(${leadAt}) AS at FROM user_profiles u JOIN access_ips a ON a.session_id = u.session_id WHERE ${isLead} AND ${w(leadAt)}`,
      pix: `SELECT 'gateway' AS go, 'pix' AS kind, ${who("pm.session_id")} || ' gerou Pix' AS title, 'R$ ' || printf('%.2f', amount) AS text, datetime(created_at) AS at FROM payments pm WHERE ${w("created_at")}`,
      paid: `SELECT 'gateway' AS go, 'paid' AS kind, ${who("pm.session_id")} || ' pagou Pix' AS title, 'R$ ' || printf('%.2f', amount) AS text, datetime(paid_at) AS at FROM payments pm WHERE status='paid' AND paid_at IS NOT NULL AND ${w("paid_at")}`,
    };
    const src = kind === "activity" ? A : Q;
    const keys = src[kind] ? [kind] : kind === "activity" ? Object.keys(A) : Object.keys(Q);
    const parts = await Promise.all(keys.map((k) => queryAll<{ at: string }>(`${src[k]} ORDER BY at DESC LIMIT ${limit}`)));
    const items = parts.flat().sort((x, y) => (x.at < y.at ? 1 : x.at > y.at ? -1 : 0)).slice(0, limit);
    if (kind) return NextResponse.json({ items });
    const alerts = await queryFirst(`SELECT
      (SELECT COUNT(*) FROM chat_messages WHERE sender='user' AND ${RANGES.today("created_at")}) AS chat_today,
      (SELECT COUNT(*) FROM payments WHERE status<>'paid') AS pending_total,
      (SELECT COALESCE(SUM(amount),0) FROM payments WHERE status<>'paid') AS pending_amount,
      (SELECT COUNT(*) FROM free_requests WHERE status='pending') AS free_pending`);
    // Funil por coorte: só conta quem ENTROU no período. Assim leads/Pix/pagos nunca passam de visitas.
    const cohort = `SELECT session_id FROM access_ips WHERE COALESCE(ip,'') <> 'system' AND ${w("COALESCE(started_at,last_activity)")}${vis}`;
    const funnel = await queryFirst(`SELECT
      (SELECT COUNT(*) FROM access_ips WHERE COALESCE(ip,'') <> 'system' AND ${w("COALESCE(started_at,last_activity)")}${vis}) AS visits,
      (SELECT COUNT(*) FROM user_profiles u JOIN access_ips a ON a.session_id = u.session_id WHERE ${isLead} AND u.session_id IN (${cohort})) AS leads,
      (SELECT COUNT(*) FROM payments WHERE session_id IN (${cohort})) AS pix,
      (SELECT COUNT(*) FROM payments WHERE status='paid' AND session_id IN (${cohort})) AS paid,
      (SELECT COALESCE(SUM(amount),0) FROM payments WHERE status='paid' AND session_id IN (${cohort})) AS revenue`);
    return NextResponse.json({ items, funnel, alerts });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}

// Visitante "puro": teste grátis, sem conta, sem pagamento e sem acesso permanente (acessos pagos nunca são apagados).
const pureVisitor = `COALESCE(a.ip,'') <> 'system' AND a.plan = 'trial' AND COALESCE(a.permanent,0) = 0
  AND a.session_id NOT IN (SELECT session_id FROM user_profiles WHERE name_key IS NOT NULL)
  AND a.session_id NOT IN (SELECT session_id FROM payments WHERE session_id IS NOT NULL)`;

// Limpar do Painel: apaga do banco leads (contas de pessoas, não System), Pix gerados, pagos e visitas.
export async function DELETE(req: Request) {
  if (!(await assertAdmin(req))) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  try {
    const leads = await queryFirst<{ n: number }>(`SELECT COUNT(*) AS n FROM user_profiles u JOIN access_ips a ON a.session_id = u.session_id WHERE ${isLead}`);
    const pix = await queryFirst<{ n: number }>("SELECT COUNT(*) AS n FROM payments");
    await exec(`DELETE FROM user_profiles WHERE session_id IN (SELECT u.session_id FROM user_profiles u JOIN access_ips a ON a.session_id = u.session_id WHERE ${isLead})`);
    await exec("DELETE FROM payments");
    // Depois dos leads e Pix: as sessões deles já viraram visitantes puros.
    const visits = await queryFirst<{ n: number }>(`SELECT COUNT(*) AS n FROM access_ips a WHERE ${pureVisitor}`);
    await exec(`DELETE FROM user_profiles WHERE name_key IS NULL AND session_id IN (SELECT a.session_id FROM access_ips a WHERE ${pureVisitor})`);
    await exec(`DELETE FROM access_ips WHERE session_id IN (SELECT a.session_id FROM access_ips a WHERE ${pureVisitor})`);
    // O que sobrar (acesso pago/permanente) é só escondido do Painel.
    // Limpar das Notificações (?all=1): também apaga o que mais aparece na lista (chat, pedidos grátis, denúncias).
    if (new URL(req.url).searchParams.get("all") === "1") {
      await exec("DELETE FROM chat_messages");
      await exec("DELETE FROM free_requests");
      await exec("DELETE FROM media_reports");
    }
    await exec("INSERT INTO app_kv (k, v) VALUES ('panel_cleared_at', datetime('now')) ON CONFLICT(k) DO UPDATE SET v = excluded.v");
    return NextResponse.json({ ok: true, leads: leads?.n ?? 0, pix: pix?.n ?? 0, visits: visits?.n ?? 0 });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
