import { NextResponse } from "next/server";
import { assertAdmin } from "@/lib/auth";
import { queryAll, queryFirst } from "@/lib/db";

export const dynamic = "force-dynamic";

// Datas no horário de Brasília (UTC-3). Funciona com "YYYY-MM-DD HH:MM:SS" e ISO.
const D = (col: string) => `date(${col}, '-3 hours')`;
const TODAY = "date('now', '-3 hours')";

type N = Record<string, number | null>;

export async function GET(req: Request) {
  if (!(await assertAdmin(req))) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  try {
    const pay = await queryFirst<N>(`SELECT
      COUNT(*) AS pix_total,
      COALESCE(SUM(CASE WHEN status='paid' THEN 1 ELSE 0 END),0) AS paid_total,
      COALESCE(SUM(CASE WHEN status<>'paid' THEN 1 ELSE 0 END),0) AS pending_total,
      COALESCE(SUM(CASE WHEN status='paid' THEN amount ELSE 0 END),0) AS revenue_total,
      COALESCE(SUM(CASE WHEN status<>'paid' THEN amount ELSE 0 END),0) AS pending_amount,
      COALESCE(SUM(CASE WHEN ${D("created_at")}=${TODAY} THEN 1 ELSE 0 END),0) AS pix_today,
      COALESCE(SUM(CASE WHEN status='paid' AND ${D("COALESCE(paid_at,created_at)")}=${TODAY} THEN 1 ELSE 0 END),0) AS paid_today,
      COALESCE(SUM(CASE WHEN status='paid' AND ${D("COALESCE(paid_at,created_at)")}=${TODAY} THEN amount ELSE 0 END),0) AS revenue_today,
      COALESCE(SUM(CASE WHEN status='paid' AND ${D("COALESCE(paid_at,created_at)")}>=date('now','-3 hours','-6 days') THEN amount ELSE 0 END),0) AS revenue_7d,
      COALESCE(SUM(CASE WHEN status='paid' AND ${D("COALESCE(paid_at,created_at)")}>=date('now','-3 hours','-29 days') THEN amount ELSE 0 END),0) AS revenue_30d,
      COALESCE(SUM(CASE WHEN ${D("created_at")}>=date('now','-3 hours','-6 days') THEN 1 ELSE 0 END),0) AS pix_7d,
      COALESCE(SUM(CASE WHEN status='paid' AND ${D("COALESCE(paid_at,created_at)")}>=date('now','-3 hours','-6 days') THEN 1 ELSE 0 END),0) AS paid_7d
      FROM payments`);

    const usr = await queryFirst<N>(`SELECT
      (SELECT COUNT(*) FROM access_ips) AS visitors_total,
      (SELECT COUNT(*) FROM access_ips WHERE ${D("COALESCE(started_at,last_activity)")}=${TODAY}) AS visitors_today,
      (SELECT COUNT(*) FROM access_ips WHERE ${D("COALESCE(started_at,last_activity)")}>=date('now','-3 hours','-6 days')) AS visitors_7d,
      (SELECT COUNT(*) FROM access_ips WHERE permanent=1 OR expires_at > strftime('%Y-%m-%dT%H:%M:%fZ','now')) AS active_now,
      (SELECT COUNT(*) FROM access_ips WHERE permanent=1) AS permanent,
      (SELECT COUNT(*) FROM user_profiles WHERE role='member') AS members,
      (SELECT COUNT(*) FROM user_profiles WHERE role='vip') AS vips,
      (SELECT COUNT(DISTINCT session_id) FROM payments WHERE status='paid') AS buyers,
      (SELECT COUNT(DISTINCT session_id) FROM payments) AS pix_users,
      (SELECT COUNT(*) FROM free_requests WHERE status='pending') AS free_pending,
      (SELECT COUNT(DISTINCT session_id) FROM chat_messages WHERE sender='user') AS chat_users,
      (SELECT COUNT(*) FROM chat_messages WHERE sender='user' AND ${D("created_at")}=${TODAY}) AS chat_today,
      (SELECT COUNT(*) FROM media_likes) AS likes,
      (SELECT COUNT(*) FROM media_comments) AS comments,
      (SELECT COALESCE(SUM(views),0) FROM media_views) AS views,
      (SELECT COALESCE(SUM(completed),0) FROM media_views) AS completed,
      (SELECT COUNT(*) FROM media_contents WHERE is_active=1) AS media_active,
      (SELECT COUNT(*) FROM content_categories WHERE is_active=1) AS categories_active`);

    const days = await queryAll<{ d: string; revenue: number; pix: number; paid: number }>(`
      WITH RECURSIVE r(d) AS (
        SELECT date('now','-3 hours','-13 days')
        UNION ALL SELECT date(d,'+1 day') FROM r WHERE d < ${TODAY}
      )
      SELECT r.d AS d,
        COALESCE((SELECT SUM(amount) FROM payments WHERE status='paid' AND ${D("COALESCE(paid_at,created_at)")}=r.d),0) AS revenue,
        COALESCE((SELECT COUNT(*) FROM payments WHERE ${D("created_at")}=r.d),0) AS pix,
        COALESCE((SELECT COUNT(*) FROM payments WHERE status='paid' AND ${D("COALESCE(paid_at,created_at)")}=r.d),0) AS paid
      FROM r ORDER BY r.d ASC`);
    const visitorsByDay = await queryAll<{ d: string; n: number }>(
      `SELECT ${D("COALESCE(started_at,last_activity)")} AS d, COUNT(*) AS n FROM access_ips
       WHERE ${D("COALESCE(started_at,last_activity)")}>=date('now','-3 hours','-13 days') GROUP BY d`
    );
    const vmap = new Map(visitorsByDay.map((v) => [v.d, v.n]));
    const series = days.map((x) => ({ ...x, visitors: vmap.get(x.d) || 0 }));

    const byPlan = await queryAll<{ plan_id: string; label: string | null; sales: number; revenue: number }>(
      `SELECT p.plan_id, pl.label, COUNT(*) AS sales, COALESCE(SUM(p.amount),0) AS revenue
       FROM payments p LEFT JOIN plans pl ON pl.id = p.plan_id WHERE p.status='paid'
       GROUP BY p.plan_id ORDER BY revenue DESC`
    );
    const topMedia = await queryAll<{ id: string; title: string; views: number; completed: number; likes: number }>(
      `SELECT m.id, m.title,
        COALESCE((SELECT SUM(views) FROM media_views v WHERE v.media_id=m.id),0) AS views,
        COALESCE((SELECT SUM(completed) FROM media_views v WHERE v.media_id=m.id),0) AS completed,
        (SELECT COUNT(*) FROM media_likes l WHERE l.media_id=m.id) AS likes
       FROM media_contents m ORDER BY views DESC, likes DESC LIMIT 5`
    );
    const recent = await queryAll(
      `SELECT payer_name, plan_id, amount, status, created_at, paid_at FROM payments ORDER BY created_at DESC LIMIT 8`
    );
    return NextResponse.json({ pay, usr, series, byPlan, topMedia, recent });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
