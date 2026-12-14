import { exec, queryFirst } from "@/lib/db";
import { levelOf, xpOf } from "@/lib/roles";

export type AccountProgress = { likes: number; posts: number; comments: number; completed: number; engagement: number; xp: number; level: number };

/** Recalcula o progresso exclusivamente a partir de ações existentes no banco. */
export async function refreshAccountProgress(sessionId: string): Promise<AccountProgress> {
  const s = await queryFirst<{ likes: number; posts: number; comments: number; completed: number; engagement: number }>(
    `SELECT
      (SELECT COUNT(*) FROM profile_likes WHERE target_key = (SELECT name_key FROM user_profiles WHERE session_id = ?1)) +
      (SELECT COUNT(*) FROM social_likes l JOIN social_posts p ON p.id = l.post_id WHERE p.session_id = ?1 AND l.session_id <> p.session_id) AS likes,
      (SELECT COUNT(*) FROM social_posts WHERE session_id = ?1 AND is_hidden = 0) +
      (SELECT COUNT(*) FROM forum_posts WHERE session_id = ?1 AND is_hidden = 0 AND parent_id IS NULL) AS posts,
      (SELECT COUNT(*) FROM social_comments WHERE session_id = ?1 AND is_hidden = 0) +
      (SELECT COUNT(*) FROM media_comments WHERE session_id = ?1 AND is_hidden = 0) +
      (SELECT COUNT(*) FROM forum_posts WHERE session_id = ?1 AND is_hidden = 0 AND parent_id IS NOT NULL) AS comments,
      (SELECT COALESCE(SUM(completed), 0) FROM media_views WHERE session_id = ?1) AS completed,
      (SELECT COUNT(*) FROM media_likes WHERE session_id = ?1) +
      (SELECT COUNT(*) FROM media_saves WHERE session_id = ?1) +
      (SELECT COUNT(*) FROM social_likes l JOIN social_posts p ON p.id = l.post_id WHERE l.session_id = ?1 AND p.session_id <> l.session_id) +
      (SELECT COUNT(*) FROM profile_likes WHERE from_session = ?1) +
      (SELECT COALESCE(SUM(views), 0) FROM media_views WHERE session_id = ?1) AS engagement`,
    sessionId
  );
  const stats = {
    likes: Number(s?.likes || 0),
    posts: Number(s?.posts || 0),
    comments: Number(s?.comments || 0),
    completed: Number(s?.completed || 0),
    engagement: Number(s?.engagement || 0),
  };
  const xp = xpOf(stats);
  const { level } = levelOf(xp);
  await exec("UPDATE user_profiles SET xp = ?, level = ? WHERE session_id = ?", xp, level, sessionId);
  return { ...stats, xp, level };
}
