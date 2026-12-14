import { NextResponse } from "next/server";
import { exec, queryFirst } from "@/lib/db";
import { findAccess } from "@/lib/access";
import { ensureProfile } from "@/lib/profile";
import { backupUser, getAvatarBucket, userFolder } from "@/lib/avatar";
import { getSbConfig, publicUrl, removePaths, uploadObject } from "@/lib/supabase";

export const dynamic = "force-dynamic";

const MAX = 512 * 1024;
const err = (error: string, status = 400) => NextResponse.json({ error }, { status });

/** Confere o conteúdo real do arquivo (não confia no tipo enviado pelo navegador). */
function sniff(b: Uint8Array): { type: string; ext: string } | null {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { type: "image/jpeg", ext: "jpg" };
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return { type: "image/png", ext: "png" };
  const tag = (i: number) => String.fromCharCode(...b.slice(i, i + 4));
  if (tag(0) === "RIFF" && tag(8) === "WEBP") return { type: "image/webp", ext: "webp" };
  return null;
}

/** Apaga a foto anterior (falha aqui não impede a troca). */
async function removeOld(url: string | null) {
  if (!url) return;
  try {
    if (url.startsWith("/api/files/")) return; // arquivo legado: armazenamento local desativado
    const cfg = await getSbConfig();
    const m = /\/object\/public\/([^/]+)\/((?:avatars|users)\/[^?]+)$/.exec(url);
    if (cfg && m) await removePaths(cfg, decodeURIComponent(m[1]), [decodeURIComponent(m[2])]);
  } catch {
    /* ignora */
  }
}

export async function POST(req: Request) {
  const a = await findAccess(req);
  if (!a) return err("Sessão não encontrada", 401);
  if (Number(req.headers.get("content-length") || 0) > MAX) return err("Imagem muito grande", 413);
  const body = await req.arrayBuffer();
  if (!body.byteLength || body.byteLength > MAX) return err("Imagem muito grande", 413);
  const kind = sniff(new Uint8Array(body.slice(0, 12)));
  if (!kind) return err("Envie uma imagem JPG, PNG ou WEBP", 415);
  await ensureProfile(a.session_id);
  // ?kind=banner salva a capa do perfil; sem parâmetro, a foto
  const banner = new URL(req.url).searchParams.get("kind") === "banner";
  const column = banner ? "banner_url" : "avatar_url";
  const prefix = banner ? "banner" : "avatar";
  const old = await queryFirst<{ url: string | null }>(`SELECT ${column} AS url FROM user_profiles WHERE session_id = ?`, a.session_id);
  const file = `${crypto.randomUUID()}.${kind.ext}`;
  let url: string;
  try {
    const name = await getAvatarBucket();
    const cfg = name ? await getSbConfig() : null;
    if (name && cfg) {
      const path = `${userFolder(a.session_id)}/${prefix}-${file}`;
      await uploadObject(cfg, name, path, body, kind.type);
      url = publicUrl(cfg, name, path);
    } else {
      return err("Bucket Users não configurado no Supabase Storage", 503);
    }
  } catch {
    return err("Não foi possível salvar a foto agora", 502);
  }
  await exec(`UPDATE user_profiles SET ${column} = ? WHERE session_id = ?`, url, a.session_id);
  await removeOld(old?.url || null);
  await backupUser(a.session_id, true);
  return NextResponse.json({ [column]: url });
}
