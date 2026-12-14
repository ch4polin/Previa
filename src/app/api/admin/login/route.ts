import { NextResponse } from "next/server";
import { PANEL_COOKIE, PANEL_TTL, assertAdmin, getPanelPassword, panelToken } from "@/lib/auth";

export async function GET(req: Request) {
  return NextResponse.json({ authenticated: await assertAdmin(req) });
}

export async function POST(req: Request) {
  let password = "";
  try {
    const body = await req.json();
    password = String(body.password || "");
  } catch {
    /* corpo inválido */
  }
  if (!password || password !== getPanelPassword()) {
    return NextResponse.json({ error: "Senha incorreta" }, { status: 401 });
  }
  const res = NextResponse.json({ ok: true });
  res.cookies.set(PANEL_COOKIE, await panelToken(), {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: PANEL_TTL,
    path: "/",
  });
  return res;
}

export async function DELETE() {
  const res = NextResponse.json({ ok: true });
  res.cookies.set(PANEL_COOKIE, "", { path: "/", maxAge: 0 });
  return res;
}
