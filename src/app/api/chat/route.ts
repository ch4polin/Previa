import { NextResponse } from "next/server";
import { exec, queryAll, queryFirst } from "@/lib/db";
import { DEVICE_COOKIE, ensureAccess, findAccess, readCookie } from "@/lib/access";
import { generateAgentReply, GEMINI_MODELS } from "@/lib/gemini";
import { agentPrompt, getAgent } from "@/lib/agents";
import { parseAdvanced, PURE_ADVANCED } from "@/lib/default-training";
import { background } from "@/lib/agents/accounts";

export const dynamic = "force-dynamic";

async function kv(k: string): Promise<string | null> {
  const r = await queryFirst<{ v: string }>("SELECT v FROM app_kv WHERE k = ?", k);
  return r?.v ?? null;
}

// Só responde se esta ainda for a última mensagem da conversa (evita respostas duplicadas ou atropelando o ADM).
async function isLatest(sessionId: string, id: string) {
  const r = await queryFirst<{ id: string }>("SELECT id FROM chat_messages WHERE session_id = ? ORDER BY created_at DESC LIMIT 1", sessionId);
  return r?.id === id;
}

const PENDING = "chat_ai_pending:";

// Resposta da IA agendada: ainda esperando (sem digitar), digitando, ou pronta para enviar.
async function flushPending(sessionId: string): Promise<{ typing: boolean }> {
  const raw = await kv(PENDING + sessionId);
  if (!raw) return { typing: false };
  let p: { id: string; text: string; typeAt: number; sendAt: number };
  try {
    p = JSON.parse(raw);
  } catch {
    await exec("DELETE FROM app_kv WHERE k = ?", PENDING + sessionId);
    return { typing: false };
  }
  // Chegou outra mensagem (do usuário ou do ADM) depois: descarta a resposta agendada.
  if (!(await isLatest(sessionId, p.id))) {
    await exec("DELETE FROM app_kv WHERE k = ?", PENDING + sessionId);
    return { typing: false };
  }
  const now = Date.now();
  if (now >= p.sendAt) {
    await exec(
      "INSERT OR IGNORE INTO chat_messages (id, session_id, sender, text, created_at) VALUES (?, ?, 'admin', ?, ?)",
      "ai-" + p.id,
      sessionId,
      p.text,
      new Date().toISOString()
    );
    await exec("DELETE FROM app_kv WHERE k = ?", PENDING + sessionId);
    return { typing: false };
  }
  return { typing: now >= p.typeAt };
}

