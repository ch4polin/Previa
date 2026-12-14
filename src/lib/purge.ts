import { exec, queryFirst } from "@/lib/db";
import { getAvatarBucket } from "@/lib/avatar";
import { getSbConfig, invalidateLiveCache, removePaths, sbPathOf } from "@/lib/supabase";

/** Apaga de vez os arquivos de mídia social (bucket Users do Supabase Storage). Arquivo órfão nunca impede a exclusão. */
async function purgeFiles(urls: (string | null | undefined)[]) {
  for (const u of urls) {
    if (!u) continue;
    try {
      const m = u.match(/^\/api\/files\/([^/?#]+)$/);
      if (m) continue; // arquivo local legado: não há armazenamento R2 ativo
      const bucket = await getAvatarBucket();
      const cfg = bucket ? await getSbConfig() : null;
      const path = cfg ? sbPathOf(cfg, bucket, u) : null;
      if (cfg && path && path.includes("/social/")) await removePaths(cfg, bucket, [path]);
    } catch {
      /* arquivo órfão não impede a exclusão */
    }
  }
}

/** Post do feed: apaga o registro, curtidas, comentários e o arquivo. */
export async function purgePost(id: string) {
  const row = await queryFirst<{ media_url: string | null }>("SELECT media_url FROM social_posts WHERE id = ?", id);
  await exec("DELETE FROM social_likes WHERE post_id = ?", id);
  await exec("DELETE FROM social_comments WHERE post_id = ?", id);
  await exec("DELETE FROM social_posts WHERE id = ?", id);
  await purgeFiles([row?.media_url]);
}

/** Story: apaga o registro e o arquivo. */
export async function purgeStory(id: string) {
  const row = await queryFirst<{ media_url: string | null }>("SELECT media_url FROM social_stories WHERE id = ?", id);
  await exec("DELETE FROM social_stories WHERE id = ?", id);
  await purgeFiles([row?.media_url]);
}

/** Comentário de post: apaga e desconta do contador do post. */
export async function purgeComment(id: string) {
  const row = await queryFirst<{ post_id: string }>("SELECT post_id FROM social_comments WHERE id = ?", id);
  await exec("DELETE FROM social_comments WHERE id = ?", id);
  if (row) await exec("UPDATE social_posts SET comments = CASE WHEN comments > 0 THEN comments - 1 ELSE 0 END WHERE id = ?", row.post_id);
}

/** Mensagem do ForumVF: apaga a mensagem e as respostas dela. */
export async function purgeForum(id: string) {
  await exec("DELETE FROM forum_posts WHERE id = ? OR parent_id = ?", id, id);
}

/** Mídia do catálogo (Mídias / Em alta): apaga o registro e os arquivos, igual ao painel. */
export async function purgeMedia(id: string) {
  const cfg = await getSbConfig();
  if (id.startsWith("sb:")) {
    // Arquivo vindo direto do bucket: some do catálogo ao apagar o arquivo.
    const path = id.slice(3);
    if (cfg?.bucket && path && !path.includes("..")) {
      await removePaths(cfg, cfg.bucket, [path]);
      invalidateLiveCache();
    }
    return;
  }
  const row = await queryFirst<{ file_url: string; cover_url: string | null }>("SELECT file_url, cover_url FROM media_contents WHERE id = ?", id);
  await exec("DELETE FROM media_contents WHERE id = ?", id);
  if (!row) return;
  for (const u of [row.file_url, row.cover_url]) {
    try {
      const m = typeof u === "string" ? u.match(/^\/api\/files\/([^/?#]+)$/) : null;
      if (m) continue; // arquivo local legado: não há armazenamento R2 ativo
      const name = cfg?.bucket || "";
      const path = cfg && name ? sbPathOf(cfg, name, u) : null;
      if (cfg && name && path && !path.includes("/")) await removePaths(cfg, name, [path]);
    } catch {
      /* arquivo órfão não impede a exclusão */
    }
  }
}
