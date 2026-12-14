import { NATIVE_BUCKETS } from "@/lib/native-buckets";
import { getSbConfig, listBuckets, publicUrl, removePaths, uploadObject, type SbConfig } from "@/lib/supabase";

/**
 * Carimbo = bucket do Supabase que passa a ser o "banco de mídias" de um tipo de arquivo.
 * O D1 guarda dados e links; os arquivos vão para o bucket carimbado. Sem bucket configurado, o envio deve ser interrompido.
 */
export const STAMPS = [
  { id: "users", label: "Users", folder: "<sessão>/", what: "fotos de perfil, vídeos e progresso de cada usuário" },
  { id: "ads", label: "Ads", folder: "ads/", what: "anúncios do player" },
  { id: "landing", label: "Landing", folder: "landing/", what: "conteúdo da landing: foto de perfil e mídias da página inicial" },
  { id: "chat", label: "Chat", folder: "chat/<sessão>/", what: "prints enviados no chat" },
  { id: "checklist", label: "Checklist", folder: "checklist/", what: "imagens e vídeos dos cards de indicação (checklist)" },
] as const;
/** Descrição de cada papel de bucket (inclui o Dashboard, que não é carimbo e sim o bucket ativo). */
export const STAMP_INFO: { id: string; label: string; what: string }[] = [
  { id: "dashboard", label: "Sistema", what: "mídias do site: cada pasta do bucket vira uma categoria no dashboard; uploads de mídia do painel também vão para a raiz dele" },
  ...STAMPS.map((s) => ({ id: s.id as string, label: s.label, what: s.what as string })),
];
export type StampId = (typeof STAMPS)[number]["id"];

export const stampOf = (id: string) => STAMPS.find((s) => s.id === id);

export const getStampBucket = async (id: StampId): Promise<string> => NATIVE_BUCKETS[id];

export async function allStamps(): Promise<Record<StampId, string>> {
  const { users, ads, landing, chat, checklist } = NATIVE_BUCKETS;
  return { users, ads, landing, chat, checklist };
}

export type ProbeStep = { name: string; ok: boolean; note: string };

/** Teste real: bucket existe e é público → grava → lê pela URL pública → apaga. */
export async function probeStamp(cfg: SbConfig, id: StampId, bucket: string, known?: { name: string; public: boolean }[]): Promise<{ ok: boolean; steps: ProbeStep[] }> {
  const steps: ProbeStep[] = [];
  const add = (name: string, ok: boolean, note = "ok") => steps.push({ name, ok, note });
  if (!bucket) return { ok: false, steps: [{ name: "Carimbo", ok: false, note: "sem bucket carimbado no Supabase Storage" }] };
  try {
    const list = known || (await listBuckets(cfg));
    const b = list.find((x) => x.name === bucket);
    add("Bucket existe", !!b, b ? bucket : "não encontrado no Supabase");
    if (!b) return { ok: false, steps };
    add("Bucket público", b.public, b.public ? "ok" : "precisa ser público para exibir os arquivos");
    if (bucket === cfg.bucket) add("Separado do bucket de conteúdo", false, "é o mesmo do catálogo ativo");
    const path = `_carimbo-teste/${id}-${Date.now()}.txt`;
    let wrote = false;
    try {
      await uploadObject(cfg, bucket, path, "carimbo-ok", "text/plain", true);
      wrote = true;
      add("Gravar", true);
    } catch (e) {
      add("Gravar", false, (e as Error).message.slice(0, 140));
    }
    if (wrote) {
      try {
        const r = await fetch(publicUrl(cfg, bucket, path), { cache: "no-store" });
        const t = r.ok ? await r.text() : "";
        add("Ler pela URL pública", r.ok && t === "carimbo-ok", r.ok ? (t === "carimbo-ok" ? "ok" : "conteúdo diferente") : `HTTP ${r.status}`);
      } catch (e) {
        add("Ler pela URL pública", false, (e as Error).message.slice(0, 140));
      }
      try {
        await removePaths(cfg, bucket, [path]);
        add("Apagar", true);
      } catch (e) {
        add("Apagar", false, (e as Error).message.slice(0, 140));
      }
    }
  } catch (e) {
    add("Conexão Supabase", false, (e as Error).message.slice(0, 140));
  }
  return { ok: steps.every((s) => s.ok), steps };
}