async function maybeAiReply(sessionId: string, messageId: string) {
  try {
    if ((await kv("gemini_support_enabled")) !== "1") return;
    const raw = await kv("gemini_api_keys");
    if (!raw) return;
    let keys: string[] = [];
    try {
      const j = JSON.parse(raw);
      if (Array.isArray(j)) {
        keys = j.map((x) => (typeof x === "string" ? x : (x && (x as { key?: string }).key) || "")).map(String).filter((k) => k.length >= 20);
      }
    } catch {
      keys = String(raw).split(/[\n,;]+/).map((x) => x.trim()).filter((k) => k.length >= 20);
    }
    if (!keys.length) return;
    if (!(await isLatest(sessionId, messageId))) return;
    const stored = await kv("gemini_model");
    const model = stored && (GEMINI_MODELS as readonly string[]).includes(stored) ? stored : GEMINI_MODELS[0];
    // Se o ADM escolheu um agente para o suporte, o chat usa o treino e a config avançada dele; senão, o assistente padrão.
    const agentId = await kv("support_agent_id");
    const agent = agentId ? await getAgent(agentId) : null;
    const useAgent = !!agent && agent.status === "active";
    const adv = useAgent ? parseAdvanced(agent!.behavior_config, PURE_ADVANCED) : parseAdvanced("{}");
    const hist = await queryAll<{ sender: string; text: string }>(
      "SELECT sender, text FROM chat_messages WHERE session_id = ? ORDER BY created_at DESC LIMIT ?",
      sessionId,
      adv.history_support
    );
    // Junta mensagens seguidas do mesmo lado; o que o usuário mandou por último vira a pergunta atual
    const turns: { role: "user" | "model"; text: string }[] = [];
    for (const m of hist.reverse()) {
      const role = m.sender === "user" ? "user" : "model";
      const t = m.text.startsWith("IMG::") ? "[imagem enviada]" : m.text.replace(/^\[Assistente IA\]\s*/, "");
      const prev = turns[turns.length - 1];
      if (prev?.role === role) prev.text += "\n" + t;
      else turns.push({ role, text: t });
    }
    if (turns[0]?.role === "model") turns.shift();
    const current = turns.pop();
    if (!current || current.role !== "user") return;
    const userText = current.text;
    const gen = { keyId: useAgent ? agent!.api_key_id : null, nativeDefaults: true, fallback: false, historyLimit: adv.history_support };
    const out =
      useAgent
        ? await generateAgentReply(keys, await agentPrompt(agent!), turns, userText, (GEMINI_MODELS as readonly string[]).includes(agent!.model) ? agent!.model : model, gen)
        : await generateAgentReply(keys, "", turns, userText, model, gen);
    if ("error" in out || !(await isLatest(sessionId, messageId))) return;
    // Espera de 60 a 180s, depois "digitando" por ~10s, depois a mensagem chega (entregue pelo GET abaixo).
    const typeAt = Date.now() + adv.support_delay_min * 1000 + Math.random() * (adv.support_delay_max - adv.support_delay_min) * 1000;
    const sendAt = typeAt + 8000 + Math.random() * 4000;
    await exec(
      "INSERT OR REPLACE INTO app_kv (k, v) VALUES (?, ?)",
      PENDING + sessionId,
      JSON.stringify({ id: messageId, text: out.text, typeAt, sendAt })
    );
  } catch {
    /* não bloqueia o chat do usuário */
  }
}

// Chat do visitante (identificado pelo token/sessão dele). Funciona também com o acesso expirado.
export async function GET(req: Request) {
  try {
    const a = await findAccess(req);
    if (!a) return NextResponse.json({ messages: [] });
    await exec("UPDATE user_profiles SET chat_at = ? WHERE session_id = ?", new Date().toISOString(), a.session_id);
    const after = new URL(req.url).searchParams.get("after") || "";
    const { typing } = await flushPending(a.session_id);
    const messages = await queryAll(
      "SELECT id, sender, text, created_at FROM chat_messages WHERE session_id = ? AND created_at > ? ORDER BY created_at ASC LIMIT 200",
      a.session_id,
      after
    );
    return NextResponse.json({ messages, typing });
  } catch {
    return NextResponse.json({ messages: [] });
  }
}

export async function POST(req: Request) {
  try {
    const b = await req.json().catch(() => ({}));
    const text = String(b.text || "").trim().slice(0, 1000);
    if (!text) return NextResponse.json({ error: "Mensagem vazia" }, { status: 400 });
    const dev = readCookie(req, DEVICE_COOKIE) || crypto.randomUUID();
    const a = (await findAccess(req)) || (await ensureAccess(req, dev));
    const id = crypto.randomUUID();
    const created_at = new Date().toISOString();
    await exec("INSERT INTO chat_messages (id, session_id, sender, text, created_at) VALUES (?, ?, 'user', ?, ?)", id, a.session_id, text, created_at);
    // IA de suporte (opcional) em segundo plano. No Cloudflare, trabalho solto é cancelado quando a resposta sai:
    // precisa rodar via waitUntil (background) para a resposta chegar a ser gravada.
    await background(maybeAiReply(a.session_id, id));
    const res = NextResponse.json({ message: { id, sender: "user", text, created_at } });
    if (!readCookie(req, DEVICE_COOKIE)) {
      res.cookies.set(DEVICE_COOKIE, a.device_id || dev, { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 31536000 });
    }
    return res;
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Falha ao enviar" }, { status: 500 });
  }
}
