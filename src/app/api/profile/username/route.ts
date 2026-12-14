import { NextResponse } from "next/server";
import { queryFirst } from "@/lib/db";
import { findAccess } from "@/lib/access";
import { cleanUsername, usernameKey, validateUsername } from "@/lib/username";

export const dynamic = "force-dynamic";

// Checagem em tempo real: o nome está livre no banco?
export async function GET(req: Request) {
  const a = await findAccess(req);
  if (!a) return NextResponse.json({ error: "none" }, { status: 401 });
  const name = cleanUsername(new URL(req.url).searchParams.get("u"));
  const bad = validateUsername(name, a.session_id);
  if (bad) return NextResponse.json({ available: false, reason: bad, code: "invalid" });
  const taken = await queryFirst<{ session_id: string }>(
    "SELECT session_id FROM user_profiles WHERE name_key = ? AND session_id <> ?",
    usernameKey(name),
    a.session_id
  );
  if (taken) return NextResponse.json({ available: false, reason: "Este usuário já está em uso", code: "taken" });
  return NextResponse.json({ available: true, name });
}
