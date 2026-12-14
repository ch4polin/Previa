export const MAX_TAGS = 8;

/** "#Novinha!" -> "novinha" (minúsculas, sem acento, só letras/números/_). */
export function normTag(raw: string): string {
  return raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/^#+/, "")
    .replace(/[^a-z0-9_]/g, "")
    .slice(0, 24);
}

/** Aceita "#a #b, c" ou lista; devolve tags únicas e normalizadas (máx. 8). */
export function parseTags(input: unknown): string[] {
  const list = Array.isArray(input) ? input : typeof input === "string" ? input.split(/[\s,;]+/) : [];
  const out: string[] = [];
  for (const t of list) {
    const n = normTag(String(t));
    if (n && !out.includes(n)) out.push(n);
    if (out.length >= MAX_TAGS) break;
  }
  return out;
}

export const tagsToString = (tags: string[]) => tags.join(" ");

/** Separa #hashtags do nome do arquivo: "cena boa #loira #ruiva" -> título + tags. */
export function extractHashtags(name: string): { title: string; tags: string[] } {
  const re = /#[A-Za-z0-9_\u00C0-\u024F]+/g;
  return { tags: parseTags(name.match(re) || []), title: name.replace(re, " ").replace(/\s+/g, " ").trim() };
}

const POST_TAG_RE = /#([\p{L}\p{N}_]{2,30})/gu;

/** Hashtags únicas do texto de um post (mesma normalização das tags das mídias). */
export function postTags(text: string): string[] {
  const out: string[] = [];
  for (const m of text.matchAll(POST_TAG_RE)) {
    const n = normTag(m[1]);
    if (n.length >= 2 && !out.includes(n)) out.push(n);
    if (out.length >= 12) break;
  }
  return out;
}

/** Texto do post sem as #hashtags (elas aparecem separadas, abaixo). */
export function stripHashtags(text: string): string {
  return text.replace(POST_TAG_RE, " ").replace(/[ \t]+/g, " ").replace(/ *\n */g, "\n").replace(/\n{3,}/g, "\n\n").trim();
}
