import { queryAll, slugify, withBools } from "@/lib/db";
import { getSbConfig, liveMedia, prettify, titleOf } from "@/lib/supabase";
import { extractHashtags, parseTags } from "@/lib/tags";
import { DEFAULT_CAPTION, isCodeName } from "@/lib/caption";

type Row = Record<string, unknown>;
const stripName = (name: string) => name.replace(/\.[^.]+$/, "").replace(/^\d{10,}-/, "");

// Mídias do bucket Supabase ativo: cada pasta vira uma categoria e tudo é lido ao vivo.
// O título vem do nome do arquivo e #hashtags no nome viram tags (ex.: "cena boa #loira #ruiva.mp4").
async function supabaseContent(categories: Row[], all: Row[]) {
  const cfg = await getSbConfig();
  if (!cfg?.bucket) return { cats: [] as Row[], media: [] as Row[] };
  const groups = await liveMedia(cfg);
  const cats: Row[] = [];
  const media: Row[] = [];
  let pos = 1000;
  for (const g of groups) {
    let categoryId: string | null = null;
    if (g.folder) {
      const slug = slugify(g.folder);
      const existing = all.find((c) => c.slug === slug);
      if (existing) {
        if (!categories.some((c) => c.id === existing.id)) continue; // categoria existente e desativada
        categoryId = existing.id as string;
      } else {
        categoryId = `sb:${g.folder}`;
        cats.push({ id: categoryId, name: prettify(g.folder), slug, description: null, cover_url: null, position: pos++, is_active: true });
      }
    }

    for (const it of g.items) {
      const { title, tags } = extractHashtags(stripName(it.name));
      media.push({
        id: `sb:${it.path}`,
        title: isCodeName(title) ? DEFAULT_CAPTION : prettify(title) || titleOf(it.name),
        description: null,
        type: it.type,
        file_url: it.url,
        cover_url: null,
        thumbnail_url: it.type === "photo" ? it.url : null,
        category_id: categoryId,
        position: 0,
        is_active: true,
        is_featured: false,
        published_at: it.created_at || "",
        tags,
      });
    }
  }
  return { cats, media };
}

export async function getCatalog(): Promise<{ categories: Row[]; media: Row[] }> {
  const [categories, media, allCategories] = await Promise.all([
    queryAll("SELECT * FROM content_categories WHERE is_active = 1 ORDER BY position ASC, created_at ASC"),
    queryAll("SELECT * FROM media_contents WHERE is_active = 1 ORDER BY position ASC, created_at DESC"),
    queryAll("SELECT id, slug FROM content_categories"),
  ]);
  let sb: { cats: Row[]; media: Row[] } = { cats: [], media: [] };
  try {
    sb = await supabaseContent(categories, allCategories);
  } catch {
    /* Supabase fora do ar não derruba o catálogo */
  }
  const hidden = new Set((await queryAll<{ media_id: string }>("SELECT media_id FROM hidden_media")).map((r) => r.media_id));
  return {
    categories: [...categories.map(withBools), ...sb.cats],
    media: [...media.map((m): Row => ({ ...withBools(m), tags: parseTags(m.tags) })), ...sb.media].filter((m) => !hidden.has(String(m.id))),
  };
}
