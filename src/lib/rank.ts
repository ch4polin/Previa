import type { FeedItem } from "@/components/social/types";
import { publishedMs } from "@/components/social/types";

/** PRNG determinístico (mulberry32). */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Intercala engajamento em blocos de 9:
 * alvo ≈ 3 vídeos + 6 fotos (padrão 1:2), sem estourar o que existir no pool.
 */
function interleaveMix(scored: FeedItem[]): FeedItem[] {
  const videos = scored.filter((m) => m.type === "video");
  const photos = scored.filter((m) => m.type !== "video");
  const out: FeedItem[] = [];
  let vi = 0;
  let pi = 0;

  while (vi < videos.length || pi < photos.length) {
    // padrão do bloco: V P P V P P V P P  (3V + 6P = 9)
    const pattern = ["v", "p", "p", "v", "p", "p", "v", "p", "p"] as const;
    for (const slot of pattern) {
      if (slot === "v") {
        if (vi < videos.length) out.push(videos[vi++]);
        else if (pi < photos.length) out.push(photos[pi++]);
      } else {
        if (pi < photos.length) out.push(photos[pi++]);
        else if (vi < videos.length) out.push(videos[vi++]);
      }
    }
  }
  return out;
}

/**
 * Algoritmo "Para você" + mix foto/vídeo otimizado.
 */
export function rankForYou(items: FeedItem[], seed: number): FeedItem[] {
  if (items.length < 2) return items;
  const rand = rng(seed);
  const now = Date.now();

  const catW = new Map<string, number>();
  const tagW = new Map<string, number>();
  for (const m of items) {
    const w = (m.liked ? 3 : 0) + (m.seen ? 1 : 0);
    if (!w) continue;
    if (m.category_id) catW.set(m.category_id, (catW.get(m.category_id) || 0) + w);
    for (const t of m.tags || []) tagW.set(t, (tagW.get(t) || 0) + w);
  }
  const maxCat = Math.max(1, ...catW.values());
  const maxTag = Math.max(1, ...tagW.values());
  const maxScore = Math.max(1, ...items.map((m) => m.score));

  const scored = items.map((m) => {
    const ageDays = Math.max(0, (now - (publishedMs(m) || now)) / 86400000);
    const fresh = Math.exp(-ageDays / 14);
    const pop = Math.log1p(m.score) / Math.log1p(maxScore);
    const cat = m.category_id ? (catW.get(m.category_id) || 0) / maxCat : 0;
    const tags = m.tags?.length ? m.tags.reduce((s, t) => s + (tagW.get(t) || 0) / maxTag, 0) / m.tags.length : 0;
    let s = 0.34 * pop + 0.26 * fresh + 0.22 * cat + 0.18 * tags + (m.is_featured ? 0.08 : 0);
    if (m.seen) s *= 0.4;
    if (m.liked) s *= 0.85;
    s *= 0.9 + rand() * 0.2;
    return { m, s };
  });
  scored.sort((a, b) => b.s - a.s);

  // diversidade de categoria nas 2 últimas, depois mix V/P em blocos de 9
  const pool = scored.map((x) => x.m);
  const diverse: FeedItem[] = [];
  while (pool.length) {
    const recent = diverse.slice(-2);
    let i = pool.findIndex((c) => !recent.length || !recent.every((r) => r.category_id && r.category_id === c.category_id));
    if (i < 0) i = 0;
    diverse.push(pool.splice(i, 1)[0]);
  }
  return interleaveMix(diverse);
}

/** Aplica o mesmo mix 3V+6P a uma lista já ordenada (Explorar). */
export function mixMediaPattern(items: FeedItem[]): FeedItem[] {
  if (items.length < 2) return items;
  return interleaveMix(items);
}
