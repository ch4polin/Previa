export type Category = { id: string; name: string; slug: string };

export type FeedItem = {
  id: string;
  title: string;
  description: string | null;
  type: "video" | "photo";
  file_url: string;
  cover_url: string | null;
  thumbnail_url: string | null;
  category_id: string | null;
  is_featured: boolean;
  published_at?: string;
  tags?: string[];
  likes: number;
  comments: number;
  views: number;
  liked: boolean;
  saved?: boolean;
  seen?: boolean;
  score: number;
};

export function timeAgo(iso?: string): string {
  const t = iso ? Date.parse(iso.includes("T") ? iso : iso.replace(" ", "T") + "Z") : NaN;
  if (!t) return "";
  const s = Math.max(0, (Date.now() - t) / 1000);
  if (s < 60) return "agora";
  if (s < 3600) return `${Math.floor(s / 60)} min`;
  if (s < 86400) return `${Math.floor(s / 3600)} h`;
  if (s < 86400 * 7) return `${Math.floor(s / 86400)} d`;
  if (s < 86400 * 30) return `${Math.floor(s / (86400 * 7))} sem`;
  return `${Math.floor(s / (86400 * 30))} m`;
}

export function publishedMs(item: FeedItem): number {
  const t = item.published_at ? Date.parse(item.published_at.includes("T") ? item.published_at : item.published_at.replace(" ", "T") + "Z") : 0;
  return t || 0;
}
