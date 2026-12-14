/** Valores vazios do agente padrão: nenhuma instrução é enviada automaticamente ao Gemini. */
export const DEFAULT_AGENT = {
  id: "default-assistant",
  slug: "assistente-vipflix",
  name: "VIPFLIX",
  language: "",
  persona: "",
  rules: "",
  objective: "",
  personality: "",
  model: "gemini-3.5-flash-lite",
  system_instructions: "",
};

/** Apenas os seis campos editáveis entram no system prompt, na ordem exibida no painel. */
export function composePrompt(a: { language?: string | null; persona?: string | null; rules?: string | null; objective?: string | null; personality?: string | null; system_instructions?: string | null }): string {
  return [a.language, a.persona, a.rules, a.objective, a.personality, a.system_instructions]
    .map((x) => (x || "").trim())
    .filter(Boolean)
    .join("\n\n");
}

/** Configurações operacionais preservadas; não acrescentam instruções ao modelo. */
export type AdvancedConfig = {
  history_support: number;
  history_dm: number;
  support_delay_min: number;
  support_delay_max: number;
};

export const PURE_ADVANCED: AdvancedConfig = {
  history_support: 12,
  history_dm: 14,
  support_delay_min: 60,
  support_delay_max: 180,
};

const num = (v: unknown, d: number, min: number, max: number) => {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() !== "" ? Number(v) : NaN;
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : d;
};

/** Lê somente limites de histórico e temporização. Chaves antigas de prompt são ignoradas. */
export function parseAdvanced(raw: unknown, defaults: AdvancedConfig = PURE_ADVANCED): AdvancedConfig {
  let o: Record<string, unknown> = {};
  try {
    const j = typeof raw === "string" ? JSON.parse(raw || "{}") : raw;
    if (j && typeof j === "object") o = j as Record<string, unknown>;
  } catch {
    /* usa padrões */
  }
  const min = num(o.support_delay_min, defaults.support_delay_min, 0, 600);
  return {
    history_support: Math.round(num(o.history_support, defaults.history_support, 1, 50)),
    history_dm: Math.round(num(o.history_dm, defaults.history_dm, 1, 50)),
    support_delay_min: min,
    support_delay_max: Math.max(min, num(o.support_delay_max, defaults.support_delay_max, 0, 900)),
  };
}
