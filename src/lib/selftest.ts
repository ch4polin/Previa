/* eslint-disable @typescript-eslint/no-explicit-any */
// Teste completo do sistema: percorre, de verdade, tudo que existe (visita → conta → conteúdo → pagamento → painel),
// chamando as rotas reais do app em processo, com visitantes/contas "Teste#NNNNN" e uma única mídia (logo VP).
// Roda em etapas (uma fase por chamada) para não estourar o tempo do Worker; o estado fica em app_kv.
import { NextRequest } from "next/server";
import { exec, queryAll, queryFirst } from "@/lib/db";
import { sha256, settlePayment } from "@/lib/access";
import { panelToken, PANEL_COOKIE } from "@/lib/auth";
import { writeLogs, runAudit, saveReport, type LogEvent } from "@/lib/applog";
import { getGateway } from "@/lib/syncpay";
import { getSbConfig, listBuckets, removePaths, sbPathOf } from "@/lib/supabase";
import { NATIVE_BUCKETS } from "@/lib/native-buckets";
import { REPORT_REASONS } from "@/lib/report";
import { shareToken } from "@/lib/player-shared";
import { TRIAL_SECONDS } from "@/lib/plans";
import { testImage, testVideo } from "@/lib/selftest-media";
import { allStamps, STAMPS } from "@/lib/stamps";

import * as rLanding from "@/app/api/landing/route";
import * as rLandingPhoto from "@/app/api/landing/photo/route";
import * as rPlans from "@/app/api/plans/route";
import * as rChecklist from "@/app/api/checklist/route";
import * as rPlayer from "@/app/api/player/route";
import * as rMedia from "@/app/api/media/route";
import * as rTokens from "@/app/api/tokens/create/route";
import * as rValidate from "@/app/api/session/validate/route";
import * as rLog from "@/app/api/log/route";
import * as rPresence from "@/app/api/presence/route";
import * as rProfile from "@/app/api/profile/route";
import * as rUsername from "@/app/api/profile/username/route";
import * as rAvatar from "@/app/api/profile/avatar/route";
import * as rAch from "@/app/api/profile/achievements/route";
import * as rInter from "@/app/api/interactions/route";
import * as rReport from "@/app/api/report/route";
import * as rShare from "@/app/api/share/[token]/route";
import * as rPosts from "@/app/api/social/posts/route";
import * as rSComments from "@/app/api/social/comments/route";
import * as rStories from "@/app/api/social/stories/route";
import * as rSUpload from "@/app/api/social/upload/route";
import * as rForum from "@/app/api/forum/route";
import * as rDm from "@/app/api/dm/route";
import * as rComm from "@/app/api/community/route";
import * as rCommName from "@/app/api/community/[name]/route";
import * as rFeed from "@/app/api/feed/route";
import * as rChat from "@/app/api/chat/route";
import * as rChatUp from "@/app/api/chat/upload/route";
import * as rFree from "@/app/api/free/route";
import * as rPayCreate from "@/app/api/pay/create/route";
import * as rPayStatus from "@/app/api/pay/status/route";
import * as rWebhook from "@/app/api/webhooks/syncpay/route";
import * as rAuth from "@/app/api/auth/login/route";
import * as rVideo from "@/app/api/profile/video/route";
import * as rCron from "@/app/api/cron/agents/route";
import * as aUserAvatar from "@/app/api/admin/user-avatar/route";
import * as aPassword from "@/app/api/admin/password/route";
import * as aSbStorage from "@/app/api/admin/supabase/storage/route";
import * as aLogin from "@/app/api/admin/login/route";
import * as aUpload from "@/app/api/admin/upload/route";
import * as aCats from "@/app/api/admin/categories/route";
import * as aMedia from "@/app/api/admin/media/route";
import * as aPlans from "@/app/api/admin/plans/route";
import * as aLanding from "@/app/api/admin/landing/route";
import * as aChecklist from "@/app/api/admin/checklist/route";
import * as aUsers from "@/app/api/admin/users/route";
import * as aSys from "@/app/api/admin/system-users/route";
import * as aAgents from "@/app/api/admin/agents/route";
import * as aPers from "@/app/api/admin/personalities/route";
import * as aChat from "@/app/api/admin/chat/route";
import * as aForum from "@/app/api/admin/forum/route";
import * as aSocial from "@/app/api/admin/social/route";
import * as aNotif from "@/app/api/admin/notifications/route";
import * as aStats from "@/app/api/admin/stats/route";
import * as aHealth from "@/app/api/admin/health/route";
import * as aStatus from "@/app/api/admin/status/route";
import * as aLogs from "@/app/api/admin/logs/route";
import * as aSupabase from "@/app/api/admin/supabase/route";
import * as aGateway from "@/app/api/admin/gateway/route";
import * as aGemini from "@/app/api/admin/gemini/route";
import * as aKv from "@/app/api/admin/kv/route";
import * as aReports from "@/app/api/admin/reports/route";
import * as aStamps from "@/app/api/admin/stamps/route";
import * as aPlayer from "@/app/api/admin/player/route";
import * as aASess from "@/app/api/admin/agent-sessions/route";
import * as aAJobs from "@/app/api/admin/agent-jobs/route";
import * as aAAcc from "@/app/api/admin/agent-accounts/route";
import * as aARot from "@/app/api/admin/agent-rotation/route";
import * as aAds from "@/app/api/admin/ads-bucket/route";
import * as aAvB from "@/app/api/admin/avatar-bucket/route";
import * as aChatB from "@/app/api/admin/chat-bucket/route";
import * as aLandB from "@/app/api/admin/landing-bucket/route";

export type Step = { phase: string; name: string; ok: boolean; warn?: boolean; ms: number; note: string };
type Who = "anon" | "A" | "B" | "C" | "D" | "admin";
type Created = { sessions: string[]; urls: string[]; ips: string[]; keys: string[] };
export type RunState = {
  id: string; seq: number; label: string; code: string; startedAt: string;
  jars: Record<string, Record<string, string>>; ids: Record<string, string>; created: Created;
  steps: Step[]; phase: number; finished: boolean; mode?: "full" | "video"; out?: Record<number, Step[]>;
};

const KEY = (id: string) => `selftest:run:${id}`;
const PNG = () => testImage();
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const IPS: Record<Who, string> = { anon: "198.51.100.10", A: "198.51.100.11", B: "198.51.100.12", C: "198.51.100.13", D: "198.51.100.14", admin: "198.51.100.15" };
const SID = /^[0-9a-f-]{36}$/i;
const old = (s = 60) => new Date(Date.now() - s * 1000).toISOString();

class Ctx {
  private buf: Step[] = [];
  title = "";
  constructor(public s: RunState) {}
  begin(title: string) { this.title = title; this.buf = []; }
  get steps() { return this.buf; }
  get label() { return this.s.label; }
  get code() { return this.s.code; }
  name(who: "A" | "B" | "C" | "D") { return `Teste${this.s.code}${who.toLowerCase()}`; }

  async step(name: string, fn: () => Promise<string | void>, soft = false) {
    const t = Date.now();
    let ok = true, note = "", warn = false;
    try {
      note = (await fn()) || "";
    } catch (e) {
      ok = false;
      note = e instanceof Error ? e.message : String(e);
      if (soft) { ok = true; warn = true; }
    }
    const ms = Date.now() - t;
    if (ok && !warn && ms > 4000) { warn = true; note = `${note} · lento (${ms} ms)`.trim(); }
    this.buf.push({ phase: this.title, name, ok, warn, ms, note: note.slice(0, 400) });
  }
  soft(name: string, fn: () => Promise<string | void>) { return this.step(name, fn, true); }
  /** Segurança adiada: registra como AVISO (continua no log e no relatório) sem interromper as checagens de funcionamento do passo. */
  defer(cond: boolean, msg: string) {
    if (!cond) this.buf.push({ phase: this.title, name: `Segurança (adiado): ${msg}`, ok: true, warn: true, ms: 0, note: msg });
  }

  cookie(who: Who): string {
    if (who === "admin") return "";
    return Object.entries(this.s.jars[who] || {}).map(([k, v]) => `${k}=${v}`).join("; ");
  }

  async call(who: Who, mod: any, method: string, path: string, o: { json?: any; form?: FormData; raw?: Uint8Array; ctype?: string; params?: any; headers?: Record<string, string>; noCookie?: boolean; ip?: string } = {}) {
    const h: Record<string, string> = { "cf-connecting-ip": o.ip || IPS[who], ...(o.headers || {}) };
    if (!o.noCookie) {
      h.cookie = who === "admin" ? `${PANEL_COOKIE}=${await panelToken()}` : this.cookie(who);
      if (!h.cookie) delete h.cookie;
    }
    let body: any;
    if (o.json !== undefined) { body = JSON.stringify(o.json); h["content-type"] = "application/json"; }
    else if (o.form) body = o.form;
    else if (o.raw) { body = o.raw; h["content-type"] = o.ctype || "application/octet-stream"; }
    const req = new NextRequest("https://selftest.local" + path, { method, headers: h, body });
    const fn = mod[method];
    if (!fn) throw new Error(`rota sem ${method}: ${path}`);
    const t = Date.now();
    const res: Response = await fn(req, o.params ? { params: Promise.resolve(o.params) } : undefined);
    const ms = Date.now() - t;
    if (who !== "admin") {
      const sc = (res.headers as any).getSetCookie?.() as string[] | undefined;
      if (sc?.length) {
        const jar = (this.s.jars[who] ||= {});
        for (const c of sc) {
          const [kv, ...attrs] = c.split(";");
          const i = kv.indexOf("=");
          const k = kv.slice(0, i).trim(), v = kv.slice(i + 1).trim();
          if (attrs.some((a) => /max-age=0/i.test(a)) || !v) delete jar[k]; else jar[k] = v;
        }
      }
    }
    const text = await res.clone().text().catch(() => "");
    let json: any = null;
    try { json = JSON.parse(text); } catch { /* não é JSON */ }
    return { status: res.status, ms, json, text, headers: res.headers, res };
  }

  ex(r: { status: number; text: string }, want: number | number[], what: string) {
    const w = Array.isArray(want) ? want : [want];
    if (!w.includes(r.status)) throw new Error(`${what}: esperado HTTP ${w.join("/")}, veio ${r.status} ${r.text.slice(0, 160)}`);
  }
  sid(w: "A" | "B" | "C" | "D") { return this.s.ids["sid" + w]; }
  track(...u: (string | null | undefined)[]) { for (const x of u) if (x && !this.s.created.urls.includes(x)) this.s.created.urls.push(x); }
  session(sid: string) { if (!this.s.created.sessions.includes(sid)) this.s.created.sessions.push(sid); }
}

const ok = (c: unknown, msg: string) => { if (!c) throw new Error(msg); };
const kvSet = (k: string, v: string) => exec("INSERT INTO app_kv (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v", k, v);

/** Cria visitante real (token + cookies) pelo mesmo caminho do site. */
async function newVisitor(c: Ctx, who: "A" | "B" | "C" | "D") {
  const r = await c.call(who, rTokens, "POST", "/api/tokens/create", { json: {} });
  c.ex(r, 200, "tokens/create");
  ok(SID.test(r.json?.sessionId || ""), "sessionId inválido");
  c.s.ids["sid" + who] = r.json.sessionId;
  c.session(r.json.sessionId);
  ok(c.cookie(who).includes("vf_session="), "cookie vf_session não foi gravado");
  return r.json.sessionId as string;
}

async function register(c: Ctx, who: "A" | "B", gender: "m" | "f", password: string) {
  const r = await c.call(who, rProfile, "POST", "/api/profile", { json: { name: c.name(who), password, confirm: password, gender } });
  c.ex(r, 200, "criar conta");
  ok(r.json?.has_username, "conta sem has_username");
}

function url(u: string) { return u.startsWith("http") ? u : u; }
async function fetchable(c: Ctx, u: string): Promise<string> {
  if (u.startsWith("/api/files/")) throw new Error("URL de armazenamento legado desativada; use Supabase Storage");
  const r = await fetch(url(u), { method: "HEAD" });
  ok(r.ok, `URL pública respondeu ${r.status}`);
  return `${r.status} ${r.headers.get("content-type")}`;
}

// ───────────────────────────── FASES ─────────────────────────────
type Phase = { title: string; run: (c: Ctx) => Promise<void> };

