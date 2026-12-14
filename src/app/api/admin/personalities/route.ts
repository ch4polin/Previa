import { NextResponse } from "next/server";
import { assertAdmin } from "@/lib/auth";
import {
  listPersonalities,
  getPersonality,
  createPersonality,
  updatePersonality,
  deletePersonality,
} from "@/lib/agents/personalities";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  if (!(await assertAdmin(req))) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  try {
    const url = new URL(req.url);
    const id = url.searchParams.get("id");
    if (id) {
      const item = await getPersonality(id);
      if (!item) return NextResponse.json({ error: "not found" }, { status: 404 });
      return NextResponse.json({ personality: item });
    }
    const items = await listPersonalities();
    return NextResponse.json({ personalities: items });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}

export async function POST(req: Request) {
  if (!(await assertAdmin(req))) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  try {
    const body = await req.json().catch(() => ({}));
    const action = String(body.action || "create");
    if (action === "create") {
      if (!body.name) return NextResponse.json({ error: "name required" }, { status: 400 });
      const item = await createPersonality(body);
      return NextResponse.json({ ok: true, personality: item });
    }
    if (action === "update") {
      if (!body.id) return NextResponse.json({ error: "id required" }, { status: 400 });
      await updatePersonality(body.id, body);
      return NextResponse.json({ ok: true });
    }
    if (action === "delete") {
      if (!body.id) return NextResponse.json({ error: "id required" }, { status: 400 });
      await deletePersonality(body.id);
      return NextResponse.json({ ok: true });
    }
    return NextResponse.json({ error: "unknown action" }, { status: 400 });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
