import { NextResponse } from "next/server";
import { exec, queryAll, queryFirst } from "@/lib/db";
import { findAccess, stateOf } from "@/lib/access";
import { getAvatarBucket, backupUser, userFolder } from "@/lib/avatar";
import { getSbConfig, publicUrl, removePaths, signedUpload } from "@/lib/supabase";
import { cleanUsername, usernameKey } from "@/lib/username";

export const dynamic = "force-dynamic";

const MAX_BYTES = 300 * 1024 * 1024;
const MAX_VIDEOS = 20;
const EXT = /^(mp4|webm|mov|m4v)$/;
const err = (error: string, status = 400) => NextResponse.json({ error }, { status });

// Vídeos de um usuário: ?name=fulano (públicos) ou, sem nome, os meus.
export async function GET(req: Request) {
  const a = await findAccess(req);
  if (!a) return err("Sessão não encontrada", 401);
  const name = new URL(req.url).searchParams.get("name");
  let sid = a.session_id;
  if (name) {
    const t = await queryFirst<{ session_id: string }>("SELECT session_id FROM user_profiles WHERE name_key = ?", usernameKey(cleanUsername(name)));
    if (!t) return NextResponse.json({ videos: [] });
    sid = t.session_id;
  }
  const videos = await queryAll("SELECT id, url, title, size, created_at FROM user_videos WHERE session_id = ? ORDER BY created_at DESC LIMIT 50", sid);
  return NextResponse.json({ videos, mine: sid === a.session_id });
}

// { action: "sign", filename, size } → URL para enviar direto à pasta do usuário · { action: "confirm", path, title } → registra
export async function POST(req: Request) {
  const a = await findAccess(req);
  if (!a || !stateOf(a).allowed) return err("Acesso necessário", 401);
  const me = await queryFirst<{ name_key: string | null }>("SELECT name_key FROM user_profiles WHERE session_id = ?", a.session_id);
  if (!me?.name_key) return err("Crie seu usuário primeiro", 403);
  const bucket = await getAvatarBucket();
  const cfg = bucket ? await getSbConfig() : null;
  if (!bucket || !cfg) return err("Envio de vídeos indisponível no momento", 503);
  const b = await req.json().catch(() => ({}));
  const folder = `${userFolder(a.session_id)}/videos/`;

  if (b.action === "sign") {
    const ext = String(b.filename || "").split(".").pop()?.toLowerCase() || "";
    if (!EXT.test(ext)) return err("Envie um vídeo MP4, WEBM ou MOV");
    const size = Number(b.size) || 0;
    if (size <= 0 || size > MAX_BYTES) return err("Vídeo acima de 300 MB");
    const n = await queryFirst<{ n: number }>("SELECT COUNT(*) AS n FROM user_videos WHERE session_id = ?", a.session_id);
    if (Number(n?.n || 0) >= MAX_VIDEOS) return err(`Limite de ${MAX_VIDEOS} vídeos. Apague algum para enviar outro.`);
    const path = `${folder}${crypto.randomUUID()}.${ext}`;
    try {
      return NextResponse.json({ uploadUrl: await signedUpload(cfg, bucket, path), path });
    } catch {
      return err("Não foi possível iniciar o envio", 502);
    }
  }

  if (b.action === "confirm") {
    const path = String(b.path || "");
    if (!path.startsWith(folder) || path.includes("..")) return err("Caminho inválido");
    // O arquivo precisa existir de verdade, ser vídeo e respeitar o limite (não confia no que o navegador diz)
    const url = publicUrl(cfg, bucket, path);
    const head = await fetch(url, { method: "HEAD" }).catch(() => null);
    const type = head?.headers.get("content-type") || "";
    const real = Number(head?.headers.get("content-length") || 0);
    if (!head?.ok || !type.startsWith("video/") || real > MAX_BYTES) {
      await removePaths(cfg, bucket, [path]).catch(() => 0);
      return err("O arquivo enviado não é um vídeo válido (ou o bucket Users não está público)");
    }
    const id = crypto.randomUUID();
    const title = String(b.title || "").trim().slice(0, 80);
    const created_at = new Date().toISOString();
    await exec("INSERT INTO user_videos (id, session_id, path, url, title, size, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)", id, a.session_id, path, url, title, real, created_at);
    await backupUser(a.session_id, true);
    return NextResponse.json({ video: { id, url, title, size: real, created_at } });
  }
  return err("ação inválida");
}

export async function DELETE(req: Request) {
  const a = await findAccess(req);
  if (!a) return err("Sessão não encontrada", 401);
  const id = String((await req.json().catch(() => ({}))).id || "");
  const v = await queryFirst<{ path: string }>("SELECT path FROM user_videos WHERE id = ? AND session_id = ?", id, a.session_id);
  if (!v) return err("Vídeo não encontrado", 404);
  const bucket = await getAvatarBucket();
  const cfg = bucket ? await getSbConfig() : null;
  if (bucket && cfg) await removePaths(cfg, bucket, [v.path]).catch(() => 0);
  await exec("DELETE FROM user_videos WHERE id = ?", id);
  return NextResponse.json({ ok: true });
}
