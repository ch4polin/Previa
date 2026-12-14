/** Legenda fixa das mídias: usada quando o nome do arquivo não serve de título (vazio ou código gerado no envio). */
export const DEFAULT_CAPTION = "VipFlix – Conteúdo selecionado, experiências exclusivas e entretenimento em um só lugar.";

/** Nome sem significado (ex.: "d58e3c8a-1b2c-..." gerado no upload). */
export function isCodeName(title: string): boolean {
  const t = title.replace(/\.[^.]+$/, "").replace(/^\d{10,}[-_\s]*/, "").trim();
  if (!t) return true;
  return /^[0-9a-f][0-9a-f-]{7,}$/i.test(t) && !/[g-z]/i.test(t);
}
