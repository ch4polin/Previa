import { NextResponse } from "next/server";
import { assertAdmin } from "@/lib/auth";
import { exec, queryFirst } from "@/lib/db";
import { ensureProfile } from "@/lib/profile";
import { backupUser, getAvatarBucket, userFolder } from "@/lib/avatar";
import { getSbConfig, publicUrl, removePaths, uploadObject } from "@/lib/supabase";

export const dynamic = "force-dynamic";

const MAX = 2 * 1024 * 1024;
const err = (error: string, status = 400) => NextResponse.json({ error }, { status });

function sniff(b: Uint8Array): { type: string; ext: string } | null {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { type: "image/jpeg", ext: "jpg" };
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return { type: "image/png", ext: "png" };
  const tag = (i: number) => String.fromCharCode(...b.slice(i, i + 4));
  if (tag(0) === "RIFF" && tag(8) === "WEBP") return { type: "image/webp", ext: "webp" };
  return null;
}

// multipart { sid, file } → envia a foto do usuário para a pasta dele no bucket Users do Supabase Storage e grava no perfil.
export async function POST(req: Request) {
  if (!(await assertAdmin(req))) return err("unauthorized", 401);
  try {
    const form = await req.formData();
    const sid = String(form.get("sid") || "");
    const f = form.get("file");
    if (!sid || !f || typeof f === "string") return err("sid e arquivo são obrigatórios");
    if (!(await queryFirst("SELECT session_id FROM access_ips WHERE session_id = ?", sid))) return err("Usuário não encontrado", 404);
    const body = await (f as File).arrayBuffer();
    if (!body.byteLength || body.byteLength > MAX) return err("Imagem muito grande (máx. 2 MB)", 413);
    const kind = sniff(new Uint8Array(body.slice(0, 12)));
    if (!kind) return err("Envie uma imagem JPG, PNG ou WEBP", 415);
    await ensureProfile(sid);
    const old = await queryFirst<{ avatar_url: string | null }>("SELECT avatar_url FROM user_profiles WHERE session_id = ?", sid);
    const file = `${crypto.randomUUID()}.${kind.ext}`;
    let url: string;
    const name = await getAvatarBucket();
    const cfg = name ? await getSbConfig() : null;
    if (name && cfg) {
      const path = `${userFolder(sid)}/avatar-${file}`;
      await uploadObject(cfg, name, path, body, kind.type);
      url = publicUrl(cfg, name, path);
    } else {
      return err("Bucket Users não configurado no Supabase Storage", 503);
    }
    await exec("UPDATE user_profiles SET avatar_url = ? WHERE session_id = ?", url, sid);
    try {
      const o = old?.avatar_url;
      if (o?.startsWith("/api/files/")) { /* arquivo legado: não há armazenamento local ativo */ }
      else if (o) {
        const c = await getSbConfig();
        const m = /\/object\/public\/([^/]+)\/((?:avatars|users)\/[^?]+)$/.exec(o);
        if (c && m) await removePaths(c, decodeURIComponent(m[1]), [decodeURIComponent(m[2])]);
      }
    } catch { /* foto antiga órfã não impede a troca */ }
    await backupUser(sid, true);
    return NextResponse.json({ ok: true, avatar_url: url });
  } catch (e) {
    return err(e instanceof Error ? e.message : String(e), 500);
  }
}
