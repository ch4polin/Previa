import { NextResponse } from "next/server";
import { createAccount } from "@/lib/system-accounts";
import { assertAdmin } from "@/lib/auth";
import { exec, queryAll, queryFirst } from "@/lib/db";
import { accountData, backupUser } from "@/lib/avatar";
import { grantAccess, grantMinutes } from "@/lib/access";

export const dynamic = "force-dynamic";

const no = () => NextResponse.json({ error: "unauthorized" }, { status: 401 });
const bad = (m: string) => NextResponse.json({ error: m }, { status: 400 });
const fail = (e: unknown) => NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });

export async function GET(req: Request) {
  if (!(await assertAdmin(req))) return no();
  try {
    const sid = new URL(req.url).searchParams.get("sid");
    if (sid && new URL(req.url).searchParams.get("dados")) {
      return NextResponse.json(await accountData(sid));
    }
    if (sid) {
      const comments = await queryAll(
        "SELECT id, media_id, text, is_hidden, created_at FROM media_comments WHERE session_id = ? ORDER BY created_at DESC LIMIT 50",
        sid
      );
      const payments = await queryAll(
        "SELECT plan_id, amount, status, created_at, paid_at FROM payments WHERE session_id = ? ORDER BY created_at DESC LIMIT 20",
        sid
      );
      const views = await queryAll(
        "SELECT media_id, views, completed, max_percent, watch_seconds, last_at FROM media_views WHERE session_id = ? ORDER BY last_at DESC LIMIT 30",
        sid
      );
      return NextResponse.json({ comments, payments, views });
    }
    // Garante perfil para tokens antigos
    await exec(
      `INSERT OR IGNORE INTO user_profiles (session_id, name, role, created_at)
       SELECT session_id, 'Visitante ' || upper(substr(session_id, 1, 4)), 'visitor', COALESCE(started_at, datetime('now')) FROM access_ips`
    );
    const users = await queryAll(
      `SELECT p.session_id, p.name, p.role, p.verified, p.source, p.created_at, p.avatar_url, p.last_seen, p.chat_at, a.ip, a.plan, a.expires_at, a.permanent,
        (SELECT COUNT(*) FROM media_likes l WHERE l.session_id = p.session_id) AS likes,
        (SELECT COUNT(*) FROM media_comments c WHERE c.session_id = p.session_id) AS comments,
        (SELECT COALESCE(SUM(views),0) FROM media_views v WHERE v.session_id = p.session_id) AS views,
        (SELECT COALESCE(SUM(completed),0) FROM media_views v WHERE v.session_id = p.session_id) AS completed,
        (SELECT COALESCE(SUM(amount),0) FROM payments y WHERE y.session_id = p.session_id AND y.status = 'paid') AS paid
       FROM user_profiles p LEFT JOIN access_ips a ON a.session_id = p.session_id
       ORDER BY COALESCE(p.chat_at, p.last_seen, p.created_at) DESC LIMIT 2000`
    );
    return NextResponse.json({ users });
  } catch (e) {
    return fail(e);
  }
}


/** Cria usuário real (token + perfil + acesso), inclusive contas criadas pelo administrador. */
export async function POST(req: Request) {
  if (!(await assertAdmin(req))) return no();
  try {
    const b = await req.json().catch(() => ({}));
    const name = String(b.name || b.handle || "").trim().slice(0, 30) || "System";
    const role = ["visitor", "member", "vip", "support", "mod", "admin"].includes(b.role) ? b.role : "member";
    const source = String(b.source || "system");
    let sid: string;
    try {
      sid = await createAccount({ name, role, source, days: b.permanent ? null : Number(b.days) || 365, permanent: !!b.permanent, verified: !!b.verified });
    } catch (e) {
      return bad(e instanceof Error ? e.message : "Falha ao criar");
    }
    await backupUser(sid, true);
    const user = await queryFirst(
      `SELECT p.session_id, p.name, p.role, p.verified, p.source, p.created_at, p.avatar_url, a.plan, a.expires_at, a.permanent
       FROM user_profiles p LEFT JOIN access_ips a ON a.session_id = p.session_id WHERE p.session_id = ?`,
      sid
    );
    return NextResponse.json({ ok: true, user, token: sid });
  } catch (e) {
    return fail(e);
  }
}

