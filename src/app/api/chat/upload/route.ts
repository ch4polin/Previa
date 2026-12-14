import { NextResponse } from "next/server";
import { findAccess, ensureAccess, readCookie, DEVICE_COOKIE } from "@/lib/access";
import { getChatBucket } from "@/lib/avatar";
import { getSbConfig, publicUrl, uploadObject } from "@/lib/supabase";

export const dynamic = "force-dynamic";

const MAX = 8 * 1024 * 1024;

export async function POST(req: Request) {
  try {
    const dev = readCookie(req, DEVICE_COOKIE) || crypto.randomUUID();
    const a = (await findAccess(req)) || (await ensureAccess(req, dev));
    if (!a) return NextResponse.json({ error: "sem sessão" }, { status: 401 });
    const form = await req.formData();
    const file = form.get("file");
    if (!file || typeof file === "string") return NextResponse.json({ error: "arquivo" }, { status: 400 });
    const f = file as File;
    if (!f.type.startsWith("image/")) return NextResponse.json({ error: "somente imagem" }, { status: 415 });
    if (f.size > MAX) return NextResponse.json({ error: "imagem muito grande (máx 8MB)" }, { status: 413 });
    const ext = (f.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 5) || "jpg";
    const key = `chat/${a.session_id}/${Date.now()}-${crypto.randomUUID().slice(0, 8)}.${ext}`;
    const buf = await f.arrayBuffer();
    const chatName = await getChatBucket();
    const cfg = chatName ? await getSbConfig() : null;
    if (chatName && cfg) {
      await uploadObject(cfg, chatName, key, buf, f.type);
      return NextResponse.json({ url: publicUrl(cfg, chatName, key) });
    }
    return NextResponse.json({ error: "Bucket Chat não configurado no Supabase Storage" }, { status: 503 });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "falha" }, { status: 500 });
  }
}
