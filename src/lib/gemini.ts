/**
 * Gemini — pool de keys + health/failover (uso legítimo).
 * Adaptado para D1; keys nunca expostas no frontend.
 */
import { GEMINI_MODELS, DEFAULT_MODEL, type GeminiModel } from "./ai-models";
import { slotId, markSuccess, markFailure, listReadySlots, loadSlot } from "./ai-health";
import { queryFirst, exec } from "./db";

export { GEMINI_MODELS, DEFAULT_MODEL };
export type { GeminiModel };

const SAFETY = [
  { category: "HARM_CATEGORY_HARASSMENT", threshold: "BLOCK_ONLY_HIGH" },
  { category: "HARM_CATEGORY_HATE_SPEECH", threshold: "BLOCK_ONLY_HIGH" },
  { category: "HARM_CATEGORY_SEXUALLY_EXPLICIT", threshold: "BLOCK_ONLY_HIGH" },
  { category: "HARM_CATEGORY_DANGEROUS_CONTENT", threshold: "BLOCK_ONLY_HIGH" },
];


export function maskKey(k: string): string {
  const s = String(k || "").trim();
  if (s.length < 12) return "••••";
  return s.slice(0, 8) + "…" + s.slice(-4);
}

export function parseKeys(raw: string | string[]): string[] {
  const list = Array.isArray(raw)
    ? raw
    : String(raw || "")
        .split(/[\n,;]+/)
        .map((x) => x.trim())
        .filter(Boolean);
  return [...new Set(list.filter((k) => k.length >= 20))];
}

const K_KEYS = "gemini_api_keys";

export async function getKv(k: string): Promise<string | null> {
  const r = await queryFirst<{ v: string }>("SELECT v FROM app_kv WHERE k = ?", k);
  return r?.v ?? null;
}

export async function setKv(k: string, v: string) {
  await exec("INSERT OR REPLACE INTO app_kv (k, v) VALUES (?, ?)", k, v);
}

export async function loadKeys(): Promise<string[]> {
  const raw = await getKv(K_KEYS);
  if (!raw) return [];
  try {
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr.filter((x) => typeof x === "string" && x.length >= 20) : [];
  } catch {
    return parseKeys(raw);
  }
}

type ValidateResult = { key: string; ok: boolean; error?: string; model?: string };

export async function validateGeminiKey(key: string, model: string = DEFAULT_MODEL): Promise<ValidateResult> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
  const t0 = Date.now();
  try {
    const r = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: "Responda só: ok" }] }],
        generationConfig: { maxOutputTokens: 8, temperature: 0 },
      }),
    });
    const j = (await r.json().catch(() => ({}))) as { error?: { message?: string }; candidates?: unknown[] };
    const ms = Date.now() - t0;
    const id = slotId(key);
    if (!r.ok) {
      await markFailure(id, id, j.error?.message || `HTTP ${r.status}`, 0);
      return { key, ok: false, error: j.error?.message || `HTTP ${r.status}` };
    }
    await markSuccess(id, id, ms, 0);
    return { key, ok: true, model };
  } catch (e) {
    const msg = e instanceof Error ? e.message : "rede";
    await markFailure(slotId(key), slotId(key), msg, 0);
    return { key, ok: false, error: msg };
  }
}

export async function validateGeminiKeys(keys: string[], model?: string): Promise<{ valid: string[]; invalid: ValidateResult[] }> {
  const valid: string[] = [];
  const invalid: ValidateResult[] = [];
  for (const k of keys) {
    const r = await validateGeminiKey(k, model);
    if (r.ok) valid.push(k);
    else invalid.push(r);
  }
  return { valid, invalid };
}

type ChatMsg = { role: "user" | "model"; text: string };

