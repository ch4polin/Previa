import { getAvatarBucket } from "@/lib/avatar";
import { getSbConfig, publicUrl } from "@/lib/supabase";

/** Pasta de mídia social do usuário dentro do bucket Users. */
export const socialFolder = (sid: string) => `${sid}/social/`;

/** Só aceita mídia que o próprio usuário enviou pelo envio do feed (bucket Users do Supabase Storage). */
export async function ownsMediaUrl(sid: string, url: string): Promise<boolean> {
  if (url.startsWith("/api/files/social-")) return !url.includes("..") && url.includes(`-${sid.slice(0, 8)}-`);
  const bucket = await getAvatarBucket();
  const cfg = bucket ? await getSbConfig() : null;
  if (!bucket || !cfg) return false;
  return url.startsWith(publicUrl(cfg, bucket, socialFolder(sid))) && !url.includes("..");
}
