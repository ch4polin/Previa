import { NextResponse } from "next/server";
import { assertAdmin } from "@/lib/auth";
import { exec, queryFirst } from "@/lib/db";
import {
  GEMINI_MODELS,
  generateSupportReply,
  maskKey,
  parseKeys,
  validateGeminiKeys,
} from "@/lib/gemini";
import { slotId } from "@/lib/ai-health";
import { queryAll } from "@/lib/db";

export const dynamic = "force-dynamic";

const K_KEYS = "gemini_api_keys";
const K_ON = "gemini_support_enabled";
const K_MODEL = "gemini_model";

/** Modelo salvo que não está mais na lista (ex.: 2.0 desligado) volta para o padrão. */
async function currentModel(): Promise<string> {
  const m = await getKv(K_MODEL);
  return m && (GEMINI_MODELS as readonly string[]).includes(m) ? m : GEMINI_MODELS[0];
}

async function getKv(k: string): Promise<string | null> {
  const r = await queryFirst<{ v: string }>("SELECT v FROM app_kv WHERE k = ?", k);
  return r?.v ?? null;
}

async function setKv(k: string, v: string) {
  await exec("INSERT OR REPLACE INTO app_kv (k, v) VALUES (?, ?)", k, v);
}

async function loadKeys(): Promise<string[]> {
  const raw = await getKv(K_KEYS);
  if (!raw) return [];
  try {
    const j = JSON.parse(raw);
    return Array.isArray(j) ? j.map(String).filter(Boolean) : parseKeys(raw);
  } catch {
    return parseKeys(raw);
  }
}

export async function GET(req: Request) {
  if (!(await assertAdmin(req))) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  try {
    const keys = await loadKeys();
    const enabled = (await getKv(K_ON)) === "1";
    const model = await currentModel();
    return NextResponse.json({
      enabled,
      model,
      models: GEMINI_MODELS,
      count: keys.length,
      keys: keys.map(maskKey),
      key_ids: keys.map(slotId),
      owners: await Promise.all(keys.map(async (k) => (await queryAll<{ name: string }>("SELECT name FROM agents WHERE api_key_id = ?", slotId(k)))[0]?.name || null)),
    });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}

export async function POST(req: Request) {
  if (!(await assertAdmin(req))) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  try {
    const body = await req.json().catch(() => ({}));
    const action = String(body.action || "save");

    if (action === "test") {
      const keys = await loadKeys();
      const model = await currentModel();
      const out = await generateSupportReply(keys, [], String(body.prompt || "Olá, como funciona a prévia?"), model);
      return NextResponse.json(out);
    }

    if (action === "validate") {
      const incoming = parseKeys(body.keys || body.text || "");
      if (!incoming.length) return NextResponse.json({ error: "Nenhuma key" }, { status: 400 });
      const { valid, invalid } = await validateGeminiKeys(incoming, body.model);
      const replace = body.replace === true;
      let final = valid;
      if (!replace) {
        const existing = await loadKeys();
        final = [...new Set([...existing, ...valid])];
      }
      await setKv(K_KEYS, JSON.stringify(final));
      return NextResponse.json({
        ok: valid.length > 0,
        validCount: valid.length,
        totalKeys: final.length,
        keys: final.map(maskKey),
        invalid: invalid.map((i) => ({ key: maskKey(i.key), error: i.error })),
      });
    }

    if (action === "clear") {
      await setKv(K_KEYS, "[]");
      return NextResponse.json({ ok: true, count: 0 });
    }

    if (typeof body.enabled === "boolean") await setKv(K_ON, body.enabled ? "1" : "0");
    if (body.model && (GEMINI_MODELS as readonly string[]).includes(body.model)) await setKv(K_MODEL, body.model);
    if (body.keys != null) {
      const list = parseKeys(body.keys);
      await setKv(K_KEYS, JSON.stringify(list));
    }
    const keys = await loadKeys();
    return NextResponse.json({
      ok: true,
      enabled: (await getKv(K_ON)) === "1",
      model: await currentModel(),
      count: keys.length,
      keys: keys.map(maskKey),
    });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
