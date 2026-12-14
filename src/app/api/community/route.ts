import { NextResponse } from "next/server";
import { queryAll, queryFirst } from "@/lib/db";
import { findAccess, stateOf } from "@/lib/access";
import { AWAY_MS, RANK_SQL, ROLE_SQL, statusOf } from "@/lib/roles";

export const dynamic = "force-dynamic";

const ROLE = ROLE_SQL();

// Membros. filter: all | online | staff | discover (quem você ainda não curtiu, embaralhado — estilo "deslizar").
export async function GET(req: Request) {
  try {
    const a = await findAccess(req);
    if (!a || !stateOf(a).allowed) return NextResponse.json({ users: [] }, { status: 401 });
    const u = new URL(req.url);
    const q = (u.searchParams.get("q") || "").trim().toLowerCase().replace(/[%_]/g, "").slice(0, 20);
    const filter = u.searchParams.get("filter") || "all";
    const cutoff = new Date(Date.now() - AWAY_MS).toISOString();
    const me = await queryFirst<{ name_key: string | null }>("SELECT name_key FROM user_profiles WHERE session_id = ?", a.session_id);
    const cols = `p.name, p.avatar_url, p.frame_id, p.last_seen, p.away, p.chat_at, p.verified, ${ROLE} AS role,
        (p.last_seen > ?1) AS online,
        (SELECT COUNT(*) FROM profile_likes l WHERE l.target_key = p.name_key) AS likes,
        (SELECT COUNT(*) FROM profile_likes l WHERE l.target_key = p.name_key AND l.from_session = ?2) AS liked,
        (SELECT COUNT(*) FROM profile_likes l WHERE l.target_key = ?6 AND l.from_session = p.session_id) AS likes_me`;
    const from = "FROM user_profiles p LEFT JOIN access_ips a ON a.session_id = p.session_id WHERE p.name_key IS NOT NULL";
    const base = [cutoff, a.session_id, q, `%${q}%`, filter === "online" ? 1 : 0, me?.name_key || ""];

    if (filter === "discover") {
      const users = await queryAll(
        `SELECT ${cols} ${from} AND p.session_id <> ?2
           AND NOT EXISTS (SELECT 1 FROM profile_likes l WHERE l.target_key = p.name_key AND l.from_session = ?2)
         ORDER BY online DESC, p.verified DESC, RANDOM() LIMIT 20`,
        ...base
      );
      return NextResponse.json({ users: withStatus(users) });
    }
    const users = await queryAll(
      `SELECT ${cols} ${from}
         AND (?3 = '' OR p.name_key LIKE ?4) AND (?5 = 0 OR p.last_seen > ?1)
         ${filter === "staff" ? `AND ${ROLE} IN ('admin','mod','support')` : ""}
       ORDER BY online DESC, p.verified DESC, ${RANK_SQL(ROLE)} DESC, p.last_seen DESC LIMIT 2000`,
      ...base
    );
    return NextResponse.json({ users: withStatus(users) });
  } catch {
    return NextResponse.json({ users: [] });
  }
}

function withStatus(users: Record<string, unknown>[]) {
  return users.map((u) => {
    const status = statusOf(u.last_seen as string | null, u.away as number, u.chat_at as string | null);
    return { ...u, status, online: status !== "offline" };
  });
}
