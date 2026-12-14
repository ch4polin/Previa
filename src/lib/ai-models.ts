/** Modelos Gemini autorizados. Ordem = fallback. 2.0 (desligado em 01/06/2026) e 1.5 foram removidos; 3.1-flash-lite sai em 07/05/2027 (usar 3.5-flash-lite). */
export const GEMINI_MODELS = [
  "gemini-3.5-flash-lite",
  "gemini-3.8-flash",
  "gemini-3.1-flash-lite",
] as const;

export type GeminiModel = (typeof GEMINI_MODELS)[number];

export const DEFAULT_MODEL: GeminiModel = GEMINI_MODELS[0];

export const GEMINI_MODEL_LABELS: Record<string, string> = {
  "gemini-3.5-flash-lite": "Gemini 3.5 Flash Lite",
  "gemini-3.1-flash-lite": "Gemini 3.1 Flash Lite",
  "gemini-3.8-flash": "Gemini 3.8",
};

export function isAuthorizedModel(model: string): model is GeminiModel {
  return (GEMINI_MODELS as readonly string[]).includes(model);
}