export async function generateSupportReply(
  keys: string[],
  history: ChatMsg[],
  userText: string,
  model: string = DEFAULT_MODEL
): Promise<{ text: string; model: string } | { error: string }> {
  if (!keys.length) return { error: "Nenhuma key Gemini configurada" };

  const contents = [
    ...history.slice(-12).map((m) => ({ role: m.role, parts: [{ text: m.text }] })),
    { role: "user" as const, parts: [{ text: userText }] },
  ];

  const ready = await listReadySlots();
  const readyHashes = new Set(ready.map((s) => s.id));
  const ordered = [
    ...keys.filter((k) => readyHashes.has(slotId(k))),
    ...keys.filter((k) => !readyHashes.has(slotId(k))),
  ];

  let lastErr = "falha";
  const startIdx = Math.max(0, GEMINI_MODELS.indexOf(model as GeminiModel));

  for (const key of ordered) {
    const sid = slotId(key);
    const slot = await loadSlot(sid);
    if (slot?.status === "invalid") continue;
    if (slot?.status === "waiting" && (slot.next_probe_at || 0) > Date.now()) continue;

    for (let step = 0; step < GEMINI_MODELS.length; step++) {
      const mi = (startIdx + step) % GEMINI_MODELS.length;
      const m = GEMINI_MODELS[mi];
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`;
      const t0 = Date.now();
      try {
        const r = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-goog-api-key": key },
          body: JSON.stringify({
            contents,
            // Teste de chave/modelo sem prompt, filtros ou parâmetros extras do VIPFLIX.
            // As políticas nativas do provedor continuam aplicáveis.
          }),
        });
        const j = (await r.json().catch(() => ({}))) as {
          error?: { message?: string };
          candidates?: { content?: { parts?: { text?: string }[] } }[];
        };
        const ms = Date.now() - t0;
        if (r.status === 429 || r.status === 503) {
          lastErr = j.error?.message || `HTTP ${r.status}`;
          await markFailure(sid, sid, lastErr, mi);
          continue;
        }
        if (!r.ok) {
          lastErr = j.error?.message || `HTTP ${r.status}`;
          await markFailure(sid, sid, lastErr, mi);
          if (/API key|invalid|permission|403|401/i.test(lastErr)) break;
          continue;
        }
        const text = j.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("")?.trim() || "";
        if (!text) {
          lastErr = "Resposta vazia";
          continue;
        }
        await markSuccess(sid, sid, ms, mi);
        return { text, model: m };
      } catch (e) {
        lastErr = e instanceof Error ? e.message : "rede";
        await markFailure(sid, sid, lastErr, mi);
      }
    }
  }
  return { error: lastErr.slice(0, 200) };
}

export async function generateAgentReply(
  keys: string[],
  systemPrompt: string,
  history: ChatMsg[],
  userText: string,
  model: string = DEFAULT_MODEL,
  opts: { keyId?: string | null; temperature?: number; maxTokens?: number; fallback?: boolean; historyLimit?: number; safetyDefault?: boolean; nativeDefaults?: boolean } = {}
): Promise<{ text: string; model: string } | { error: string }> {
  if (!keys.length) return { error: "Nenhuma key Gemini configurada" };
  const contents = [
    ...history.slice(-(opts.historyLimit ?? 16)).map((m) => ({ role: m.role, parts: [{ text: m.text }] })),
    { role: "user" as const, parts: [{ text: userText }] },
  ];
  let lastErr = "falha";
  const startIdx = Math.max(0, GEMINI_MODELS.indexOf(model as GeminiModel));
  // Key própria do agente primeiro; as demais ficam como fallback.
  const own = opts.keyId ? keys.filter((k) => slotId(k) === opts.keyId) : [];
  const ordered = [...own, ...keys.filter((k) => !own.includes(k))];

  for (const key of ordered) {
    const sid = slotId(key);
    for (let step = 0; step < (opts.fallback === false ? 1 : GEMINI_MODELS.length); step++) {
      const mi = (startIdx + step) % GEMINI_MODELS.length;
      const m = GEMINI_MODELS[mi];
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${m}:generateContent`;
      const t0 = Date.now();
      try {
        const r = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-goog-api-key": key },
          body: JSON.stringify({
            ...(systemPrompt.trim() ? { systemInstruction: { parts: [{ text: systemPrompt }] } } : {}),
            contents,
            // No modo nativo, não enviamos filtros próprios nem generationConfig:
            // o Gemini aplica seus próprios padrões. Não é um bypass das políticas do Google.
            ...(!opts.nativeDefaults && !opts.safetyDefault ? { safetySettings: SAFETY } : {}),
            ...(!opts.nativeDefaults ? { generationConfig: {
              maxOutputTokens: opts.maxTokens === 0 ? undefined : opts.maxTokens ?? 1024,
              temperature: opts.temperature ?? 0.75,
            } } : {}),
          }),
        });
        const j = (await r.json().catch(() => ({}))) as {
          error?: { message?: string };
          candidates?: { content?: { parts?: { text?: string }[] } }[];
        };
        const ms = Date.now() - t0;
        if (!r.ok) {
          lastErr = j.error?.message || `HTTP ${r.status}`;
          await markFailure(sid, sid, lastErr, mi);
          if (/API key|invalid|permission|403|401/i.test(lastErr)) break;
          continue;
        }
        const text = j.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("")?.trim() || "";
        if (!text) {
          lastErr = "Resposta vazia";
          continue;
        }
        await markSuccess(sid, sid, ms, mi);
        return { text, model: m };
      } catch (e) {
        lastErr = e instanceof Error ? e.message : "rede";
        await markFailure(sid, sid, lastErr, mi);
      }
    }
  }
  return { error: lastErr.slice(0, 200) };
}