// PATCH { sid, action: grant|permanent|revoke|rename|role, days?, name?, role? } ou { comment_id, hidden }
export async function PATCH(req: Request) {
  if (!(await assertAdmin(req))) return no();
  try {
    const b = await req.json();
    if (b.comment_id) {
      await exec("UPDATE media_comments SET is_hidden = ? WHERE id = ?", b.hidden ? 1 : 0, b.comment_id);
      return NextResponse.json({ ok: true });
    }
    const sid = String(b.sid || "");
    if (!sid) return bad("sid required");
    const acc = await queryFirst<{ ip_hash: string }>("SELECT ip_hash FROM access_ips WHERE session_id = ?", sid);
    switch (b.action) {
      case "grant": {
        if (!acc) return bad("usuário sem acesso registrado");
        const days = Math.floor(Number(b.days));
        if (!(days > 0)) return bad("dias inválidos");
        await exec("UPDATE access_ips SET permanent = 0 WHERE ip_hash = ? AND plan = 'revoked'", acc.ip_hash);
        await grantAccess(acc.ip_hash, days, "admin");
        break;
      }
      case "minutes": {
        if (!acc) return bad("usuário sem acesso registrado");
        const min = Math.floor(Number(b.minutes));
        if (!(min >= 10) || min % 10 || min > 14400) return bad("minutos devem ser múltiplos de 10");
        await grantMinutes(acc.ip_hash, min);
        break;
      }
      case "permanent":
        if (!acc) return bad("usuário sem acesso registrado");
        await grantAccess(acc.ip_hash, null, "admin");
        break;
      case "revoke":
        if (!acc) return bad("usuário sem acesso registrado");
        await exec("UPDATE access_ips SET permanent = 0, plan = 'revoked', expires_at = ? WHERE ip_hash = ?", new Date().toISOString(), acc.ip_hash);
        break;
      case "rename": {
        const name = String(b.name || "").trim().slice(0, 30);
        if (name.length < 2) return bad("nome muito curto");
        await exec("UPDATE user_profiles SET name = ? WHERE session_id = ?", name, sid);
        await backupUser(sid, true);
        break;
      }
      case "role": {
        const role = ["visitor", "member", "vip", "support", "mod", "admin"].includes(b.role) ? b.role : "";
        if (!role) return bad("role inválido");
        await exec("UPDATE user_profiles SET role = ? WHERE session_id = ?", role, sid);
        break;
      }
      case "verify":
        await exec("UPDATE user_profiles SET verified = ? WHERE session_id = ?", b.verified ? 1 : 0, sid);
        break;
      case "revoke_password":
        await exec("UPDATE user_profiles SET pass_hash = NULL, pass_salt = NULL WHERE session_id = ?", sid);
        break;
      case "avatar":
        await exec("UPDATE user_profiles SET avatar_url = ? WHERE session_id = ?", b.avatar_url ? String(b.avatar_url) : null, sid);
        break;
      case "bio":
        await exec("UPDATE user_profiles SET bio = ? WHERE session_id = ?", String(b.bio || "").slice(0, 300), sid);
        break;
      default:
        return bad("ação inválida");
    }
    return NextResponse.json({ ok: true });
  } catch (e) {
    return fail(e);
  }
}

// DELETE { sid } apaga um usuário e seus posts; DELETE { all: "users" | "system" } limpa todos os usuários da aba.
export async function DELETE(req: Request) {
  if (!(await assertAdmin(req))) return no();
  try {
    const b = await req.json().catch(() => ({}));
    let rows: { session_id: string }[] = [];
    if (b.sid) {
      rows = [{ session_id: String(b.sid) }];
    } else if (b.all === "system") {
      rows = await queryAll<{ session_id: string }>("SELECT session_id FROM user_profiles WHERE COALESCE(source, '') = 'system'");
    } else if (b.all === "users") {
      rows = await queryAll<{ session_id: string }>("SELECT session_id FROM user_profiles WHERE COALESCE(source, '') <> 'system'");
    } else {
      return bad("informe sid ou all");
    }
    const sids = [...new Set(rows.map((r) => r.session_id).filter(Boolean))];
    if (!sids.length) return NextResponse.json({ ok: true, removed: 0 });

    // Materializa IDs para evitar DELETE com subquery na mesma tabela (SQLite).
    const ph = sids.map(() => "?").join(",");
    const nameKeys = await queryAll<{ name_key: string }>(
      `SELECT name_key FROM user_profiles WHERE session_id IN (${ph}) AND name_key IS NOT NULL`,
      ...sids
    );
    const keys = nameKeys.map((k) => k.name_key).filter(Boolean);
    if (keys.length) {
      const kph = keys.map(() => "?").join(",");
      await exec(`DELETE FROM profile_likes WHERE target_key IN (${kph})`, ...keys).catch(() => {});
    }
    await exec(`DELETE FROM profile_likes WHERE from_session IN (${ph})`, ...sids).catch(() => {});
    await exec(`DELETE FROM dm_messages WHERE from_session IN (${ph}) OR to_session IN (${ph})`, ...sids, ...sids).catch(() => {});
    await exec(`DELETE FROM notifications WHERE to_session IN (${ph})`, ...sids).catch(() => {});
    for (const table of [
      "social_comments", "social_likes", "social_stories", "social_posts", "forum_posts", "user_videos", "chat_messages",
      "media_likes", "media_saves", "media_comments", "media_views", "media_reports", "user_achievements", "ad_reactions", "ad_comments",
      "agent_accounts", "temporary_sessions", "dm_ai_pending",
    ]) {
      await exec(`DELETE FROM ${table} WHERE session_id IN (${ph})`, ...sids).catch(() => {});
    }
    // dm_ai_pending também usa from_session
    await exec(`DELETE FROM dm_ai_pending WHERE from_session IN (${ph})`, ...sids).catch(() => {});
    await exec(`DELETE FROM access_ips WHERE session_id IN (${ph})`, ...sids);
    await exec(`DELETE FROM user_profiles WHERE session_id IN (${ph})`, ...sids);
    // Remove acessos órfãos (sessão sem perfil) para liberar novo teste no mesmo aparelho.
    await exec("DELETE FROM access_ips WHERE session_id NOT IN (SELECT session_id FROM user_profiles)").catch(() => {});
    for (const sid of sids) {
      await exec("DELETE FROM app_kv WHERE k = ?", `ub:${sid}`).catch(() => {});
    }
    return NextResponse.json({ ok: true, removed: sids.length });
  } catch (e) {
    return fail(e);
  }
}