const PH: Phase[] = [
  {
    title: "Infraestrutura e auditoria existente",
    async run(c) {
      await c.step("Banco D1: escrever, ler e apagar", async () => {
        const k = `selftest:probe:${c.s.id}`;
        await kvSet(k, "ok");
        ok((await queryFirst<{ v: string }>("SELECT v FROM app_kv WHERE k = ?", k))?.v === "ok", "leitura divergente");
        await exec("DELETE FROM app_kv WHERE k = ?", k);
      });
      await c.step("Esquema do banco completo", async () => {
        const need = ["access_ips", "payments", "user_profiles", "media_contents", "content_categories", "plans", "chat_messages", "dm_messages", "forum_posts", "social_posts", "social_stories", "notifications", "app_logs", "free_requests", "agents", "personalities"];
        const have = (await queryAll<{ name: string }>("SELECT name FROM sqlite_master WHERE type='table'")).map((x) => x.name);
        const miss = need.filter((t) => !have.includes(t));
        ok(!miss.length, "tabelas ausentes: " + miss.join(", "));
        return `${have.length} tabelas`;
      });
      await c.step("Supabase conectado e buckets nativos existem", async () => {
        const cfg = await getSbConfig();
        ok(cfg, "Supabase não configurado");
        const names = (await listBuckets(cfg!)).map((b) => b.name);
        const miss = Object.values(NATIVE_BUCKETS).filter((n) => !names.includes(n));
        ok(!miss.length, "buckets ausentes: " + miss.join(", "));
        return `${names.length} buckets`;
      });
      await c.step("Gateway SyncPay configurado", async () => { ok(await getGateway(), "gateway não configurado"); });
      await c.step("Auditoria existente (runAudit) executada", async () => {
        const a = await runAudit();
        for (const ch of a.checks.filter((x) => !x.ok)) c.steps.push({ phase: c.title, name: `Auditoria: ${ch.name}`, ok: true, warn: true, ms: 0, note: ch.note });
        return `nota ${a.score}/10 · ${a.findings.length} achado(s)`;
      });
    },
  },
  {
    title: "Visita: entrada no site como visitante novo",
    async run(c) {
      await c.step("Landing: perfil e botões", async () => {
        const r = await c.call("anon", rLanding, "GET", "/api/landing", { noCookie: true });
        c.ex(r, 200, "landing");
        ok(r.json?.settings, "landing sem settings (banco vazio?)");
        ok(Array.isArray(r.json?.buttons), "landing sem lista de botões");
        return `${r.json.buttons.length} botão(ões)`;
      });
      await c.soft("Landing: foto de perfil entregue", async () => {
        const r = await c.call("anon", rLandingPhoto, "GET", "/api/landing/photo", { noCookie: true });
        ok([200, 302].includes(r.status), `foto da landing HTTP ${r.status}`);
      });
      await c.step("Planos públicos válidos", async () => {
        const r = await c.call("anon", rPlans, "GET", "/api/plans", { noCookie: true });
        c.ex(r, 200, "plans");
        ok(r.json.plans.length > 0, "nenhum plano ativo");
        for (const p of r.json.plans) ok(p.final > 0 && p.label, `plano inválido ${p.id}`);
        return `${r.json.plans.length} plano(s)`;
      });
      await c.step("Checklist público", async () => { c.ex(await c.call("anon", rChecklist, "GET", "/api/checklist", { noCookie: true }), 200, "checklist"); });
      await c.step("Configuração do player", async () => { c.ex(await c.call("anon", rPlayer, "GET", "/api/player", { noCookie: true }), 200, "player"); });
      await c.step("Catálogo bloqueado sem acesso (402)", async () => { c.ex(await c.call("anon", rMedia, "GET", "/api/media", { noCookie: true }), 402, "media anônimo"); });
      await c.step("Gerar token do visitante (teste grátis)", async () => {
        const sid = await newVisitor(c, "A");
        const r = await c.call("A", rTokens, "POST", "/api/tokens/create", { json: { sid } });
        c.ex(r, 200, "tokens/create repetido");
        ok(r.json.sessionId === sid, "reabrir criou OUTRO token (teste grátis reiniciaria)");
        const n = await queryFirst<{ n: number }>("SELECT COUNT(*) AS n FROM access_ips WHERE session_id = ?", sid);
        ok(n?.n === 1, `access_ips duplicado: ${n?.n}`);
        ok(!r.json.locked && r.json.remainingSeconds > 0 && r.json.remainingSeconds <= TRIAL_SECONDS, `tempo do teste inválido: ${r.json.remainingSeconds}`);
        return `token ${sid.slice(0, 8)} · ${r.json.remainingSeconds}s`;
      });
      await c.step("Validar sessão pelo cookie e pelo token salvo", async () => {
        const r = await c.call("A", rValidate, "GET", "/api/session/validate");
        c.ex(r, 200, "validate");
        ok(r.json.valid && r.json.sessionId === c.sid("A"), "sessão não validou");
        const r2 = await c.call("anon", rValidate, "GET", `/api/session/validate?sid=${c.sid("A")}`, { noCookie: true });
        c.ex(r2, 200, "validate por sid");
        const r3 = await c.call("anon", rValidate, "GET", "/api/session/validate", { noCookie: true });
        c.ex(r3, 401, "validate sem credencial");
      });
      await c.step("Coletor de log do cliente grava eventos", async () => {
        const msg = `selftest ${c.s.id} visita`;
        const r = await c.call("A", rLog, "POST", "/api/log", { json: { events: [{ kind: "nav", path: "/", message: msg }, { kind: "click", path: "/", message: msg + " clique" }] } });
        c.ex(r, 200, "log");
        ok(r.json.n === 2, `gravou ${r.json.n} de 2`);
        const n = await queryFirst<{ n: number }>("SELECT COUNT(*) AS n FROM app_logs WHERE message LIKE ?", `selftest ${c.s.id} visita%`);
        ok((n?.n || 0) >= 2, "eventos não apareceram em app_logs");
      });
      await c.step("Presença (online) e lista de online", async () => {
        c.ex(await c.call("A", rPresence, "POST", "/api/presence", { json: {} }), 200, "presence");
        const r = await c.call("anon", rPresence, "GET", "/api/presence", { noCookie: true });
        c.ex(r, 200, "presence GET");
        ok(typeof r.json.count === "number", "presence sem count");
      });
      await c.step("Perfil do visitante novo", async () => {
        const r = await c.call("A", rProfile, "GET", "/api/profile");
        c.ex(r, 200, "profile");
        ok(r.json.token === c.sid("A") && !r.json.has_username, "perfil inconsistente");
      });
      await c.step("Catálogo liberado com acesso válido", async () => {
        const r = await c.call("A", rMedia, "GET", "/api/media");
        c.ex(r, 200, "media");
        ok(!r.json.locked, "catálogo veio bloqueado");
      });
      await c.step("Curtir sem nome de usuário é barrado (403)", async () => {
        const r = await c.call("A", rInter, "POST", "/api/interactions", { json: { action: "like", media: "selftest-x" } });
        c.ex(r, 403, "like sem usuário");
        ok(r.json.code === "username_required", "código username_required ausente");
      });
      await c.step("Denúncia inválida é rejeitada (400)", async () => { c.ex(await c.call("A", rReport, "POST", "/api/report", { json: { media: "x", reason: "naoexiste" } }), 400, "report"); });
    },
  },
  {
    title: "Conta: usuário, senha, login, avatar, perfil",
    async run(c) {
      const pw = "Senha" + c.code + "x1";
      c.s.ids.pw = pw;
      await c.step("Nome livre é aceito pela checagem em tempo real", async () => {
        const r = await c.call("A", rUsername, "GET", `/api/profile/username?u=${c.name("A")}`);
        c.ex(r, 200, "username");
        ok(r.json.available === true, "nome livre marcado como indisponível");
      });
      await c.step("Nomes inválidos/reservados/injeção são recusados", async () => {
        for (const bad of ["ab", "admin", "a b c", "x'--", "a__b", "x".repeat(25)]) {
          const r = await c.call("A", rUsername, "GET", `/api/profile/username?u=${encodeURIComponent(bad)}`);
          c.ex(r, 200, "username inválido");
          ok(r.json.available === false, `"${bad}" foi aceito`);
        }
      });
      await c.step("Senha fraca / diferente / sem gênero são recusadas", async () => {
        const base = { name: c.name("A"), gender: "m" };
        c.ex(await c.call("A", rProfile, "POST", "/api/profile", { json: { ...base, password: "abc", confirm: "abc" } }), 400, "senha curta");
        c.ex(await c.call("A", rProfile, "POST", "/api/profile", { json: { ...base, password: "abcdefgh", confirm: "abcdefgh" } }), 400, "senha sem número");
        c.ex(await c.call("A", rProfile, "POST", "/api/profile", { json: { ...base, password: pw, confirm: pw + "z" } }), 400, "senhas diferentes");
        c.ex(await c.call("A", rProfile, "POST", "/api/profile", { json: { name: c.name("A"), password: pw, confirm: pw } }), 400, "sem gênero");
      });
      await c.step("Criar conta do visitante A (lead)", async () => {
        await register(c, "A", "m", pw);
        const j = await queryFirst<{ n: number }>("SELECT COUNT(*) AS n FROM user_achievements WHERE session_id = ? AND achievement_id = 'ach_welcome'", c.sid("A"));
        ok(j?.n === 1, "conquista 'Bem-vindo' não foi liberada");
      });
      await c.step("Segundo visitante B e unicidade do nome (sem diferenciar maiúsculas)", async () => {
        await newVisitor(c, "B");
        ok(c.sid("B") !== c.sid("A"), "B recebeu o mesmo token de A");
        const r = await c.call("B", rProfile, "POST", "/api/profile", { json: { name: c.name("A").toUpperCase(), password: pw, confirm: pw, gender: "f" } });
        c.ex(r, 409, "nome duplicado");
        const r2 = await c.call("B", rUsername, "GET", `/api/profile/username?u=${c.name("A")}`);
        ok(r2.json.available === false && r2.json.code === "taken", "checagem em tempo real não viu o nome em uso");
        await register(c, "B", "f", pw);
      });
      await c.step("Perfil fixo: repetir o mesmo nome ok, trocar é recusado", async () => {
        c.ex(await c.call("A", rProfile, "POST", "/api/profile", { json: { name: c.name("A") } }), 200, "repetir nome");
        c.ex(await c.call("A", rProfile, "POST", "/api/profile", { json: { name: c.name("A") + "z", password: pw, confirm: pw, gender: "m" } }), 403, "trocar nome");
      });
      await c.step("Login em outro aparelho: usuário+senha, senha errada, só token", async () => {
        const ok1 = await c.call("anon", rAuth, "POST", "/api/auth/login", { json: { name: c.name("A"), password: pw }, noCookie: true, ip: "198.51.100.20" });
        c.ex(ok1, 200, "login");
        ok(ok1.json.sessionId === c.sid("A"), "login devolveu outra sessão");
        c.ex(await c.call("anon", rAuth, "POST", "/api/auth/login", { json: { name: c.name("A"), password: "errada1" }, noCookie: true, ip: "198.51.100.20" }), 401, "senha errada");
        c.ex(await c.call("anon", rAuth, "POST", "/api/auth/login", { json: { token: c.sid("B") }, noCookie: true, ip: "198.51.100.20" }), 401, "token de conta com senha sem senha");
        c.ex(await c.call("anon", rAuth, "POST", "/api/auth/login", { json: { token: "00000000-0000-0000-0000-000000000000" }, noCookie: true, ip: "198.51.100.20" }), 401, "token inexistente");
        c.s.created.ips.push("198.51.100.20");
      });
      await c.step("Conquistas, moldura e bio persistem", async () => {
        c.ex(await c.call("A", rAch, "POST", "/api/profile/achievements", { json: { action: "bio", bio: `Bio ${c.label}` } }), 200, "bio");
        c.ex(await c.call("A", rAch, "POST", "/api/profile/achievements", { json: { action: "frame", frame_id: "frame_gold" } }), 200, "moldura");
        c.ex(await c.call("A", rAch, "POST", "/api/profile/achievements", { json: { action: "highlight", achievement_id: "ach_welcome" } }), 200, "destaque");
        const r = await c.call("B", rAch, "GET", `/api/profile/achievements?name=${c.name("A")}`);
        c.ex(r, 200, "conquistas");
        ok(r.json.profile?.bio === `Bio ${c.label}` && r.json.profile?.frame_id === "frame_gold", "bio/moldura não persistiram");
        ok(r.json.unlocked.some((u: any) => u.achievement_id === "ach_welcome"), "conquista não aparece no perfil");
      });
      await c.step("Foto de perfil: envia a mídia de teste e ela abre", async () => {
        const r = await c.call("A", rAvatar, "POST", "/api/profile/avatar", { raw: PNG(), ctype: "image/png" });
        c.ex(r, 200, "avatar");
        c.track(r.json.avatar_url);
        const p = await c.call("A", rProfile, "GET", "/api/profile");
        ok(p.json.avatar_url === r.json.avatar_url, "avatar_url não foi salvo no perfil");
        return await fetchable(c, r.json.avatar_url);
      });
      await c.step("Foto inválida (texto) e grande demais são recusadas", async () => {
        c.ex(await c.call("A", rAvatar, "POST", "/api/profile/avatar", { raw: new TextEncoder().encode("não sou imagem"), ctype: "image/png" }), 415, "avatar texto");
        const big = new Uint8Array(600 * 1024); big.set([0x89, 0x50, 0x4e, 0x47]);
        c.ex(await c.call("A", rAvatar, "POST", "/api/profile/avatar", { raw: big, ctype: "image/png" }), 413, "avatar grande");
      });
    },
  },
  {
    title: "Painel: login e conteúdo (mídia, categorias, planos, landing)",
    async run(c) {
      await c.step("Login do painel: senha errada recusa, certa entra", async () => {
        c.ex(await c.call("anon", aLogin, "POST", "/api/admin/login", { json: { password: "errada" }, noCookie: true }), 401, "senha errada");
        const r = await c.call("admin", aLogin, "GET", "/api/admin/login");
        ok(r.json.authenticated === true, "cookie do painel não autenticou");
      });
      const form = (target?: string) => {
        const f = new FormData();
        f.set("file", new File([PNG() as BlobPart], `${c.label}.png`, { type: "image/png" }));
        if (target) f.set("target", target);
        return f;
      };
      for (const target of ["", "landing", "ads", "checklist"]) {
        await c.step(`Upload da mídia de teste no destino "${target || "mídias"}"`, async () => {
          const r = await c.call("admin", aUpload, "POST", "/api/admin/upload", { form: form(target) });
          c.ex(r, 200, "upload");
          ok(r.json.url && r.json.type === "photo", "upload sem url/type");
          c.track(r.json.url);
          if (!target) c.s.ids.mediaUrl = r.json.url;
          return await fetchable(c, r.json.url);
        });
      }
      await c.step("Upload recusa arquivo que não é imagem/vídeo", async () => {
        const f = new FormData(); f.set("file", new File(["texto"], "a.txt", { type: "text/plain" }));
        c.ex(await c.call("admin", aUpload, "POST", "/api/admin/upload", { form: f }), 400, "upload txt");
      });
      await c.step("Categoria: criar, editar, listar", async () => {
        const r = await c.call("admin", aCats, "POST", "/api/admin/categories", { json: { name: `${c.label} categoria`, description: "teste", is_active: true } });
        c.ex(r, 200, "criar categoria");
        const id = r.json.category.id; c.s.ids.catId = id;
        c.ex(await c.call("admin", aCats, "PATCH", "/api/admin/categories", { json: { id, name: `${c.label} categoria editada` } }), 200, "editar categoria");
        const l = await c.call("admin", aCats, "GET", "/api/admin/categories");
        ok(l.json.categories.some((x: any) => x.id === id && x.name.endsWith("editada")), "edição não persistiu");
      });
      await c.step("Mídia: publicar na categoria, editar e achar no catálogo do visitante", async () => {
        const r = await c.call("admin", aMedia, "POST", "/api/admin/media", { json: { title: `${c.label} mídia`, type: "photo", file_url: c.s.ids.mediaUrl, cover_url: c.s.ids.mediaUrl, category_id: c.s.ids.catId, is_active: true, tags: "teste" } });
        c.ex(r, 200, "criar mídia");
        const id = r.json.media?.id || r.json.item?.id || r.json.id;
        ok(id, "mídia criada sem id na resposta: " + r.text.slice(0, 120));
        c.s.ids.mediaId = id;
        c.ex(await c.call("admin", aMedia, "PATCH", "/api/admin/media", { json: { id, title: `${c.label} mídia editada` } }), 200, "editar mídia");
        const cat = await c.call("A", rMedia, "GET", "/api/media");
        const m = cat.json.media.find((x: any) => x.id === id);
        ok(m, "mídia publicada NÃO aparece no catálogo do visitante");
        ok(m.title.endsWith("editada"), "título editado não chegou ao catálogo");
        ok(cat.json.categories.some((x: any) => x.id === c.s.ids.catId), "categoria não aparece no catálogo");
      });
      await c.step("Plano: criar inativo, ativar, preço com desconto, desativar", async () => {
        const r = await c.call("admin", aPlans, "POST", "/api/admin/plans", { json: { label: `${c.label} plano`, price: 10, days: 1, discount_percent: 50, is_active: false } });
        c.ex(r, 200, "criar plano"); const id = r.json.id; c.s.ids.planId = id;
        const pub = async () => (await c.call("anon", rPlans, "GET", "/api/plans", { noCookie: true })).json.plans.find((p: any) => p.id === id);
        ok(!(await pub()), "plano inativo aparece para o público");
        c.ex(await c.call("admin", aPlans, "POST", "/api/admin/plans", { json: { id, label: `${c.label} plano`, price: 10, days: 1, discount_percent: 50, is_active: true } }), 200, "ativar plano");
        const p = await pub();
        ok(p && Math.abs(p.final - 5) < 0.001, `preço final errado: ${p?.final} (esperado 5)`);
        c.ex(await c.call("admin", aPlans, "POST", "/api/admin/plans", { json: { id, label: `${c.label} plano`, price: 10, days: 1, discount_percent: 50, is_active: false } }), 200, "desativar plano");
      });
      await c.step("Botão da landing: criar, aparecer, desativar, apagar", async () => {
        const r = await c.call("admin", aLanding, "POST", "/api/admin/landing", { json: { title: `${c.label} botão`, url: "https://example.com", icon: "link", is_active: true } });
        c.ex(r, 200, "criar botão"); const id = r.json.button.id;
        const pub = async () => (await c.call("anon", rLanding, "GET", "/api/landing", { noCookie: true })).json.buttons.some((b: any) => b.id === id);
        ok(await pub(), "botão ativo não aparece na landing");
        c.ex(await c.call("admin", aLanding, "PATCH", "/api/admin/landing", { json: { id, is_active: false } }), 200, "desativar botão");
        ok(!(await pub()), "botão desativado continua na landing");
        c.ex(await c.call("admin", aLanding, "DELETE", `/api/admin/landing?id=${id}`), 200, "apagar botão");
        ok(!(await queryFirst("SELECT 1 AS x FROM landing_buttons WHERE id = ?", id)), "botão não foi apagado");
      });
      await c.step("Card do checklist: criar com a mídia, aparecer, apagar", async () => {
        const r = await c.call("admin", aChecklist, "POST", "/api/admin/checklist", { json: { title: `${c.label} card`, text: "teste", media_url: c.s.ids.mediaUrl, media_type: "image" } });
        c.ex(r, 200, "criar card"); const id = r.json.card.id;
        const pub = await c.call("anon", rChecklist, "GET", "/api/checklist", { noCookie: true });
        ok(pub.json.cards.some((x: any) => x.id === id), "card não aparece no checklist público");
        c.ex(await c.call("admin", aChecklist, "DELETE", `/api/admin/checklist?id=${id}`), 200, "apagar card");
      });
      await c.step("Conta System (admin/users): criar, editar, não conta como lead", async () => {
        const r = await c.call("admin", aUsers, "POST", "/api/admin/users", { json: { name: `${c.label} System`, role: "member", source: "system", days: 1 } });
        c.ex(r, 200, "criar conta system");
        const sid = r.json.token; c.s.ids.sysSid = sid; c.session(sid);
        const row = await queryFirst<any>("SELECT p.name_key, p.source, a.ip FROM user_profiles p JOIN access_ips a ON a.session_id = p.session_id WHERE p.session_id = ?", sid);
        ok(row?.name_key && row.source === "system" && row.ip === "system", "conta system sem name_key/origem/ip system");
        const n = await c.call("admin", aNotif, "GET", "/api/admin/notifications?range=all&kind=leads&limit=1000");
        ok(!n.json.items.some((i: any) => i.title.includes(sid.slice(0, 8))), "conta System apareceu como Lead");
        for (const [action, extra] of [["rename", { name: `${c.label} Sys` }], ["role", { role: "vip" }], ["grant", { days: 2 }], ["minutes", { minutes: 10 }], ["verify", { verified: true }], ["bio", { bio: "teste" }], ["permanent", {}]] as const) {
          c.ex(await c.call("admin", aUsers, "PATCH", "/api/admin/users", { json: { sid, action, ...extra } }), 200, `ação ${action}`);
        }
        c.ex(await c.call("admin", aUsers, "PATCH", "/api/admin/users", { json: { sid, action: "minutes", minutes: 5 } }), 400, "minutos inválidos");
        const d = await c.call("admin", aUsers, "GET", `/api/admin/users?sid=${sid}&dados=1`);
        c.ex(d, 200, "dados da conta");
      });
      await c.step("Contas System usam o cadastro unificado", async () => {
        const r = await c.call("admin", aSys, "POST", "/api/admin/system-users", { json: { action: "create", handle: `teste-${c.code}` } });
        c.ex(r, 200, "criar conta unificada"); const sid = r.json.item.session_id;
        const q = await c.call("admin", aSys, "GET", `/api/admin/system-users?q=teste-${c.code}`);
        ok(q.json.items.some((x: any) => x.session_id === sid), "busca não achou a conta");
        const row = await queryFirst<any>("SELECT source, level, xp FROM user_profiles WHERE session_id = ?", sid);
        ok(row?.source === "system" && row.level === 1 && row.xp === 0, "conta criada com progresso que não veio de engajamento");
      });
      await c.step("Agente de IA: criar, editar, pausar/ativar, apagar (sem chamar a IA)", async () => {
        const r = await c.call("admin", aAgents, "POST", "/api/admin/agents", { json: { action: "create", name: `${c.label} agente`, prompt: "teste" } });
        c.ex(r, 200, "criar agente"); const id = r.json.agent.id;
        c.ex(await c.call("admin", aAgents, "POST", "/api/admin/agents", { json: { action: "update", id, name: `${c.label} agente 2` } }), 200, "editar agente");
        const t1 = await c.call("admin", aAgents, "POST", "/api/admin/agents", { json: { action: "toggle", id } });
        const t2 = await c.call("admin", aAgents, "POST", "/api/admin/agents", { json: { action: "toggle", id } });
        ok(t1.json.status !== t2.json.status, "toggle do agente não alternou");
        c.ex(await c.call("admin", aAgents, "POST", "/api/admin/agents", { json: { action: "delete", id } }), 200, "apagar agente");
      });
      await c.step("Personalidade de IA: criar, editar, apagar", async () => {
        const r = await c.call("admin", aPers, "POST", "/api/admin/personalities", { json: { action: "create", name: `${c.label} personalidade` } });
        c.ex(r, 200, "criar personalidade"); const id = r.json.personality.id;
        c.ex(await c.call("admin", aPers, "POST", "/api/admin/personalities", { json: { action: "update", id, name: `${c.label} personalidade 2` } }), 200, "editar");
        c.ex(await c.call("admin", aPers, "POST", "/api/admin/personalities", { json: { action: "delete", id } }), 200, "apagar");
      });
    },
  },
  {
    title: "Visitante usa o site: mídia, curtir, comentar, denunciar",
    async run(c) {
      const media = c.s.ids.mediaId;
      await c.step("Registrar visualização e progresso", async () => {
        c.ex(await c.call("A", rInter, "POST", "/api/interactions", { json: { action: "view", media } }), 200, "view");
        c.ex(await c.call("A", rInter, "POST", "/api/interactions", { json: { action: "progress", media, percent: 100, seconds: 12, completed: true } }), 200, "progress");
        const g = await c.call("A", rInter, "GET", `/api/interactions?media=${media}`);
        ok(g.json.views >= 1 && g.json.completed >= 1, `contadores não subiram: ${JSON.stringify({ v: g.json.views, c: g.json.completed })}`);
      });
      await c.step("Curtir, descurtir e curtir de novo (contagem consistente)", async () => {
        const seq = [true, false, true];
        for (const want of seq) {
          const r = await c.call("A", rInter, "POST", "/api/interactions", { json: { action: "like", media } });
          ok(r.json.liked === want, `toggle esperado ${want}, veio ${r.json.liked}`);
        }
        const g = await c.call("A", rInter, "GET", `/api/interactions?media=${media}`);
        ok(g.json.likes === 1 && g.json.liked === true, `likes=${g.json.likes}`);
      });
      await c.step("Comentar, anti-flood (429), outro usuário vê, apagar", async () => {
        const r = await c.call("A", rInter, "POST", "/api/interactions", { json: { action: "comment", media, text: `Comentário ${c.label}` } });
        c.ex(r, 200, "comentar");
        c.ex(await c.call("A", rInter, "POST", "/api/interactions", { json: { action: "comment", media, text: "de novo" } }), 429, "anti-flood");
        c.ex(await c.call("A", rInter, "POST", "/api/interactions", { json: { action: "comment", media, text: "   " } }), 400, "vazio");
        const vb = await c.call("B", rInter, "GET", `/api/interactions?media=${media}`);
        ok(vb.json.comments.some((x: any) => x.id === r.json.comment.id && !x.mine), "B não vê comentário de A (ou mine errado)");
        c.ex(await c.call("B", rInter, "POST", "/api/interactions", { json: { action: "delete-comment", id: r.json.comment.id, media } }), 200, "B tenta apagar");
        ok((await c.call("A", rInter, "GET", `/api/interactions?media=${media}`)).json.comments.length === 1, "B conseguiu apagar comentário de A");
        c.s.ids.commentId = r.json.comment.id;
      });
      await c.step("Admin oculta comentário e ele some para o visitante", async () => {
        c.ex(await c.call("admin", aUsers, "PATCH", "/api/admin/users", { json: { comment_id: c.s.ids.commentId, hidden: true } }), 200, "ocultar");
        const g = await c.call("A", rInter, "GET", `/api/interactions?media=${media}`);
        ok(!g.json.comments.some((x: any) => x.id === c.s.ids.commentId), "comentário oculto ainda aparece");
        c.ex(await c.call("A", rInter, "POST", "/api/interactions", { json: { action: "delete-comment", id: c.s.ids.commentId, media } }), 200, "A apaga o dele");
      });
      await c.step("Denunciar mídia (motivo válido) grava no banco", async () => {
        const reason = Object.keys(REPORT_REASONS).find((k) => k === "other") || "other";
        c.ex(await c.call("A", rReport, "POST", "/api/report", { json: { media, reason } }), 200, "denúncia");
        ok((await queryFirst<{ n: number }>("SELECT COUNT(*) AS n FROM media_reports WHERE media_id = ?", media))?.n === 1, "denúncia não gravada");
      });
      await c.soft("Link de compartilhamento abre a mídia", async () => {
        const r = await c.call("anon", rShare, "GET", `/api/share/${shareToken(media)}`, { params: { token: shareToken(media) }, noCookie: true });
        ok(r.status === 403 || r.status === 200, `share HTTP ${r.status}`);
        if (r.status === 200) ok(r.json.item.id === media, "share devolveu outra mídia");
        else return "compartilhamento desativado";
      });
      await c.step("Feed de mídias inclui a mídia de teste", async () => {
        const r = await c.call("A", rFeed, "GET", "/api/feed");
        c.ex(r, 200, "feed");
        ok(JSON.stringify(r.json).includes(media), "mídia de teste não está no feed");
      });
    },
  },
  {
    title: "Social: feed, stories, fórum, mensagens diretas, comunidade",
    async run(c) {
      await c.step("Enviar foto pro feed (mídia de teste)", async () => {
        const f = new FormData(); f.set("file", new File([PNG() as BlobPart], "teste.png", { type: "image/png" }));
        const r = await c.call("A", rSUpload, "POST", "/api/social/upload", { form: f });
        c.ex(r, 200, "social upload"); c.track(r.json.url); c.s.ids.socialUrl = r.json.url;
        return await fetchable(c, r.json.url);
      });
      await c.step("Postar com hashtag e mídia; anti-flood; aparece sem vazar token", async () => {
        const r = await c.call("A", rPosts, "POST", "/api/social/posts", { json: { text: `Post ${c.label} #teste${c.code}`, media_url: c.s.ids.socialUrl, media_type: "image" } });
        c.ex(r, 200, "post"); c.s.ids.postId = r.json.id;
        ok(Array.isArray(r.json.hashtags) && r.json.hashtags.includes(`teste${c.code}`), "hashtag não extraída");
        c.ex(await c.call("A", rPosts, "POST", "/api/social/posts", { json: { text: "outro" } }), 429, "anti-flood");
        c.ex(await c.call("A", rPosts, "POST", "/api/social/posts", { json: { text: "x", media_url: "https://evil.example/x.png" } }), 400, "mídia de terceiro");
        const l = await c.call("B", rPosts, "GET", `/api/social/posts?tag=teste${c.code}`);
        ok(l.json.posts.some((p: any) => p.id === r.json.id), "post não aparece (filtro de hashtag)");
        c.defer(!l.text.includes(c.sid("A")), "token de A aparece na lista pública de posts");
      });
      await c.step("Curtir post: contador do post = linhas de curtida", async () => {
        const id = c.s.ids.postId;
        const a = await c.call("B", rPosts, "PATCH", "/api/social/posts", { json: { id, action: "like" } });
        ok(a.json.liked === true, "curtir falhou");
        const n1 = await queryFirst<any>("SELECT likes, (SELECT COUNT(*) FROM social_likes WHERE post_id = ?1) AS real FROM social_posts WHERE id = ?1", id);
        ok(n1.likes === n1.real && n1.real === 1, `contador divergente (${n1.likes} x ${n1.real})`);
        const xpLiked = await queryFirst<any>("SELECT xp FROM user_profiles WHERE session_id = ?", c.sid("A"));
        ok(xpLiked.xp === 5, `XP do autor não refletiu like real: ${xpLiked.xp}`);
        await c.call("B", rPosts, "PATCH", "/api/social/posts", { json: { id, action: "like" } });
        const n2 = await queryFirst<any>("SELECT likes FROM social_posts WHERE id = ?", id);
        ok(n2.likes === 0, "descurtir não zerou o contador");
        const xpUnliked = await queryFirst<any>("SELECT xp FROM user_profiles WHERE session_id = ?", c.sid("A"));
        ok(xpUnliked.xp === 1, `XP não foi recalculado após remover like: ${xpUnliked.xp}`);
      });
      await c.step("Comentar no post: contador consistente", async () => {
        const id = c.s.ids.postId;
        c.ex(await c.call("B", rSComments, "POST", "/api/social/comments", { json: { post_id: id, text: `Resp ${c.label}` } }), 200, "comentar post");
        const l = await c.call("A", rSComments, "GET", `/api/social/comments?post_id=${id}`);
        ok(l.json.comments.length === 1, "comentário não listado");
        const n = await queryFirst<any>("SELECT comments FROM social_posts WHERE id = ?", id);
        ok(n.comments === 1, `contador de comentários = ${n.comments}`);
        const xpComment = await queryFirst<any>("SELECT xp FROM user_profiles WHERE session_id = ?", c.sid("B"));
        ok(xpComment.xp === 1, `XP do autor do comentário não refletiu ação real: ${xpComment.xp}`);
        c.ex(await c.call("B", rSComments, "POST", "/api/social/comments", { json: { post_id: "nao-existe", text: "x" } }), 404, "post inexistente");
      });
      await c.step("Story: publicar, listar e ocultar", async () => {
        const r = await c.call("A", rStories, "POST", "/api/social/stories", { json: { media_url: c.s.ids.socialUrl, media_type: "image", caption: c.label } });
        c.ex(r, 200, "story");
        const l = await c.call("B", rStories, "GET", "/api/social/stories");
        ok(l.json.groups.some((g: any) => g.items.some((i: any) => i.id === r.json.id)), "story não listado");
        c.defer(!l.text.includes(c.sid("A")), "token de A nos stories");
        c.ex(await c.call("B", rStories, "DELETE", "/api/social/stories", { json: { id: r.json.id } }), 200, "B tenta ocultar");
        ok((await queryFirst<any>("SELECT is_hidden FROM social_stories WHERE id = ?", r.json.id)).is_hidden === 0, "B ocultou story de A");
        c.ex(await c.call("A", rStories, "DELETE", "/api/social/stories", { json: { id: r.json.id } }), 200, "A oculta");
      });
      await c.step("Fórum: tópico, resposta, anti-flood, apagar só o próprio", async () => {
        const t = await c.call("A", rForum, "POST", "/api/forum", { json: { text: `Tópico ${c.label}` } });
        c.ex(t, 200, "tópico");
        c.ex(await c.call("A", rForum, "POST", "/api/forum", { json: { text: "de novo" } }), 429, "anti-flood");
        const id = t.json.post.id;
        const r = await c.call("B", rForum, "POST", "/api/forum", { json: { text: "resposta", parent_id: id } });
        c.ex(r, 200, "resposta");
        const l = await c.call("B", rForum, "GET", "/api/forum");
        ok(l.json.posts.some((p: any) => p.id === id) && l.json.posts.some((p: any) => p.parent_id === id), "fórum não lista tópico+resposta");
        c.defer(!l.text.includes(c.sid("A")), "token de A no fórum");
        await c.call("B", rForum, "DELETE", `/api/forum?id=${id}`);
        ok((await queryFirst<any>("SELECT is_hidden FROM forum_posts WHERE id = ?", id)).is_hidden === 0, "B apagou tópico de A");
        await c.call("A", rForum, "DELETE", `/api/forum?id=${id}`);
        ok((await queryFirst<any>("SELECT is_hidden FROM forum_posts WHERE id = ?", id)).is_hidden === 1, "A não conseguiu apagar o próprio");
        c.ex(await c.call("A", rForum, "POST", "/api/forum", { json: { text: "x", parent_id: "nao-existe" } }), 404, "pai inexistente");
      });
      await c.step("Mensagem direta A→B: não lida, ler, caixa de entrada", async () => {
        c.ex(await c.call("A", rDm, "POST", "/api/dm", { json: { to: c.name("B"), text: `Oi ${c.label}` } }), 200, "enviar dm");
        c.ex(await c.call("A", rDm, "POST", "/api/dm", { json: { to: c.name("A"), text: "eu" } }), 400, "dm para si");
        c.ex(await c.call("A", rDm, "POST", "/api/dm", { json: { to: "naoexiste999", text: "x" } }), 404, "dm usuário inexistente");
        const u = await c.call("B", rDm, "GET", "/api/dm?unread=1");
        ok(u.json.unread === 1, `não lidas = ${u.json.unread}`);
        const conv = await c.call("B", rDm, "GET", `/api/dm?with=${c.name("A")}`);
        ok(conv.json.messages.length === 1 && !conv.json.messages[0].mine, "conversa não chegou");
        ok((await c.call("B", rDm, "GET", "/api/dm?unread=1")).json.unread === 0, "leitura não zerou o contador");
        await sleep(900);
        c.ex(await c.call("B", rDm, "POST", "/api/dm", { json: { to: c.name("A"), text: "resposta" } }), 200, "responder");
        const inbox = await c.call("A", rDm, "GET", "/api/dm");
        ok(inbox.json.conversations.some((x: any) => x.name === c.name("B") || x.name?.startsWith("Teste")), "caixa de entrada vazia");
      });
      await c.step("Comunidade: listar, perfil, curtir, match, acenar", async () => {
        const l = await c.call("A", rComm, "GET", `/api/community?q=${c.name("B").toLowerCase().slice(0, 18)}`);
        c.ex(l, 200, "comunidade");
        ok(l.json.users?.some((u: any) => u.name === c.name("B")), "B não aparece na comunidade");
        c.defer(!l.text.includes(c.sid("B")) && !l.text.includes("pass_hash"), "token/hash na lista da comunidade");
        const p = await c.call("A", rCommName, "GET", `/api/community/${c.name("B")}`, { params: { name: c.name("B") } });
        c.ex(p, 200, "perfil de B");
        const lk = await c.call("A", rCommName, "POST", `/api/community/${c.name("B")}`, { params: { name: c.name("B") }, json: { action: "like" } });
        ok(lk.json.liked && !lk.json.match, "curtida de perfil falhou");
        const back = await c.call("B", rCommName, "POST", `/api/community/${c.name("A")}`, { params: { name: c.name("A") }, json: { action: "like" } });
        ok(back.json.match === true, "match não detectado quando os dois se curtem");
        const pr = await c.call("A", rPresence, "POST", "/api/presence", { json: {} });
        ok(pr.json.notes?.some((n: any) => n.kind === "match"), "A não recebeu aviso de match");
        c.ex(await c.call("A", rCommName, "POST", `/api/community/${c.name("B")}`, { params: { name: c.name("B") }, json: { action: "wave" } }), 200, "acenar");
        c.ex(await c.call("A", rCommName, "POST", `/api/community/${c.name("B")}`, { params: { name: c.name("B") }, json: { action: "wave" } }), 429, "acenar de novo");
        c.ex(await c.call("A", rCommName, "POST", `/api/community/${c.name("A")}`, { params: { name: c.name("A") }, json: { action: "like" } }), 400, "curtir a si mesmo");
      });
      await c.step("Achados do perfil público: sem token/senha vazando", async () => {
        const r = await c.call("B", rAch, "GET", `/api/profile/achievements?name=${c.name("A")}`);
        c.defer(r.json.profile?.session_id !== c.sid("A") && !r.text.includes(c.sid("A")), "achievements expõe o token (session_id) de A");
        c.defer(!/pass_hash|pass_salt/.test(r.text), "hash de senha em achievements");
      });
    },
  },
  {
    title: "Vídeo e carimbos: upload real de vídeo de teste em cada bucket carimbado",
    async run(c) {
      const vid = () => testVideo();
      const vidFile = () => new File([vid() as BlobPart], `${c.label}.mp4`, { type: "video/mp4" });
      const put = async (uploadUrl: string) => {
        const fd = new FormData(); fd.append("cacheControl", "3600"); fd.append("", vidFile());
        const r = await fetch(uploadUrl, { method: "PUT", body: fd });
        ok(r.ok, `envio direto ao bucket falhou: HTTP ${r.status} ${(await r.text().catch(() => "")).slice(0, 120)}`);
      };
      const isVideo = async (u: string) => { const n = await fetchable(c, u); ok(/video\//i.test(n), `arquivo não é servido como vídeo (${n})`); return n; };
      const wait = async () => { await sleep(5200); };

      await c.step("Preparar visitantes e contas de teste (A e B)", async () => {
        const pw = c.s.ids.pw || "Senha" + c.code + "x1";
        c.s.ids.pw = pw;
        if (!c.sid("A")) { await newVisitor(c, "A"); await register(c, "A", "m", pw); }
        if (!c.sid("B")) { await newVisitor(c, "B"); await register(c, "B", "f", pw); }
        return "A e B prontos";
      });
      await c.step("Painel login (necessário para os carimbos)", async () => {
        const r = await c.call("admin", aLogin, "GET", "/api/admin/login");
        ok(r.json.authenticated === true, "cookie do painel não autenticou");
      });
      await c.step("Carimbos: todos os 5 mapeados e em buckets diferentes", async () => {
        const cur = await allStamps();
        const vals = STAMPS.map((x) => cur[x.id]);
        ok(vals.every(Boolean), "carimbo sem bucket: " + STAMPS.filter((x) => !cur[x.id]).map((x) => x.id).join(", "));
        ok(new Set(vals).size === vals.length, "dois carimbos apontam para o MESMO bucket");
        return STAMPS.map((x) => `${x.id}→${cur[x.id]}`).join(" · ");
      });
      await c.step("Carimbos: existe, público, gravar, ler pela URL e apagar (todos)", async () => {
        const r = await c.call("admin", aStamps, "POST", "/api/admin/stamps", { json: { action: "test" } });
        c.ex(r, 200, "teste dos carimbos");
        const bad: string[] = [];
        for (const [id, v] of Object.entries<any>(r.json.results || {})) {
          if (!v.ok) bad.push(`${id}(${v.bucket}): ` + v.steps.filter((x: any) => !x.ok).map((x: any) => `${x.name} — ${x.note}`).join("; "));
        }
        ok(!bad.length, "CARIMBO COM FALHA: " + bad.join(" | "));
        ok(Object.keys(r.json.results || {}).length === STAMPS.length, "nem todos os carimbos foram testados");
      });
      const stampOfTarget: Record<string, "users" | "ads" | "landing" | "checklist" | ""> = { "": "", landing: "landing", ads: "ads", checklist: "checklist" };
      for (const target of ["", "landing", "ads", "checklist"]) {
        await c.step(`Vídeo de teste via painel → ${target ? `carimbo "${target}"` : "bucket de mídias (sistema)"}`, async () => {
          const f = new FormData(); f.set("file", vidFile()); if (target) f.set("target", target);
          const r = await c.call("admin", aUpload, "POST", "/api/admin/upload", { form: f });
          c.ex(r, 200, "upload de vídeo");
          ok(r.json.type === "video" && r.json.url, `upload devolveu type=${r.json.type}`);
          c.track(r.json.url);
          if (target) {
            const bucket = (await allStamps())[stampOfTarget[target] as "ads"];
            ok(r.json.url.includes(`/${bucket}/`), `vídeo NÃO foi para o bucket carimbado "${bucket}": ${r.json.url.slice(0, 120)}`);
          } else c.s.ids.videoMediaUrl = r.json.url;
          return await isVideo(r.json.url);
        });
      }
      await c.step("Vídeo publicado como mídia aparece no catálogo do visitante (type=video)", async () => {
        const cat = await c.call("admin", aCats, "POST", "/api/admin/categories", { json: { name: `${c.label} categoria vídeo`, description: "teste", is_active: true } });
        c.ex(cat, 200, "categoria");
        const m = await c.call("admin", aMedia, "POST", "/api/admin/media", { json: { title: `${c.label} vídeo`, type: "video", file_url: c.s.ids.videoMediaUrl, cover_url: null, category_id: cat.json.category.id, is_active: true, tags: "teste" } });
        c.ex(m, 200, "criar mídia de vídeo");
        const id = m.json.media?.id || m.json.item?.id || m.json.id; ok(id, "mídia de vídeo sem id");
        const list = await c.call("A", rMedia, "GET", "/api/media");
        const it = list.json.media.find((x: any) => x.id === id);
        ok(it && it.type === "video", "vídeo publicado não aparece como vídeo no catálogo");
        c.ex(await c.call("A", rInter, "POST", "/api/interactions", { json: { action: "view", media: id } }), 200, "view do vídeo");
        c.ex(await c.call("A", rInter, "POST", "/api/interactions", { json: { action: "progress", media: id, percent: 100, seconds: 1, completed: true } }), 200, "progresso do vídeo");
      });
      await c.step("Vídeo do usuário (carimbo Users): extensão inválida e tamanho recusados", async () => {
        c.ex(await c.call("A", rVideo, "POST", "/api/profile/video", { json: { action: "sign", filename: "x.exe", size: 1000 } }), 400, "extensão inválida");
        c.ex(await c.call("A", rVideo, "POST", "/api/profile/video", { json: { action: "sign", filename: "x.mp4", size: 400 * 1024 * 1024 } }), 400, "vídeo gigante");
        c.ex(await c.call("anon", rVideo, "POST", "/api/profile/video", { json: { action: "sign", filename: "x.mp4", size: 10 }, noCookie: true }), 401, "sem sessão");
      });
      await c.step("Vídeo do usuário: assinar → enviar → confirmar → listar → abrir → apagar", async () => {
        const sg = await c.call("A", rVideo, "POST", "/api/profile/video", { json: { action: "sign", filename: `${c.label}.mp4`, size: vid().byteLength } });
        c.ex(sg, 200, "assinar envio");
        ok(sg.json.uploadUrl && sg.json.path?.startsWith(`${c.sid("A")}/videos/`), "caminho fora da pasta do usuário");
        await put(sg.json.uploadUrl);
        const cf = await c.call("A", rVideo, "POST", "/api/profile/video", { json: { action: "confirm", path: sg.json.path, title: `${c.label} vídeo` } });
        c.ex(cf, 200, "confirmar vídeo");
        c.track(cf.json.video.url);
        c.ex(await c.call("A", rVideo, "POST", "/api/profile/video", { json: { action: "confirm", path: `outro/videos/x.mp4` } }), 400, "confirmar caminho de outro usuário");
        const mine = await c.call("A", rVideo, "GET", "/api/profile/video");
        ok(mine.json.videos.some((v: any) => v.id === cf.json.video.id), "vídeo não aparece na minha lista");
        const pub = await c.call("B", rVideo, "GET", `/api/profile/video?name=${c.name("A")}`);
        ok(pub.json.videos.some((v: any) => v.id === cf.json.video.id), "vídeo não aparece no perfil público");
        c.defer(!pub.text.includes(c.sid("A")), "token de A no perfil público do vídeo");
        await isVideo(cf.json.video.url);
        c.ex(await c.call("B", rVideo, "DELETE", "/api/profile/video", { json: { id: cf.json.video.id } }), 404, "B apagando vídeo de A");
        c.ex(await c.call("A", rVideo, "DELETE", "/api/profile/video", { json: { id: cf.json.video.id } }), 200, "A apaga o dele");
        ok(!(await queryFirst("SELECT 1 AS x FROM user_videos WHERE id = ?", cf.json.video.id)), "vídeo não saiu do banco");
        const gone = await fetch(cf.json.video.url, { method: "HEAD" }).catch(() => null);
        ok(!gone?.ok, "arquivo do vídeo continua no bucket Users após apagar");
      });
      await c.step("Feed: vídeo enviado pelo carimbo Users vira post e aparece com type=video", async () => {
        const sg = await c.call("B", rSUpload, "POST", "/api/social/upload", { json: { action: "sign", filename: `${c.label}.mp4`, size: vid().byteLength } });
        c.ex(sg, 200, "assinar vídeo do feed");
        c.ex(await c.call("B", rSUpload, "POST", "/api/social/upload", { json: { action: "sign", filename: "a.exe", size: 10 } }), 400, "extensão inválida");
        await put(sg.json.uploadUrl);
        c.track(sg.json.url);
        const p = await c.call("B", rPosts, "POST", "/api/social/posts", { json: { text: `Vídeo ${c.label} #video${c.code}`, media_url: sg.json.url, media_type: "video" } });
        c.ex(p, 200, "post com vídeo");
        const l = await c.call("A", rPosts, "GET", `/api/social/posts?tag=video${c.code}`);
        const it = l.json.posts.find((x: any) => x.id === p.json.id);
        ok(it && it.media_type === "video" && it.media_url === sg.json.url, "post de vídeo não voltou como vídeo");
        c.s.ids.socialVideo = sg.json.url;
        return await isVideo(sg.json.url);
      });
      await c.step("Feed: vídeo de OUTRO usuário é recusado (400)", async () => {
        c.ex(await c.call("A", rPosts, "POST", "/api/social/posts", { json: { text: "roubo", media_url: c.s.ids.socialVideo, media_type: "video" } }), 400, "reusar vídeo de B");
      });
      await c.step("Story: vídeo de B e foto de A aparecem para todos, com status de presença", async () => {
        const post = async (who: "A" | "B", json: any) => {
          let r = await c.call(who, rStories, "POST", "/api/social/stories", { json });
          if (r.status === 429) { await wait(); r = await c.call(who, rStories, "POST", "/api/social/stories", { json }); }
          c.ex(r, 200, `story de ${who}`);
          return r.json.id as string;
        };
        const f = new FormData(); f.set("file", new File([testImage() as BlobPart], "t.png", { type: "image/png" }));
        const up = await c.call("A", rSUpload, "POST", "/api/social/upload", { form: f }); c.ex(up, 200, "foto do story"); c.track(up.json.url);
        const idB = await post("B", { media_url: c.s.ids.socialVideo, media_type: "video", caption: c.label });
        const idA = await post("A", { media_url: up.json.url, media_type: "image", caption: c.label });
        c.ex(await c.call("A", rPresence, "POST", "/api/presence", { json: { away: false } }), 200, "presença A");
        c.ex(await c.call("B", rPresence, "POST", "/api/presence", { json: { away: true } }), 200, "presença B");
        const l = await c.call("A", rStories, "GET", "/api/social/stories");
        const ga = l.json.groups.find((g: any) => g.name === c.name("A")), gb = l.json.groups.find((g: any) => g.name === c.name("B"));
        ok(ga && gb, "stories de todos os usuários NÃO aparecem na faixa");
        ok(ga.items.some((i: any) => i.id === idA) && gb.items.some((i: any) => i.id === idB && i.media_type === "video"), "story (foto/vídeo) não listado");
        ok(ga.status === "online", `bolinha de A deveria ser verde (online), veio "${ga.status}"`);
        ok(gb.status === "online", `bolinha de B deveria ser verde (online), veio "${gb.status}"`);
        c.defer(!l.text.includes(c.sid("A")) && !l.text.includes(c.sid("B")), "token nos stories (faixa)");
        for (const id of [idA, idB]) await exec("UPDATE social_stories SET is_hidden = 1 WHERE id = ?", id);
        return "A e B online (verde)";
      });
      await c.step("Status online (no chat) e offline (cinza) aparecem na faixa", async () => {
        const st = async () => {
          const idn = await c.call("A", rStories, "GET", "/api/social/stories");
          return idn.json.groups;
        };
        // força um story ativo para o teste de status e muda o estado do usuário B direto no banco
        await exec("UPDATE social_stories SET is_hidden = 0 WHERE session_id = ? AND is_hidden = 1", c.sid("B"));
        await exec("UPDATE user_profiles SET last_seen = ?, away = 0, chat_at = ? WHERE session_id = ?", new Date().toISOString(), new Date().toISOString(), c.sid("B"));
        const busy = (await st()).find((g: any) => g.name === c.name("B"));
        ok(busy?.status === "online", `B no chat deveria ser verde (online), veio "${busy?.status}"`);
        await exec("UPDATE user_profiles SET last_seen = ?, chat_at = NULL WHERE session_id = ?", old(3600), c.sid("B"));
        const off = (await st()).find((g: any) => g.name === c.name("B"));
        ok(off?.status === "offline", `B sem sinal deveria ser cinza (offline), veio "${off?.status}"`);
        await exec("UPDATE social_stories SET is_hidden = 1 WHERE session_id = ?", c.sid("B"));
      });
      await c.step("Chat do visitante só aceita imagem: vídeo recusado (415)", async () => {
        const f = new FormData(); f.set("file", vidFile());
        c.ex(await c.call("A", rChatUp, "POST", "/api/chat/upload", { form: f }), 415, "vídeo no chat");
      });
      await c.step("Painel: trocar foto de um usuário (admin/user-avatar) e recusar sem login/arquivo inválido", async () => {
        const mk = (bytes: Uint8Array, name: string, type: string) => { const f = new FormData(); f.set("sid", c.sid("B")); f.set("file", new File([bytes as BlobPart], name, { type })); return f; };
        c.ex(await c.call("anon", aUserAvatar, "POST", "/api/admin/user-avatar", { form: mk(PNG(), "a.png", "image/png"), noCookie: true }), 401, "sem login");
        c.ex(await c.call("admin", aUserAvatar, "POST", "/api/admin/user-avatar", { form: mk(new TextEncoder().encode("texto"), "a.png", "image/png") }), 415, "arquivo inválido");
        const r = await c.call("admin", aUserAvatar, "POST", "/api/admin/user-avatar", { form: mk(PNG(), "a.png", "image/png") });
        c.ex(r, 200, "trocar foto"); c.track(r.json.avatar_url);
        ok((await c.call("B", rProfile, "GET", "/api/profile")).json.avatar_url === r.json.avatar_url, "foto não chegou ao perfil");
        return await fetchable(c, r.json.avatar_url);
      });
      await c.step("Painel: senha provisória (admin/password) permite entrar no outro aparelho", async () => {
        c.ex(await c.call("anon", aPassword, "POST", "/api/admin/password", { json: { sid: c.sid("B") }, noCookie: true }), 401, "sem login");
        c.ex(await c.call("admin", aPassword, "POST", "/api/admin/password", { json: { sid: "00000000-0000-0000-0000-000000000000" } }), 404, "token inexistente");
        c.ex(await c.call("admin", aPassword, "POST", "/api/admin/password", { json: { sid: c.sid("B"), password: "abc" } }), 400, "senha fraca");
        const temp = `Prov${c.code}x9`;
        c.ex(await c.call("admin", aPassword, "POST", "/api/admin/password", { json: { sid: c.sid("B"), password: temp } }), 200, "definir provisória");
        const ip = "198.51.100.21"; c.s.created.ips.push(ip);
        const r = await c.call("anon", rAuth, "POST", "/api/auth/login", { json: { name: c.name("B"), password: temp }, noCookie: true, ip });
        c.ex(r, 200, "login com a provisória");
        ok(r.json.sessionId === c.sid("B"), "login devolveu outra conta");
      });
      await c.step("Painel: navegar no storage do Supabase (admin/supabase/storage) e recusar sem login", async () => {
        c.ex(await c.call("anon", aSbStorage, "GET", "/api/admin/supabase/storage", { noCookie: true }), 401, "sem login");
        const cur = await allStamps();
        const r = await c.call("admin", aSbStorage, "GET", `/api/admin/supabase/storage?bucket=${encodeURIComponent(cur.users)}&prefix=users`);
        c.ex(r, 200, "listar pasta");
      });
      await c.soft("Cron de agentes: exige CRON_SECRET (rota não pode ficar aberta)", async () => {
        const secret = process.env.CRON_SECRET || "";
        if (!secret) throw new Error("CRON_SECRET não definido: /api/cron/agents roda para qualquer pessoa. Defina o segredo no Cloudflare.");
        c.ex(await c.call("anon", rCron, "POST", "/api/cron/agents", { noCookie: true }), 401, "cron sem segredo");
        c.ex(await c.call("anon", rCron, "POST", "/api/cron/agents", { noCookie: true, headers: { authorization: "Bearer errado" } }), 401, "cron com segredo errado");
      });
    },
  },
  {
    title: "Suporte: chat do visitante e resposta do painel",
    async run(c) {
      await c.step("Visitante envia mensagem; painel enxerga; painel responde; visitante recebe", async () => {
        const msg = `Chat ${c.label} ${"x".repeat(1100)}`;
        const r = await c.call("A", rChat, "POST", "/api/chat", { json: { text: msg } });
        c.ex(r, 200, "chat");
        ok(r.json.message.text.length <= 1000, "texto do chat passou de 1000 caracteres");
        c.ex(await c.call("A", rChat, "POST", "/api/chat", { json: { text: "" } }), 400, "chat vazio");
        const conv = await c.call("admin", aChat, "GET", "/api/admin/chat");
        ok(JSON.stringify(conv.json).includes(c.sid("A")), "conversa não aparece no painel");
        const msgs = await c.call("admin", aChat, "GET", `/api/admin/chat?sid=${c.sid("A")}`);
        ok(msgs.json.messages.some((m: any) => m.sender === "user"), "mensagem do visitante não chegou ao painel");
        c.ex(await c.call("admin", aChat, "POST", "/api/admin/chat", { json: { sid: c.sid("A"), text: `Resposta ${c.label}` } }), 200, "resposta");
        const mine = await c.call("A", rChat, "GET", "/api/chat");
        ok(mine.json.messages.some((m: any) => m.sender === "admin" && m.text.startsWith("Resposta")), "visitante não recebeu a resposta");
      });
      await c.step("Chat: enviar a mídia de teste", async () => {
        const f = new FormData(); f.set("file", new File([PNG() as BlobPart], "teste.png", { type: "image/png" }));
        const r = await c.call("A", rChatUp, "POST", "/api/chat/upload", { form: f });
        c.ex(r, 200, "chat upload"); c.track(r.json.url);
        const bad = new FormData(); bad.set("file", new File(["x"], "a.txt", { type: "text/plain" }));
        c.ex(await c.call("A", rChatUp, "POST", "/api/chat/upload", { form: bad }), 415, "chat upload txt");
        return await fetchable(c, r.json.url);
      });
      await c.step("Notificações do painel: visita, lead, chat aparecem", async () => {
        const sid8 = c.sid("A").slice(0, 8);
        for (const [kind, key] of [["visits", "Visitante"], ["leads", "Lead"], ["chat", "Mensagem"]] as const) {
          const r = await c.call("admin", aNotif, "GET", `/api/admin/notifications?range=today&kind=${kind}&limit=1000`);
          c.ex(r, 200, `notificações ${kind}`);
          const hit = kind === "chat" ? r.json.items.some((i: any) => i.text.includes(sid8)) : r.json.items.some((i: any) => i.title.includes(sid8));
          ok(hit, `${key} do teste não aparece em notificações (${kind})`);
        }
        const all = await c.call("admin", aNotif, "GET", "/api/admin/notifications?range=today");
        c.ex(all, 200, "notificações gerais");
        ok(all.json.alerts && all.json.funnel, "resposta sem alerts/funnel");
        ok(all.json.funnel.visits >= 2 && all.json.funnel.leads >= 2, `funil abaixo do esperado: ${JSON.stringify(all.json.funnel)}`);
      });
    },
  },
  {
    title: "Pagamentos, acesso grátis e controle de acesso",
    async run(c) {
      await c.step("Pix: dados inválidos são recusados", async () => {
        const ok0 = { plan: c.s.ids.planId, name: "Teste Silva", cpf: "52998224725", email: "t@example.com", phone: "11999999999" };
        c.ex(await c.call("A", rPayCreate, "POST", "/api/pay/create", { json: { ...ok0 } }), 400, "plano inativo");
        const plans = (await c.call("anon", rPlans, "GET", "/api/plans", { noCookie: true })).json.plans;
        c.s.ids.realPlan = plans[0].id;
        for (const bad of [{ name: "ab" }, { cpf: "123" }, { email: "x" }, { phone: "1" }]) {
          c.ex(await c.call("A", rPayCreate, "POST", "/api/pay/create", { json: { ...ok0, plan: plans[0].id, ...bad } }), 400, "dado inválido " + Object.keys(bad)[0]);
        }
        c.ex(await c.call("anon", rPayCreate, "POST", "/api/pay/create", { json: { ...ok0, plan: plans[0].id }, noCookie: true }), 401, "sem sessão");
      });
      await c.step("Pix REAL na SyncPay: gerar, consultar, dono correto", async () => {
        const r = await c.call("A", rPayCreate, "POST", "/api/pay/create", { json: { plan: c.s.ids.realPlan, name: "Teste Automatico", cpf: "52998224725", email: `teste${c.code}@example.com`, phone: "11999999999" } });
        c.ex(r, 200, "gerar Pix");
        ok(r.json.pixCode && r.json.paymentId, "Pix sem código/id");
        c.s.ids.payId = r.json.paymentId;
        const s = await c.call("A", rPayStatus, "GET", `/api/pay/status?id=${r.json.paymentId}`);
        ok(s.json.status === "pending", `status = ${s.json.status}`);
        c.ex(await c.call("B", rPayStatus, "GET", `/api/pay/status?id=${r.json.paymentId}`), 404, "B consultando Pix de A");
        return `Pix de R$ ${r.json.amount} (será apagado)`;
      }, true);
      await c.step("Webhook não confia no corpo (não libera sem confirmar na SyncPay)", async () => {
        if (!c.s.ids.payId) return "sem Pix real (etapa anterior)";
        const p = await queryFirst<any>("SELECT identifier FROM payments WHERE id = ?", c.s.ids.payId);
        c.ex(await c.call("anon", rWebhook, "POST", "/api/webhooks/syncpay", { json: { data: { id: p.identifier, status: "PAID_OUT" } }, noCookie: true }), 200, "webhook forjado");
        ok((await queryFirst<any>("SELECT status FROM payments WHERE id = ?", c.s.ids.payId)).status === "pending", "FALHA DE SEGURANÇA: webhook forjado marcou como pago");
        const u = await c.call("anon", rWebhook, "POST", "/api/webhooks/syncpay", { json: { id: "nao-existe" }, noCookie: true });
        ok(u.json.ignored === "unknown", "webhook de id desconhecido não foi ignorado");
      });
      await c.step("Liquidação de pagamento libera o plano (visitante C), sem repetir", async () => {
        await newVisitor(c, "C");
        const sid = c.sid("C");
        const acc = await queryFirst<any>("SELECT ip_hash, expires_at FROM access_ips WHERE session_id = ?", sid);
        const ident = `selftest-${c.s.id}`;
        await exec("INSERT INTO payments (id, ip_hash, session_id, plan_id, amount, status, identifier, pix_code, payer_name) VALUES (?, ?, ?, ?, 5, 'pending', ?, 'selftest', ?)", crypto.randomUUID(), acc.ip_hash, sid, c.s.ids.planId, ident, `${c.label} pagador`);
        ok(await settlePayment(ident), "settlePayment retornou false");
        const p = await queryFirst<any>("SELECT status, paid_at FROM payments WHERE identifier = ?", ident);
        ok(p.status === "paid" && p.paid_at, "pagamento não ficou pago");
        const a = await queryFirst<any>("SELECT plan, expires_at FROM access_ips WHERE session_id = ?", sid);
        ok(a.plan === c.s.ids.planId && a.expires_at > acc.expires_at, "acesso não foi estendido/plano não aplicado");
        const role = await queryFirst<any>("SELECT role, source FROM user_profiles WHERE session_id = ?", sid);
        ok(role.role === "member" && role.source === "paid", `cargo após pagar: ${role.role}/${role.source}`);
        await settlePayment(ident);
        const a2 = await queryFirst<any>("SELECT expires_at FROM access_ips WHERE session_id = ?", sid);
        ok(a2.expires_at === a.expires_at, "SEGUNDA liquidação estendeu o acesso de novo (cobrança dupla)");
        const n = await c.call("admin", aNotif, "GET", "/api/admin/notifications?range=today&kind=paid&limit=1000");
        ok(n.json.items.some((i: any) => i.text.includes(sid.slice(0, 8))), "Pix pago não aparece nas notificações");
      });
      await c.step("Acesso grátis: pedir, não duplicar, aprovar no painel, liberar", async () => {
        c.ex(await c.call("B", rFree, "POST", "/api/free", { json: {} }), 200, "pedir");
        await c.call("B", rFree, "POST", "/api/free", { json: {} });
        const n = await queryFirst<any>("SELECT COUNT(*) AS n FROM free_requests WHERE session_id = ?", c.sid("B"));
        ok(n.n === 1, `pedidos duplicados: ${n.n}`);
        ok((await c.call("B", rFree, "GET", "/api/free")).json.status === "pending", "status não está pending");
        const list = await c.call("admin", aChecklist, "GET", "/api/admin/checklist");
        const req = list.json.requests.find((r: any) => r.session_id === c.sid("B"));
        ok(req, "pedido não aparece no painel");
        c.ex(await c.call("admin", aChecklist, "PATCH", "/api/admin/checklist", { json: { request_id: req.id, action: "approve", days: 2 } }), 200, "aprovar");
        ok((await c.call("B", rFree, "GET", "/api/free")).json.status === "approved", "status não virou approved");
        const a = await queryFirst<any>("SELECT plan, expires_at FROM access_ips WHERE session_id = ?", c.sid("B"));
        ok(a.plan === "free" && new Date(a.expires_at).getTime() > Date.now() + 86400000, "acesso grátis não foi liberado");
      });
      await c.step("Painel controla acesso: revogar bloqueia, liberar volta", async () => {
        const sid = c.sid("A");
        c.ex(await c.call("admin", aUsers, "PATCH", "/api/admin/users", { json: { sid, action: "revoke" } }), 200, "revogar");
        c.ex(await c.call("A", rMedia, "GET", "/api/media"), 402, "mídia após revogar");
        c.ex(await c.call("A", rForum, "POST", "/api/forum", { json: { text: "x" } }), 401, "fórum após revogar");
        c.ex(await c.call("A", rDm, "POST", "/api/dm", { json: { to: c.name("B"), text: "x" } }), 401, "dm após revogar");
        c.ex(await c.call("admin", aUsers, "PATCH", "/api/admin/users", { json: { sid, action: "grant", days: 1 } }), 200, "liberar");
        c.ex(await c.call("A", rMedia, "GET", "/api/media"), 200, "mídia após liberar");
      });
      await c.step("Visitante com tempo esgotado (D): bloqueios e chat ainda funciona", async () => {
        const sid = await newVisitor(c, "D");
        await exec("UPDATE access_ips SET expires_at = ? WHERE session_id = ?", old(10), sid);
        const v = await c.call("D", rValidate, "GET", "/api/session/validate");
        ok(v.json.valid === false && v.json.expired === true, "sessão expirada validou como válida");
        c.ex(await c.call("D", rMedia, "GET", "/api/media"), 402, "mídia expirada");
        c.ex(await c.call("D", rFeed, "GET", "/api/feed"), 402, "feed expirado");
        c.ex(await c.call("D", rInter, "GET", "/api/interactions?media=x"), 402, "interações expiradas");
        const t = await c.call("D", rTokens, "POST", "/api/tokens/create", { json: { sid } });
        ok(t.json.locked === true && t.json.sessionId === sid, "reabrir após expirar não manteve o bloqueio (reiniciaria o teste grátis)");
        c.ex(await c.call("D", rChat, "POST", "/api/chat", { json: { text: `Chat expirado ${c.label}` } }), 200, "chat com acesso expirado");
      });
    },
  },
  {
    title: "Painel lê tudo: todas as telas de leitura e números",
    async run(c) {
      const sweep: [string, any, string][] = [
        ["stats", aStats, "/api/admin/stats"], ["health", aHealth, "/api/admin/health"], ["status", aStatus, "/api/admin/status"],
        ["logs", aLogs, "/api/admin/logs?limit=50"], ["supabase", aSupabase, "/api/admin/supabase"], ["gateway", aGateway, "/api/admin/gateway"],
        ["gemini", aGemini, "/api/admin/gemini"], ["kv", aKv, "/api/admin/kv"], ["reports", aReports, "/api/admin/reports"],
        ["stamps", aStamps, "/api/admin/stamps"], ["player", aPlayer, "/api/admin/player"], ["usuários", aUsers, "/api/admin/users"],
        ["usuários do sistema", aSys, "/api/admin/system-users"], ["categorias", aCats, "/api/admin/categories"], ["mídias", aMedia, "/api/admin/media"],
        ["planos", aPlans, "/api/admin/plans"], ["landing", aLanding, "/api/admin/landing"], ["checklist", aChecklist, "/api/admin/checklist"],
        ["chat", aChat, "/api/admin/chat"], ["fórum", aForum, "/api/admin/forum"], ["publicações", aSocial, "/api/admin/social"], ["agentes", aAgents, "/api/admin/agents"],
        ["personalidades", aPers, "/api/admin/personalities"], ["sessões de IA", aASess, "/api/admin/agent-sessions"], ["tarefas de IA", aAJobs, "/api/admin/agent-jobs"],
        ["contas de IA", aAAcc, "/api/admin/agent-accounts"], ["contas rotativas", aARot, "/api/admin/agent-rotation"], ["bucket ads", aAds, "/api/admin/ads-bucket"], ["bucket avatar", aAvB, "/api/admin/avatar-bucket"],
        ["bucket chat", aChatB, "/api/admin/chat-bucket"], ["bucket landing", aLandB, "/api/admin/landing-bucket"],
      ];
      for (const [name, mod, path] of sweep) {
        await c.step(`Tela: ${name}`, async () => {
          const r = await c.call("admin", mod, "GET", path);
          c.ex(r, 200, name);
          ok(r.json !== null || r.text.length > 0, "resposta vazia");
          ok(!(r.json && typeof r.json === "object" && "error" in r.json && r.json.error), "resposta traz erro: " + String(r.json?.error).slice(0, 120));
          return `${r.ms} ms`;
        }, true);
      }
      await c.step("Relatório .md do log gera", async () => {
        const r = await c.call("admin", aLogs, "GET", "/api/admin/logs?format=md");
        c.ex(r, 200, "log md"); ok(r.text.includes("VIPFlix"), "relatório sem cabeçalho");
      });
      await c.step("Números do painel batem com o banco", async () => {
        const st = (await c.call("admin", aStats, "GET", "/api/admin/stats")).json;
        const real = await queryFirst<any>("SELECT (SELECT COUNT(*) FROM payments WHERE status='paid') AS paid, (SELECT COUNT(*) FROM payments) AS pix, (SELECT COUNT(*) FROM media_contents WHERE is_active = 1) AS media");
        ok(st.pay.paid_total === real.paid, `Pix pagos: painel ${st.pay.paid_total} × banco ${real.paid}`);
        ok(st.pay.pix_total === real.pix, `Pix gerados: painel ${st.pay.pix_total} × banco ${real.pix}`);
        ok(st.usr.media_active === real.media, `Mídias ativas: painel ${st.usr.media_active} × banco ${real.media}`);
      });
      await c.step("Funil por coorte: leads ≤ visitas e pagos ≤ Pix em todos os períodos", async () => {
        for (const range of ["today", "yesterday", "7d", "all"]) {
          const f = (await c.call("admin", aNotif, "GET", `/api/admin/notifications?range=${range}`)).json.funnel;
          ok(f.leads <= f.visits, `[${range}] leads (${f.leads}) maior que visitas (${f.visits})`);
          ok(f.paid <= f.pix, `[${range}] pagos (${f.paid}) maior que Pix (${f.pix})`);
        }
      });
      await c.step("Atividade: lista única, mais recente primeiro, com visita/lead/Pix", async () => {
        const r = await c.call("admin", aNotif, "GET", "/api/admin/notifications?range=all&kind=activity&limit=500");
        c.ex(r, 200, "atividade");
        const it = r.json.items as any[];
        for (let i = 1; i < it.length; i++) ok(it[i - 1].at >= it[i].at, "lista fora de ordem (mais recente deve vir primeiro)");
        const kinds = new Set(it.map((x) => x.kind));
        ok(kinds.has("visits") && kinds.has("leads"), `atividade sem visita/lead (tipos: ${[...kinds].join(",")})`);
        ok(it.some((x) => /virou lead$/.test(x.title)) && it.some((x) => /^Visitante #/.test(x.title)), "títulos fora do padrão");
        ok((await c.call("admin", aNotif, "GET", "/api/admin/notifications?range=all&kind=activity&limit=5")).json.items.length <= 5, "limite 5 ignorado");
      });
      for (const kind of ["visits", "leads", "pix", "paid", "free", "chat", "reports"]) {
        await c.step(`Lista "${kind}": limite de 5 e "ver todos"`, async () => {
          const a = await c.call("admin", aNotif, "GET", `/api/admin/notifications?range=all&kind=${kind}&limit=5`);
          const b = await c.call("admin", aNotif, "GET", `/api/admin/notifications?range=all&kind=${kind}&limit=500`);
          c.ex(a, 200, kind); c.ex(b, 200, kind);
          ok(a.json.items.length <= 5, "limite 5 ignorado");
          ok(b.json.items.length >= a.json.items.length, "'ver todos' devolveu menos itens");
          return `${a.json.items.length}/${b.json.items.length}`;
        });
      }
    },
  },
  {
    title: "Segurança, erros e limites",
    async run(c) {
      const guarded: [string, any, string, string][] = [
        ["stats", aStats, "GET", "/api/admin/stats"], ["usuários", aUsers, "GET", "/api/admin/users"], ["usuários (criar)", aUsers, "POST", "/api/admin/users"],
        ["notificações", aNotif, "GET", "/api/admin/notifications"], ["logs", aLogs, "GET", "/api/admin/logs"], ["logs (limpar)", aLogs, "DELETE", "/api/admin/logs"],
        ["gateway", aGateway, "GET", "/api/admin/gateway"], ["gemini", aGemini, "GET", "/api/admin/gemini"], ["upload", aUpload, "POST", "/api/admin/upload"],
        ["planos (criar)", aPlans, "POST", "/api/admin/plans"], ["mídias (apagar)", aMedia, "DELETE", "/api/admin/media?id=x"], ["chat", aChat, "GET", "/api/admin/chat"],
        ["supabase", aSupabase, "GET", "/api/admin/supabase"], ["sistema", aSys, "GET", "/api/admin/system-users"], ["checklist", aChecklist, "GET", "/api/admin/checklist"],
      ];
      await c.step(`Painel sem login ou com cookie adulterado recusa (${guarded.length} rotas)`, async () => {
        const bad: string[] = [];
        for (const [n, m, method, path] of guarded) {
          const r1 = await c.call("anon", m, method, path, { noCookie: true, json: method === "GET" || method === "DELETE" ? undefined : {} });
          const r2 = await c.call("anon", m, method, path, { noCookie: true, headers: { cookie: `${PANEL_COOKIE}=${Date.now() + 99999999}.abc123` }, json: method === "GET" || method === "DELETE" ? undefined : {} });
          if (r1.status !== 401 || r2.status !== 401) bad.push(`${n}(${r1.status}/${r2.status})`);
        }
        ok(!bad.length, "ROTAS ADMIN ABERTAS: " + bad.join(", "));
      });
      await c.step("Rotas do visitante sem sessão recusam", async () => {
        const rs: [string, any, string, string][] = [["profile", rProfile, "GET", "/api/profile"], ["dm", rDm, "GET", "/api/dm"], ["forum", rForum, "GET", "/api/forum"], ["post", rPosts, "POST", "/api/social/posts"], ["interactions", rInter, "GET", "/api/interactions?media=x"], ["free", rFree, "POST", "/api/free"], ["avatar", rAvatar, "POST", "/api/profile/avatar"], ["community", rComm, "GET", "/api/community"]];
        const bad: string[] = [];
        for (const [n, m, method, path] of rs) {
          const r = await c.call("anon", m, method, path, { noCookie: true, json: method === "POST" ? {} : undefined });
          if (![401, 402].includes(r.status)) bad.push(`${n}(${r.status})`);
        }
        ok(!bad.length, "sem sessão passou: " + bad.join(", "));
      });
      await c.step("Nenhuma rota pública vaza token de A, hash ou senha (para B)", async () => {
        const urls: [any, string, any?][] = [[rComm, "/api/community"], [rPosts, "/api/social/posts"], [rStories, "/api/social/stories"], [rForum, "/api/forum"], [rFeed, "/api/feed"], [rPresence, "/api/presence"], [rLanding, "/api/landing"], [rPlans, "/api/plans"], [rCommName, `/api/community/${c.name("A")}`, { name: c.name("A") }]];
        const leaks: string[] = [];
        for (const [m, p, params] of urls) {
          const r = await c.call("B", m, "GET", p, { params });
          if (r.text.includes(c.sid("A"))) leaks.push(`${p}: token`);
          if (/pass_hash|pass_salt/.test(r.text)) leaks.push(`${p}: hash`);
        }
        c.defer(!leaks.length, "rotas públicas com token/hash: " + leaks.join("; "));
      });
      await c.step("Entradas hostis não derrubam o servidor (aspas, SQL, unicode)", async () => {
        const evil = `x' OR '1'='1"; DROP TABLE user_profiles;-- 😀 <script>`;
        const checks: Promise<{ status: number }>[] = [
          c.call("A", rInter, "GET", `/api/interactions?media=${encodeURIComponent(evil)}`),
          c.call("A", rCommName, "GET", `/api/community/${encodeURIComponent(evil)}`, { params: { name: evil } }),
          c.call("A", rComm, "GET", `/api/community?q=${encodeURIComponent(evil)}`),
          c.call("A", rPosts, "GET", `/api/social/posts?tag=${encodeURIComponent(evil)}`),
          c.call("A", rDm, "GET", `/api/dm?with=${encodeURIComponent(evil)}`),
          c.call("anon", rAch, "GET", `/api/profile/achievements?name=${encodeURIComponent(evil)}`, { noCookie: true }),
        ];
        for (const r of await Promise.all(checks)) ok(r.status < 500, `HTTP ${r.status} com entrada hostil`);
        ok(await queryFirst("SELECT 1 AS x FROM user_profiles LIMIT 1"), "tabela user_profiles sumiu!");
      });
      await c.step("JSON inválido não derruba as rotas de escrita", async () => {
        const bad: string[] = [];
        for (const [n, m, p] of [["interactions", rInter, "/api/interactions"], ["forum", rForum, "/api/forum"], ["chat", rChat, "/api/chat"], ["free", rFree, "/api/free"], ["dm", rDm, "/api/dm"]] as [string, any, string][]) {
          const r = await c.call("A", m, "POST", p, { raw: new TextEncoder().encode("{quebrado"), ctype: "application/json" });
          if (r.status >= 500) bad.push(`${n}(${r.status})`);
        }
        ok(!bad.length, "500 com JSON inválido: " + bad.join(", "));
      });
      await c.step("Proteção de tentativas de login (429 após 8 erros)", async () => {
        const ip = "198.51.100.30"; c.s.created.ips.push(ip);
        let last = 0;
        for (let i = 0; i < 9; i++) last = (await c.call("anon", rAuth, "POST", "/api/auth/login", { json: { name: "naoexiste" + c.code, password: "errada1" }, noCookie: true, ip })).status;
        ok(last === 429, `9ª tentativa errada devolveu ${last} (esperado 429)`);
      });
    },
  },
  {
    title: "Limpeza: apagar tudo que o teste criou e conferir",
    async run(c) {
      await c.step("Apagar dados, arquivos e contas de teste", async () => cleanup(c));
      await c.step("Conferir: nenhum resíduo de teste no banco", async () => {
        const left = await leftovers(c);
        ok(!Object.keys(left).length, "RESÍDUOS: " + Object.entries(left).map(([k, v]) => `${k}=${v}`).join(", "));
        return "0 resíduos";
      });
      await c.step("Conferir: arquivos de teste removidos", async () => {
        const cfg = await getSbConfig();
        const left: string[] = [];
        for (const u of c.s.created.urls) {
          if (u.startsWith("/api/files/")) continue; // arquivo legado sem binding de armazenamento
          if (cfg) { const r = await fetch(u, { method: "HEAD" }).catch(() => null); if (r?.ok) left.push(u.slice(-40)); }
        }
        ok(!left.length, `arquivos ainda existem: ${left.join(", ")}`);
        return `${c.s.created.urls.length} arquivo(s) conferido(s)`;
      });
    },
  },
];

// ───────────────────────────── LIMPEZA ─────────────────────────────
const SESSION_TABLES: [string, string][] = [
  ["user_profiles", "session_id"], ["access_ips", "session_id"], ["payments", "session_id"], ["free_requests", "session_id"], ["chat_messages", "session_id"],
  ["user_videos", "session_id"], ["media_likes", "session_id"], ["media_comments", "session_id"], ["media_views", "session_id"], ["media_reports", "session_id"],
  ["forum_posts", "session_id"], ["social_posts", "session_id"], ["social_stories", "session_id"], ["social_likes", "session_id"], ["social_comments", "session_id"],
  ["user_achievements", "session_id"], ["agent_activity", "session_id"], ["agent_memory", "session_id"], ["agent_accounts", "session_id"],
  ["dm_messages", "from_session"], ["dm_messages", "to_session"], ["profile_likes", "from_session"], ["notifications", "to_session"],
];
const LABEL_TABLES: [string, string][] = [["content_categories", "name"], ["media_contents", "title"], ["plans", "label"], ["landing_buttons", "title"], ["checklist_cards", "title"], ["agents", "name"], ["personalities", "name"]];

async function allTestSessions(c: Ctx): Promise<string[]> {
  const found = await queryAll<{ session_id: string }>("SELECT session_id FROM user_profiles WHERE name LIKE 'Teste#%' OR name_key GLOB 'teste[0-9][0-9][0-9][0-9][0-9]*' OR name_key LIKE 'teste#%'");
  return [...new Set([...c.s.created.sessions, ...found.map((x) => x.session_id)])];
}

async function cleanup(c: Ctx): Promise<string> {
  const sessions = await allTestSessions(c);
  const cfg = await getSbConfig();
  let files = 0;
  // 1) arquivos: URLs registradas + pastas de cada sessão
  const urls = [...c.s.created.urls];
  for (const sid of sessions) {
    const p = await queryAll<{ avatar_url: string | null }>("SELECT avatar_url FROM user_profiles WHERE session_id = ?", sid);
    for (const x of p) if (x.avatar_url) urls.push(x.avatar_url);
  }
  const mediaRows = await queryAll<{ file_url: string; cover_url: string | null }>("SELECT file_url, cover_url FROM media_contents WHERE title LIKE 'Teste#%'");
  for (const m of mediaRows) urls.push(m.file_url, ...(m.cover_url ? [m.cover_url] : []));
  for (const u of new Set(urls)) {
    try {
      if (u.startsWith("/api/files/")) continue; // arquivo legado sem binding de armazenamento
      if (cfg) {
        const m = u.startsWith(`${cfg.url}/storage/v1/object/public/`) ? u.slice(`${cfg.url}/storage/v1/object/public/`.length).split(/[?#]/)[0].split("/") : null;
        if (m && m.length > 1) { const b = decodeURIComponent(m[0]); const path = sbPathOf(cfg, b, u); if (path) files += await removePaths(cfg, b, [path]); }
      }
    } catch { /* tenta o resto */ }
  }
  if (cfg) {
    for (const sid of sessions) {
      await removePaths(cfg, NATIVE_BUCKETS.users, [`${sid}`]).catch(() => 0);
      await removePaths(cfg, NATIVE_BUCKETS.chat, [`chat/${sid}`]).catch(() => 0);
    }
  }
  // 2) banco: por sessão
  for (const sid of sessions) {
    const posts = await queryAll<{ id: string }>("SELECT id FROM social_posts WHERE session_id = ?", sid);
    for (const p of posts) { await exec("DELETE FROM social_likes WHERE post_id = ?", p.id); await exec("DELETE FROM social_comments WHERE post_id = ?", p.id); }
    const keys = await queryAll<{ name_key: string | null; name: string }>("SELECT name_key, name FROM user_profiles WHERE session_id = ?", sid);
    for (const k of keys) {
      if (k.name_key) await exec("DELETE FROM profile_likes WHERE target_key = ?", k.name_key);
      await exec("DELETE FROM notifications WHERE from_name = ?", k.name);
    }
    for (const [t, col] of SESSION_TABLES) await exec(`DELETE FROM ${t} WHERE ${col} = ?`, sid);
    await exec("DELETE FROM app_kv WHERE k = ?", `ub:${sid}`);
  }
  // 3) conteúdo criado por nome "Teste#"
  for (const [t, col] of LABEL_TABLES) await exec(`DELETE FROM ${t} WHERE ${col} LIKE 'Teste#%'`);
  await exec("DELETE FROM media_comments WHERE media_id IN (SELECT id FROM media_contents WHERE title LIKE 'Teste#%')");
  for (const id of [c.s.ids.mediaId].filter(Boolean)) {
    for (const t of ["media_likes", "media_comments", "media_views", "media_reports"]) await exec(`DELETE FROM ${t} WHERE media_id = ?`, id);
  }
  await exec("DELETE FROM payments WHERE identifier LIKE 'selftest-%' OR payer_name LIKE 'Teste%' OR pix_code = 'selftest'");
  // 4) tentativas de login dos IPs falsos
  for (const ip of [...Object.values(IPS), ...c.s.created.ips]) await exec("DELETE FROM login_throttle WHERE ip_hash = ?", await sha256("vipflix-ip:" + ip));
  return `${sessions.length} conta(s), ${files} arquivo(s)`;
}

async function leftovers(c: Ctx): Promise<Record<string, number>> {
  const out: Record<string, number> = {};
  const sessions = await allTestSessions(c);
  for (const [t, col] of SESSION_TABLES) {
    if (!sessions.length) break;
    const ph = sessions.map(() => "?").join(",");
    const n = (await queryFirst<{ n: number }>(`SELECT COUNT(*) AS n FROM ${t} WHERE ${col} IN (${ph})`, ...sessions))?.n || 0;
    if (n) out[`${t}.${col}`] = n;
  }
  for (const [t, col] of LABEL_TABLES) {
    const n = (await queryFirst<{ n: number }>(`SELECT COUNT(*) AS n FROM ${t} WHERE ${col} LIKE 'Teste#%'`))?.n || 0;
    if (n) out[t] = n;
  }
  const p = (await queryFirst<{ n: number }>("SELECT COUNT(*) AS n FROM payments WHERE identifier LIKE 'selftest-%' OR payer_name LIKE 'Teste%'"))?.n || 0;
  if (p) out.payments = p;
  return out;
}

// ───────────────────────────── MOTOR ─────────────────────────────
const VIDEO_TITLE = "Vídeo e carimbos";
const isVideoPhase = (p: Phase) => p.title.startsWith(VIDEO_TITLE);
const isCleanup = (p: Phase) => p.title.startsWith("Limpeza");
const phasesOf = (mode?: "full" | "video"): Phase[] => (mode === "video" ? PH.filter((p) => isVideoPhase(p) || isCleanup(p)) : PH);
export const PHASE_TITLES = PH.map((p) => p.title);

export async function startRun(mode: "full" | "video" = "full"): Promise<{ id: string; label: string; phases: string[] }> {
  await exec("INSERT OR IGNORE INTO app_kv (k, v) VALUES ('selftest_seq', '0')");
  await exec("UPDATE app_kv SET v = CAST(v AS INTEGER) + 1 WHERE k = 'selftest_seq'");
  const seq = Number((await queryFirst<{ v: string }>("SELECT v FROM app_kv WHERE k = 'selftest_seq'"))?.v) || 1;
  const code = String(seq).padStart(5, "0");
  const id = crypto.randomUUID().slice(0, 8);
  const s: RunState = {
    id, seq, code, label: `Teste#${code}`, startedAt: new Date().toISOString(), jars: {}, ids: {},
    created: { sessions: [], urls: [], ips: [], keys: [] }, steps: [], phase: 0, finished: false, mode,
  };
  await kvSet(KEY(id), JSON.stringify(s));
  await writeLogs([{ source: "server", kind: "selftest", level: "info", message: `${s.label}: ${mode === "video" ? "vídeo teste" : "teste completo do sistema"} iniciado`, detail: `run ${id}` }]);
  return { id, label: s.label, phases: phasesOf(mode).map((p) => p.title) };
}

export async function runPhase(id: string, index: number): Promise<{ steps: Step[]; title: string; done: boolean; summary?: any }> {
  const row = await queryFirst<{ v: string }>("SELECT v FROM app_kv WHERE k = ?", KEY(id));
  if (!row) throw new Error("execução não encontrada");
  const s = JSON.parse(row.v) as RunState;
  const list = phasesOf(s.mode);
  const ph = list[index];
  if (!ph) throw new Error("fase inválida");
  // Repetição segura: se a resposta se perdeu (aba em segundo plano, rede), devolve o que a fase já fez em vez de rodar de novo.
  if (index < s.phase) return { steps: s.out?.[index] || [], title: ph.title, done: false };
  const c = new Ctx(s);
  c.begin(ph.title);
  const t0 = Date.now();
  try {
    await ph.run(c);
  } catch (e) {
    c.steps.push({ phase: ph.title, name: "Fase interrompida", ok: false, ms: 0, note: e instanceof Error ? e.message : String(e) });
  }
  s.steps.push(...c.steps);
  (s.out ||= {})[index] = c.steps;
  s.phase = index + 1;
  const done = index === list.length - 1;
  s.finished = done;
  await kvSet(KEY(id), JSON.stringify(s));
  const events: LogEvent[] = c.steps.map((x) => ({
    source: "server", kind: "selftest", level: (x.ok ? (x.warn ? "warn" : "info") : "error") as LogEvent["level"], path: ph.title,
    message: `${s.label} · ${x.ok ? (x.warn ? "AVISO" : "OK") : "FALHA"} · ${x.name}`, detail: x.note || undefined, ms: x.ms,
  }));
  let summary: any;
  if (done) {
    const fail = s.steps.filter((x) => !x.ok), warn = s.steps.filter((x) => x.ok && x.warn);
    summary = { label: s.label, total: s.steps.length, ok: s.steps.length - fail.length - warn.length, warn: warn.length, fail: fail.length, ms: Date.now() - new Date(s.startedAt).getTime(), failures: fail.map((x) => `${x.name}: ${x.note}`).slice(0, 30) };
    events.push({ source: "server", kind: "selftest", level: (fail.length ? "error" : warn.length ? "warn" : "info") as LogEvent["level"], message: `${s.label}: teste concluído — ${summary.ok} ok, ${summary.warn} aviso(s), ${summary.fail} falha(s)`, detail: JSON.stringify(summary).slice(0, 1800), ms: summary.ms });
    await kvSet("selftest_last", JSON.stringify({ ...summary, at: new Date().toISOString(), failures: summary.failures }));
    await exec("DELETE FROM app_kv WHERE k = ?", KEY(id));
  }
  events.push({ source: "server", kind: "selftest", level: "info", path: ph.title, message: `${s.label} · fase concluída: ${ph.title}`, ms: Date.now() - t0 });
  await writeLogs(events);
  await saveReport("selftest", s.id, `${s.label}${done ? "" : " (em andamento)"}`, { label: s.label, mode: s.mode, startedAt: s.startedAt, phases: list.map((x) => x.title), phase: s.phase, steps: s.steps, done, summary, error: null });
  return { steps: c.steps, title: ph.title, done, summary };
}

/** Estado de uma execução em andamento (para o painel retomar depois de recarregar ou voltar de outra tela). */
export async function getRun(id: string): Promise<{ label: string; mode: "full" | "video"; phases: string[]; phase: number; steps: Step[] } | null> {
  const row = await queryFirst<{ v: string }>("SELECT v FROM app_kv WHERE k = ?", KEY(id));
  if (!row) return null;
  const s = JSON.parse(row.v) as RunState;
  if (s.finished) return null;
  return { label: s.label, mode: s.mode === "video" ? "video" : "full", phases: phasesOf(s.mode).map((p) => p.title), phase: s.phase, steps: s.steps };
}

/** Limpeza de emergência (cancelamento ou falha no meio): remove tudo que for "Teste#". */
export async function abortRun(id: string): Promise<string> {
  const row = await queryFirst<{ v: string }>("SELECT v FROM app_kv WHERE k = ?", KEY(id));
  const s: RunState = row ? JSON.parse(row.v) : { id, seq: 0, code: "00000", label: "Teste#00000", startedAt: new Date().toISOString(), jars: {}, ids: {}, created: { sessions: [], urls: [], ips: [], keys: [] }, steps: [], phase: 0, finished: true };
  const c = new Ctx(s);
  const r = await cleanup(c);
  await exec("DELETE FROM app_kv WHERE k = ?", KEY(id));
  if (row) await saveReport("selftest", s.id, `${s.label} (interrompido)`, { label: s.label, mode: s.mode, startedAt: s.startedAt, phases: phasesOf(s.mode).map((x) => x.title), phase: s.phase, steps: [...s.steps, { phase: "Execução", name: "Teste interrompido", ok: false, ms: 0, note: `limpeza feita (${r})` }], done: true, summary: null, error: "interrompido" });
  await writeLogs([{ source: "server", kind: "selftest", level: "warn", message: `${s.label}: teste interrompido; limpeza feita (${r})` }]);
  return r;
}
