import { NextResponse } from "next/server";
import { findAccess, stateOf } from "@/lib/access";
import { queryFirst } from "@/lib/db";
import { getAvatarBucket } from "@/lib/avatar";
import { socialFolder } from "@/lib/social-media";
import { getSbConfig, publicUrl, signedUpload, uploadObject } from "@/lib/supabase";

export const dynamic = "force-dynamic";

const MAX_IMG = 6 * 1024 * 1024;
const MAX_VIDEO = 200 * 1024 * 1024;
const VIDEO_EXT = /^(mp4|webm|mov|m4v)$/;
const err = (error: string, status = 400) => NextResponse.json({ error }, { status });

function sniff(b: Uint8Array): { type: string; ext: string } | null {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { type: "image/jpeg", ext: "jpg" };
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return { type: "image/png", ext: "png" };
  const tag = (i: number) => String.fromCharCode(...b.slice(i, i + 4));
  if (tag(0) === "RIFF" && tag(8) === "WEBP") return { type: "image/webp", ext: "webp" };
  return null;
}

// multipart {file} → foto · JSON {action:"sign", filename, size} → URL para enviar vídeo direto ao bucket Users.
export async function POST(req: Request) {
  const a = await findAccess(req);
  if (!a || !stateOf(a).allowed) return err("Acesso necessário", 401);
  const me = await queryFirst<{ name_key: string | null }>("SELECT name_key FROM user_profiles WHERE session_id = ?", a.session_id);
  if (!me?.name_key) return err("Crie seu usuário primeiro", 403);
  const bucket = await getAvatarBucket();
  const cfg = bucket ? await getSbConfig() : null;

  if ((req.headers.get("content-type") || "").includes("application/json")) {
    const b = await req.json().catch(() => ({}));
    if (b.action !== "sign") return err("ação inválida");
    if (!bucket || !cfg) return err("Envio de vídeo indisponível no momento", 503);
    const ext = String(b.filename || "").split(".").pop()?.toLowerCase() || "";
    if (!VIDEO_EXT.test(ext)) return err("Envie um vídeo MP4, WEBM ou MOV");
    const size = Number(b.size) || 0;
    if (size <= 0 || size > MAX_VIDEO) return err("Vídeo acima de 200 MB");
    const path = `${socialFolder(a.session_id)}${crypto.randomUUID()}.${ext}`;
    try {
      return NextResponse.json({ uploadUrl: await signedUpload(cfg, bucket, path), url: publicUrl(cfg, bucket, path), type: "video" });
    } catch {
      return err("Não foi possível iniciar o envio", 502);
    }
  }

  const form = await req.formData().catch(() => null);
  const f = form?.get("file");
  if (!f || typeof f === "string") return err("Arquivo não enviado");
  const body = await (f as File).arrayBuffer();
  if (!body.byteLength || body.byteLength > MAX_IMG) return err("Imagem muito grande", 413);
  const kind = sniff(new Uint8Array(body.slice(0, 12)));
  if (!kind) return err("Envie uma imagem JPG, PNG ou WEBP", 415);
  const id = crypto.randomUUID();
  try {
    if (bucket && cfg) {
      const path = `${socialFolder(a.session_id)}${id}.${kind.ext}`;
      await uploadObject(cfg, bucket, path, body, kind.type);
      return NextResponse.json({ url: publicUrl(cfg, bucket, path), type: "image" });
    }
    return err("Bucket Users não configurado no Supabase Storage", 503);
  } catch {
    return err("Não foi possível salvar a imagem agora", 502);
  }
}
