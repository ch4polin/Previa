import { NextResponse } from "next/server";
import { findAccess } from "@/lib/access";
import { exec, queryAll, queryFirst } from "@/lib/db";
import { frameIndex, frameUnlocked } from "@/lib/frames";
import { ROLE_SQL } from "@/lib/roles";
import { refreshAccountProgress } from "@/lib/progress";

export const dynamic = "force-dynamic";

const SEED = [
  { id: "ach_welcome", code: "welcome", title: "Bem-vindo", description: "Criou a conta", icon: "👋", min_level: 1 },
  { id: "ach_first_post", code: "first_post", title: "Primeiro post", description: "Publicou no feed", icon: "✍️", min_level: 1 },
  { id: "ach_social", code: "social", title: "Social", description: "Nível 3+", icon: "⭐", min_level: 3 },
  { id: "ach_veteran", code: "veteran", title: "Veterano", description: "Nível 5+", icon: "🏆", min_level: 5 },
  { id: "ach_vip", code: "vip_badge", title: "VIP", description: "Cargo VIP", icon: "💎", min_level: 1 },
];

const FRAMES = [
  { id: "frame_none", name: "Padrão", css_class: "ring-1 ring-white/15", min_level: 1, min_days: 0 },
  { id: "frame_gold", name: "Dourado", css_class: "ring-2 ring-amber-400/70 shadow-[0_0_12px_rgba(251,191,36,0.35)]", min_level: 2, min_days: 3 },
  { id: "frame_pink", name: "Neon", css_class: "ring-2 ring-pink-500/80 shadow-[0_0_14px_rgba(236,72,153,0.4)]", min_level: 3, min_days: 7 },
  { id: "frame_cyan", name: "Ciano", css_class: "ring-2 ring-cyan-400/70 shadow-[0_0_12px_rgba(34,211,238,0.35)]", min_level: 4, min_days: 14 },
  { id: "frame_legend", name: "Lenda", css_class: "ring-2 ring-violet-400/80 shadow-[0_0_16px_rgba(167,139,250,0.45)]", min_level: 5, min_days: 30 },
];

async function seed() {
  for (const a of SEED) {
    await exec(
      "INSERT OR IGNORE INTO achievements (id, code, title, description, icon, min_level) VALUES (?, ?, ?, ?, ?, ?)",
      a.id, a.code, a.title, a.description, a.icon, a.min_level
    );
  }
  for (const f of FRAMES) {
    await exec(
      "INSERT OR IGNORE INTO profile_frames (id, name, css_class, min_level, min_days) VALUES (?, ?, ?, ?, ?)",
      f.id, f.name, f.css_class, f.min_level, f.min_days
    );
  }
}

export async function GET(req: Request) {
  try {
    await seed();
    const a = await findAccess(req);
    const name = new URL(req.url).searchParams.get("name");
    let sid = a?.session_id || "";
    if (name) {
      const u = await queryFirst<{ session_id: string }>("SELECT session_id FROM user_profiles WHERE name = ? OR name_key = ?", name, name.toLowerCase());
      if (u) sid = u.session_id;
    }
    const all = await queryAll("SELECT * FROM achievements ORDER BY min_level");
    const frames = await queryAll("SELECT * FROM profile_frames ORDER BY min_level, min_days");
    let unlocked: { achievement_id: string; highlighted: number; unlocked_at: string }[] = [];
    let profile: Record<string, unknown> | null = null;
    if (sid) {
      await refreshAccountProgress(sid);
      unlocked = await queryAll("SELECT achievement_id, highlighted, unlocked_at FROM user_achievements WHERE session_id = ?", sid);
      profile = await queryFirst(
        "SELECT session_id, name, bio, avatar_url, banner_url, frame_id, level, xp, role, created_at FROM user_profiles WHERE session_id = ?",
        sid
      );
    }
    // O token é credencial de login: só o próprio dono recebe o seu.
    if (profile && profile.session_id !== a?.session_id) delete profile.session_id;
    return NextResponse.json({ achievements: all, frames, unlocked, profile });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    await seed();
    const a = await findAccess(req);
    if (!a) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    const b = await req.json().catch(() => ({}));
    const action = String(b.action || "");
    if (action === "highlight") {
      const id = String(b.achievement_id || "");
      await exec("UPDATE user_achievements SET highlighted = 0 WHERE session_id = ?", a.session_id);
      if (id) await exec("UPDATE user_achievements SET highlighted = 1 WHERE session_id = ? AND achievement_id = ?", a.session_id, id);
      return NextResponse.json({ ok: true });
    }
    if (action === "frame") {
      const id = String(b.frame_id || "frame_none");
      // Moldura em imagem: confere cargo e nível no servidor (VIP, nível ou ADM).
      if (id.startsWith("img:")) {
        if (!frameIndex(id)) return NextResponse.json({ error: "Moldura inválida" }, { status: 400 });
        const u = await queryFirst<{ role: string }>(
          `SELECT ${ROLE_SQL()} AS role FROM user_profiles p LEFT JOIN access_ips a ON a.session_id = p.session_id WHERE p.session_id = ?`,
          a.session_id
        );
        const level = (await refreshAccountProgress(a.session_id)).level;
        if (!frameUnlocked(id, u?.role, level)) return NextResponse.json({ error: "Moldura bloqueada" }, { status: 403 });
      }
      await exec("UPDATE user_profiles SET frame_id = ? WHERE session_id = ?", id, a.session_id);
      return NextResponse.json({ ok: true });
    }
    if (action === "banner") {
      await exec("UPDATE user_profiles SET banner_url = ? WHERE session_id = ?", b.banner_url ? String(b.banner_url) : null, a.session_id);
      return NextResponse.json({ ok: true });
    }
    if (action === "bio") {
      await exec("UPDATE user_profiles SET bio = ? WHERE session_id = ?", String(b.bio || "").slice(0, 280), a.session_id);
      return NextResponse.json({ ok: true });
    }
    if (action === "unlock_welcome") {
      await exec(
        "INSERT OR IGNORE INTO user_achievements (session_id, achievement_id, highlighted, unlocked_at) VALUES (?, 'ach_welcome', 0, ?)",
        a.session_id,
        new Date().toISOString()
      );
      return NextResponse.json({ ok: true });
    }
    return NextResponse.json({ error: "ação" }, { status: 400 });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
