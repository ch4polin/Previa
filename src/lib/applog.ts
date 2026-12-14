import { exec, queryAll, queryFirst } from "@/lib/db";

// Registro (digital) do app: tudo que o cliente e o servidor fazem, para auditoria no painel /config → Logs.
export type LogLevel = "info" | "warn" | "error";
export type LogEvent = { level?: LogLevel; source?: "client" | "server"; kind: string; path?: string; message?: string; detail?: string; session?: string; ms?: number; ts?: string };
export type LogRow = { id: number; ts: string; level: LogLevel; source: string; kind: string; path: string | null; message: string | null; detail: string | null; session: string | null; ms: number | null };

const cut = (v: unknown, n: number) => (v == null ? null : String(v).slice(0, n));
// Nunca grava segredos: remove valores de campos sensíveis de textos JSON/URL.
const scrub = (v: string | null) =>
  v == null ? null : v.replace(/("(?:password|senha|token|secret|client_secret|api_?key|key)"\s*:\s*|\b(?:password|senha|token|secret|client_secret|api_?key|key)\s*=\s*)"?[^",&\s}]+"?/gi, "$1\"***\"");

export async function writeLogs(events: LogEvent[]): Promise<number> {
  let n = 0;
  for (const e of events) {
    try {
      await exec(
        "INSERT INTO app_logs (ts, level, source, kind, path, message, detail, session, ms) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
        e.ts && !Number.isNaN(Date.parse(e.ts)) ? new Date(e.ts).toISOString() : new Date().toISOString(),
        e.level === "error" || e.level === "warn" ? e.level : "info",
        e.source === "server" ? "server" : "client",
        cut(e.kind, 40) || "event",
        cut(e.path, 200),
        scrub(cut(e.message, 500)),
        scrub(cut(e.detail, 2000)),
        cut(e.session, 64),
        Number.isFinite(e.ms) ? Math.round(e.ms as number) : null
      );
      n++;
    } catch {
      /* log nunca derruba o app */
    }
  }
  return n; // permanente: nada é apagado automaticamente
}

/** Atalho para o servidor registrar eventos (best-effort). */
export const serverLog = (e: Omit<LogEvent, "source">) => writeLogs([{ ...e, source: "server" }]);

export async function listLogs(opts: { limit?: number; level?: string; kind?: string; q?: string; after?: number } = {}): Promise<LogRow[]> {
  const where: string[] = [];
  const args: unknown[] = [];
  if (opts.level) { where.push("level = ?"); args.push(opts.level); }
  if (opts.kind) { where.push("kind = ?"); args.push(opts.kind); }
  if (opts.after) { where.push("id > ?"); args.push(opts.after); }
  if (opts.q) { where.push("(message LIKE ? OR path LIKE ? OR detail LIKE ?)"); args.push(`%${opts.q}%`, `%${opts.q}%`, `%${opts.q}%`); }
  return queryAll<LogRow>(`SELECT * FROM app_logs ${where.length ? "WHERE " + where.join(" AND ") : ""} ORDER BY id DESC LIMIT ?`, ...args, Math.min(opts.limit || 200, 2000));
}

/** Limpeza manual (só pelo ADM): zera logs, auditorias e testes salvos para começar um novo ciclo limpo. */
export async function clearLogs(): Promise<void> {
  await exec("DELETE FROM app_logs");
  await exec("DELETE FROM app_reports");
  await exec("DELETE FROM app_kv WHERE k = 'selftest_last'");
}

// Relatórios permanentes (auditoria e "Testar sistema"): sobrevivem a recarga, troca de aparelho e novo deploy.
export type ReportKind = "audit" | "selftest";
export type ReportRow = { id: number; kind: ReportKind; ref: string; at: string; title: string | null; data: unknown };

export async function saveReport(kind: ReportKind, ref: string, title: string, data: unknown): Promise<void> {
  try {
    await exec(
      "INSERT INTO app_reports (kind, ref, at, title, data) VALUES (?, ?, ?, ?, ?) ON CONFLICT(kind, ref) DO UPDATE SET at = excluded.at, title = excluded.title, data = excluded.data",
      kind, ref, new Date().toISOString(), title.slice(0, 200), JSON.stringify(data)
    );
  } catch {
    /* relatório nunca derruba o app */
  }
}

export async function listReports(kind: ReportKind, limit = 1): Promise<ReportRow[]> {
  const rows = await queryAll<{ id: number; kind: ReportKind; ref: string; at: string; title: string | null; data: string }>(
    "SELECT * FROM app_reports WHERE kind = ? ORDER BY id DESC LIMIT ?", kind, Math.min(Math.max(limit, 1), 50)
  ).catch(() => []);
  return rows.map((r) => ({ ...r, data: (() => { try { return JSON.parse(r.data); } catch { return null; } })() }));
}

// ───────────── Auditoria ─────────────
export type Finding = { sev: "critico" | "aviso" | "info"; area: string; title: string; detail: string; fix?: string };
export type Audit = {
  score: number;
  grade: string;
  at: string;
  findings: Finding[];
  checks: { name: string; ok: boolean; note: string }[];
  counts: Record<string, number>;
  endpoints: { path: string; calls: number; errors: number; avg_ms: number }[];
  deadButtons: { label: string; path: string; n: number }[];
  topErrors: { message: string; n: number; path: string | null }[];
  apiErrors: { ts: string; path: string; message: string; detail: string | null; ms: number | null }[];
  app: { version: string; models: string[] };
  tech: Tech;
};

export type Tech = {
  latency: { path: string; calls: number; p50: number; p95: number; p99: number; max: number }[];
  statusMix: { path: string; status: string; n: number }[];
  hourly: { hour: string; events: number; errors: number }[];
  sessionsWorst: { session: string; errors: number; events: number; last: string }[];
  failedResources: { url: string; n: number }[];
  slowDb: { sql: string; n: number; max_ms: number }[];
  vitals: { path: string; n: number; lcp_p75: number; cls_max: number }[];
  devices: { label: string; n: number }[];
  network: { label: string; n: number }[];
  probes: { name: string; ok: boolean; ms: number; note: string }[];
  errorContext: { error: LogRow; before: LogRow[] }[];
};

const TABLES = ["site_settings", "landing_buttons", "access_ips", "payments", "plans", "content_categories", "media_contents", "user_profiles", "media_likes", "media_comments", "media_views", "media_reports", "forum_posts", "dm_messages", "chat_messages", "social_posts", "notifications", "agents", "personalities", "gemini_slots", "app_logs"];

const HUNG = "NOT (message LIKE '%falha de rede' AND COALESCE(ms,0) > 30000)";

const num = async (sql: string, ...a: unknown[]) => Number((await queryFirst<{ n: number }>(sql, ...a).catch(() => null))?.n ?? -1);

export async function runAudit(): Promise<Audit> {
  const findings: Finding[] = [];
  const checks: Audit["checks"] = [];
  const counts: Record<string, number> = {};
  const add = (f: Finding) => findings.push(f);
  const check = (name: string, ok: boolean, note: string) => checks.push({ name, ok, note });

  // 1) Tabelas e contagens
  for (const t of TABLES) {
    const n = await num(`SELECT COUNT(*) AS n FROM ${t}`);
    counts[t] = n;
    if (n < 0) add({ sev: "critico", area: "Banco", title: `Tabela ${t} inacessível`, detail: "A consulta falhou.", fix: "Abra qualquer página do app para recriar o esquema (D1) e confira o binding DB." });
  }
  check("Banco D1", Object.values(counts).every((v) => v >= 0), `${Object.values(counts).filter((v) => v >= 0).length}/${TABLES.length} tabelas lidas`);

  // 2) Cruzamentos de integridade
  const cross: [string, string, string, string][] = [
    ["Comentários órfãos", "SELECT COUNT(*) AS n FROM media_comments c WHERE c.media_id NOT LIKE 'sb:%' AND NOT EXISTS (SELECT 1 FROM media_contents m WHERE m.id = c.media_id)", "Comentários apontam para mídia que não existe mais.", "Apague os comentários órfãos."],
    ["Curtidas órfãs", "SELECT COUNT(*) AS n FROM media_likes l WHERE l.media_id NOT LIKE 'sb:%' AND NOT EXISTS (SELECT 1 FROM media_contents m WHERE m.id = l.media_id)", "Curtidas apontam para mídia removida.", "Limpeza de curtidas órfãs."],
    ["Mídia sem categoria", "SELECT COUNT(*) AS n FROM media_contents m WHERE m.category_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM content_categories c WHERE c.id = m.category_id)", "Mídias ligadas a categoria inexistente ficam invisíveis em filtros.", "Reatribua a categoria em Mídias."],
    ["Perfis sem acesso", "SELECT COUNT(*) AS n FROM user_profiles p WHERE NOT EXISTS (SELECT 1 FROM access_ips a WHERE a.session_id = p.session_id)", "Usuário com perfil mas sem registro de acesso/token.", "Recrie o acesso pelo painel Usuários."],
    ["Pagamento pago sem acesso", "SELECT COUNT(*) AS n FROM payments y WHERE y.status = 'paid' AND NOT EXISTS (SELECT 1 FROM access_ips a WHERE a.ip_hash = y.ip_hash)", "Pagamento confirmado sem acesso liberado — cliente pagou e não recebeu.", "Libere o plano manualmente e verifique o webhook SyncPay."],
    ["Vínculos IA órfãos", "SELECT COUNT(*) AS n FROM agent_accounts l WHERE NOT EXISTS (SELECT 1 FROM agents a WHERE a.id = l.agent_id) OR NOT EXISTS (SELECT 1 FROM user_profiles p WHERE p.session_id = l.session_id)", "Conta vinculada a IA/conta que não existe mais.", "Solte o vínculo em Agentes → Contas System."],
    ["Contas System sem nome_key", "SELECT COUNT(*) AS n FROM user_profiles WHERE source = 'system' AND name_key IS NULL", "Contas System invisíveis para DM e comunidade.", "Abra o app uma vez: a migração preenche a chave."],
    ["Usuários presos em ausente", "SELECT COUNT(*) AS n FROM user_profiles WHERE away = 1 AND last_seen > ?", "Perfis marcados como ausentes com sinal recente.", "Normal se a aba estiver oculta."],
  ];
  const since5 = new Date(Date.now() - 5 * 60000).toISOString();
  for (const [name, sql, detail, fix] of cross) {
    const n = await num(sql, ...(sql.includes("?") ? [since5] : []));
    counts["x:" + name] = n;
    const ok = n <= 0 || name === "Usuários presos em ausente"; // ausente com sinal recente é normal (aba oculta)
    check(name, ok, n <= 0 ? "ok" : `${n} registro(s)`);
    if (n > 0 && name !== "Usuários presos em ausente") add({ sev: "aviso", area: "Integridade", title: `${name}: ${n}`, detail, fix });
  }

  // 3) Configuração
  const sb = await queryFirst<{ url: string; bucket: string | null }>("SELECT url, bucket FROM supabase_config LIMIT 1").catch(() => null);
  check("Supabase conectado", !!sb, sb ? sb.url : "não configurado");
  if (!sb) add({ sev: "aviso", area: "Config", title: "Supabase não conectado", detail: "Sem Supabase, buckets e carimbos não funcionam.", fix: "Config → Conexão API." });
  const { STAMPS, allStamps } = await import("@/lib/stamps");
  const cur = await allStamps();
  let live: string[] | null = null;
  if (sb) {
    try {
      const { getSbConfig, listBuckets } = await import("@/lib/supabase");
      const cfg = await getSbConfig();
      if (cfg) live = (await listBuckets(cfg)).filter((x) => x.public).map((x) => x.name);
    } catch {
      /* sem acesso ao Supabase agora */
    }
  }
  for (const s of STAMPS) {
    const v = cur[s.id];
    counts["carimbo:" + s.label] = v ? 1 : 0;
    const gone = !!v && !!live && !live.includes(v);
    check(`Carimbo ${s.label}`, !!v && !gone, !v ? "sem bucket configurado no Supabase Storage" : gone ? `${v}: bucket sumiu ou não é público` : v);
    if (!v) add({ sev: "aviso", area: "Carimbos", title: `Carimbo ${s.label} ausente`, detail: `${s.what} não tem bucket configurado no Supabase Storage.`, fix: "Config → Mídias e categorias → Carimbos." });
    if (gone) add({ sev: "critico", area: "Carimbos", title: `Carimbo ${s.label} aponta para bucket inexistente/privado (${v})`, detail: "Uploads desse tipo vão falhar.", fix: "Escolha outro bucket público em Carimbos e rode Testar." });
  }
  const used = STAMPS.map((s) => cur[s.id]).filter(Boolean);
  if (new Set(used).size < used.length) add({ sev: "info", area: "Carimbos", title: "Dois carimbos usam o mesmo bucket", detail: "Funciona (pastas separadas), mas dificulta a organização.", fix: "Opcional: um bucket por carimbo." });
  const gw = await queryFirst("SELECT 1 AS x FROM gateway_config LIMIT 1").catch(() => null);
  check("Gateway SyncPay", !!gw, gw ? "configurado" : "não configurado");
  if (!gw) add({ sev: "aviso", area: "Config", title: "Gateway de pagamento não configurado", detail: "Planos não podem ser vendidos.", fix: "Config → Gateway e planos." });
  const plans = await num("SELECT COUNT(*) AS n FROM plans WHERE is_active = 1");
  check("Planos ativos", plans > 0, `${plans}`);
  if (plans === 0) add({ sev: "critico", area: "Config", title: "Nenhum plano ativo", detail: "Visitantes não conseguem comprar.", fix: "Ative um plano em Gateway e planos." });

  // 4) IA
  const { GEMINI_MODELS } = await import("@/lib/ai-models");
  const badAgents = await queryAll<{ name: string; model: string }>(`SELECT name, model FROM agents WHERE model NOT IN (${GEMINI_MODELS.map(() => "?").join(",")})`, ...GEMINI_MODELS).catch(() => []);
  check("Agentes com modelo autorizado", badAgents.length === 0, badAgents.length ? `${badAgents.length} fora da lista` : "ok");
  if (badAgents.length) add({ sev: "aviso", area: "IA", title: `${badAgents.length} agente(s) com modelo desligado/desconhecido`, detail: badAgents.slice(0, 5).map((a) => `${a.name}: ${a.model}`).join("; "), fix: "O app usa gemini-3.5-flash-lite como reserva; atualize o modelo do agente." });
  const slotsBad = await num("SELECT COUNT(*) AS n FROM gemini_slots WHERE status = 'invalid'");
  const slotsAll = await num("SELECT COUNT(*) AS n FROM gemini_slots");
  check("Chaves Gemini", slotsAll > 0 && slotsBad === 0, `${slotsAll - Math.max(slotsBad, 0)}/${slotsAll} válidas`);
  if (slotsBad > 0) add({ sev: "aviso", area: "IA", title: `${slotsBad} chave(s) Gemini inválida(s)`, detail: "Chaves marcadas como inválidas não respondem.", fix: "Config → Keys e suporte → revalidar/remover." });
  if (slotsAll === 0) add({ sev: "info", area: "IA", title: "Nenhuma chave Gemini testada", detail: "Suporte por IA pode estar sem chave.", fix: "Config → Keys e suporte." });

  // 5) Sinais do cliente (últimas 24h)
  const day = new Date(Date.now() - 86400000).toISOString();
  const eps = await queryAll<{ path: string; calls: number; errors: number; avg_ms: number }>(
    "SELECT path, COUNT(*) AS calls, SUM(CASE WHEN level = 'error' AND NOT (message LIKE '%falha de rede' AND COALESCE(ms,0) > 30000) THEN 1 ELSE 0 END) AS errors, CAST(AVG(CASE WHEN COALESCE(ms,0) < 60000 THEN ms END) AS INTEGER) AS avg_ms FROM app_logs WHERE kind = 'fetch' AND ts > ? GROUP BY path ORDER BY errors DESC, calls DESC LIMIT 40", day).catch(() => []);
  const dead = await queryAll<{ label: string; path: string; n: number }>(
    "SELECT message AS label, path, COUNT(*) AS n FROM app_logs WHERE kind = 'dead-click' AND ts > ? GROUP BY message, path ORDER BY n DESC LIMIT 20", day).catch(() => []);
  const apiErrors = await queryAll<{ ts: string; path: string; message: string; detail: string | null; ms: number | null }>(
    "SELECT ts, path, message, detail, ms FROM app_logs WHERE kind = 'fetch' AND level = 'error' AND "+HUNG+" AND ts > ? ORDER BY ts DESC LIMIT 15", day).catch(() => []);
  const topErrors = await queryAll<{ message: string; n: number; path: string | null }>(
    "SELECT message, COUNT(*) AS n, MAX(path) AS path FROM app_logs WHERE level = 'error' AND kind NOT IN ('fetch','audit','selftest') AND ts > ? GROUP BY message ORDER BY n DESC LIMIT 15", day).catch(() => []);
  counts["logs:24h"] = await num("SELECT COUNT(*) AS n FROM app_logs WHERE ts > ?", day);
  counts["erros:24h"] = await num("SELECT COUNT(*) AS n FROM app_logs WHERE level = 'error' AND kind NOT IN ('audit','selftest') AND NOT (message LIKE '%falha de rede' AND COALESCE(ms,0) > 30000) AND ts > ?", day);
  for (const e of eps.filter((x) => x.errors > 0)) {
    const rate = e.errors / Math.max(1, e.calls);
    add({ sev: rate > 0.5 && e.errors >= 3 ? "critico" : "aviso", area: "API", title: `${e.path}: ${e.errors} erro(s) em ${e.calls} chamada(s)`, detail: `Tempo médio ${e.avg_ms ?? "?"} ms.`, fix: "Veja os detalhes no log (filtro erro + texto do endpoint)." });
  }
  const slow = eps.filter((e) => (e.avg_ms || 0) > 3000 && e.calls >= 3);
  for (const e of slow) add({ sev: "aviso", area: "Desempenho", title: `${e.path} lento (${e.avg_ms} ms)`, detail: "Média acima de 3 s.", fix: "Revise consultas/integrações desse endpoint." });
  for (const d of dead) add({ sev: d.n >= 3 ? "critico" : "aviso", area: "Botões", title: `Botão sem efeito: "${d.label}" (${d.n}x)`, detail: `Em ${d.path}: clique sem mudança na tela, sem requisição e sem mensagem.`, fix: "Verifique o onClick/estado desse botão." });
  for (const t of topErrors.slice(0, 8)) add({ sev: t.n >= 5 ? "critico" : "aviso", area: "Script", title: `${t.message.slice(0, 90)} (${t.n}x)`, detail: `Local: ${t.path || "?"}`, fix: "Corrija a exceção no componente indicado." });
  check("API sem erros (24h)", eps.every((e) => e.errors === 0), `${eps.reduce((a, e) => a + e.errors, 0)} erro(s)`);
  check("Botões respondendo (24h)", dead.length === 0, `${dead.length} sem efeito`);
  if (counts["logs:24h"] === 0) add({ sev: "info", area: "Logs", title: "Sem telemetria do cliente nas últimas 24h", detail: "Ninguém usou o app ou o coletor não está ativo.", fix: "Abra o app em outra aba e volte aqui." });

  // 6) Sondas ao vivo (tempo real): D1, Supabase, foto da landing
  const probes: Tech["probes"] = [];
  const probe = async (name: string, fn: () => Promise<string>) => {
    const t0 = Date.now();
    try {
      const note = await fn();
      probes.push({ name, ok: true, ms: Date.now() - t0, note });
    } catch (e) {
      probes.push({ name, ok: false, ms: Date.now() - t0, note: e instanceof Error ? e.message : String(e) });
    }
  };
  await probe("D1 SELECT 1", async () => { await queryFirst("SELECT 1 AS x"); return "ok"; });
  await probe("D1 escrita (app_kv)", async () => { await exec("INSERT INTO app_kv (k, v) VALUES ('_probe', ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v", String(Date.now())); return "ok"; });
  if (sb) await probe("Supabase listar buckets", async () => {
    const { getSbConfig, listBuckets } = await import("@/lib/supabase");
    const cfg = await getSbConfig();
    if (!cfg) throw new Error("sem configuração");
    return `${(await listBuckets(cfg)).length} bucket(s)`;
  });
  const photoRow = await queryFirst<{ profile_photo_url: string | null; profile_name: string }>("SELECT profile_photo_url, profile_name FROM site_settings LIMIT 1").catch(() => null);
  if (photoRow?.profile_photo_url) {
    const u = photoRow.profile_photo_url;
    await probe("Foto da landing (URL salva)", async () => {
      if (u.startsWith("/")) return "arquivo local/servidor";
      const r = await fetch(u, { method: "HEAD" }).catch((e) => { throw new Error("rede: " + (e as Error).message); });
      if (!r.ok) throw new Error(`HTTP ${r.status} — bucket privado, arquivo apagado ou URL errada`);
      const ct = r.headers.get("content-type") || "";
      if (!ct.startsWith("image/")) throw new Error(`tipo inesperado: ${ct || "vazio"}`);
      return `${r.status} ${ct}`;
    });
    if (probes[probes.length - 1] && !probes[probes.length - 1].ok) add({ sev: "critico", area: "Landing", title: "Foto da landing não carrega pela URL pública", detail: probes[probes.length - 1].note, fix: "Config → Mídias e categorias → deixe o bucket Landing público ou envie a foto de novo (a landing já a serve pelo servidor)." });
  } else add({ sev: "info", area: "Landing", title: "Landing sem foto de perfil", detail: "Mostrará apenas a inicial do título.", fix: "Config → Landing → Foto." });
  for (const p of probes) check(`Sonda: ${p.name}`, p.ok, `${p.ms} ms · ${p.note}`);
  for (const p of probes.filter((x) => x.ok && x.ms > 1500)) add({ sev: "aviso", area: "Desempenho", title: `Sonda lenta: ${p.name} (${p.ms} ms)`, detail: "Latência alta agora, em tempo real.", fix: "Verifique região do D1/Supabase e carga do Worker." });

  // 7) Cruzamentos extras de dados
  const extra: [string, string, string, string, "aviso" | "info"][] = [
    ["Pagamentos pendentes há +1h", "SELECT COUNT(*) AS n FROM payments WHERE status = 'pending' AND created_at < datetime('now','-1 hour')", "Cobranças geradas e não pagas/expiradas.", "Confira o webhook SyncPay e expire as antigas.", "info"],
    ["Mídias sem URL", "SELECT COUNT(*) AS n FROM media_contents WHERE file_url IS NULL OR file_url = ''", "Mídia cadastrada sem arquivo.", "Edite ou apague em Mídias.", "aviso"],
    ["Mais de uma linha em site_settings", "SELECT CASE WHEN COUNT(*) > 1 THEN COUNT(*) ELSE 0 END AS n FROM site_settings", "Duas linhas de configuração: o editor e a landing podem ler linhas diferentes (causa clássica de 'salvei e não mudou').", "Mantenha só a linha mais recente.", "aviso"],
    ["Botão PRÉVIAS ausente", "SELECT CASE WHEN COUNT(*) = 0 THEN 1 ELSE 0 END AS n FROM landing_buttons WHERE is_special = 1", "A landing não tem botão principal.", "Recrie em Config → Landing.", "aviso"],
    ["Notificações sem perfil", "SELECT COUNT(*) AS n FROM notifications n WHERE NOT EXISTS (SELECT 1 FROM user_profiles p WHERE p.session_id = n.to_session)", "Notificações de usuário que não existe mais.", "Limpeza opcional.", "info"],
  ];
  for (const [name, sql, detail, fix, sev] of extra) {
    const n = await num(sql);
    counts["x:" + name] = n;
    check(name, n <= 0, n <= 0 ? "ok" : `${n}`);
    if (n > 0) add({ sev, area: "Integridade", title: `${name}: ${n}`, detail, fix });
  }

  // 8) Telemetria técnica: percentis, status, horas, sessões, recursos, DB, vitals, aparelhos
  const raw = await queryAll<LogRow>("SELECT * FROM app_logs WHERE ts > ? ORDER BY id DESC LIMIT 6000", day).catch(() => [] as LogRow[]);
  const pct = (arr: number[], p: number) => (arr.length ? arr[Math.min(arr.length - 1, Math.floor((p / 100) * arr.length))] : 0);
  const byPath = new Map<string, number[]>();
  const statusMap = new Map<string, number>();
  const hourMap = new Map<string, { events: number; errors: number }>();
  const sessMap = new Map<string, { errors: number; events: number; last: string }>();
  const resMap = new Map<string, number>();
  const dbMap = new Map<string, { n: number; max: number }>();
  const vit = new Map<string, { lcp: number[]; cls: number }>();
  const dev = new Map<string, number>();
  const net = new Map<string, number>();
  for (const r of raw) {
    const h = r.ts.slice(0, 13) + "h";
    const hv = hourMap.get(h) || { events: 0, errors: 0 };
    hv.events++; if (r.level === "error") hv.errors++;
    hourMap.set(h, hv);
    if (r.session) {
      const sv = sessMap.get(r.session) || { errors: 0, events: 0, last: r.ts };
      sv.events++; if (r.level === "error") sv.errors++;
      if (r.ts > sv.last) sv.last = r.ts;
      sessMap.set(r.session, sv);
    }
    if (r.kind === "fetch" && r.path && r.ms != null && r.ms < 60000) {
      (byPath.get(r.path) || byPath.set(r.path, []).get(r.path)!).push(r.ms);
      const st = (r.message || "").split(" ")[1] || "?";
      const k = `${r.path} ${st}`;
      statusMap.set(k, (statusMap.get(k) || 0) + 1);
    }
    if (r.kind === "resource" && r.detail) resMap.set(r.detail.slice(0, 160), (resMap.get(r.detail.slice(0, 160)) || 0) + 1);
    if (r.kind === "db") {
      const k = (r.detail || "").slice(0, 120);
      const v = dbMap.get(k) || { n: 0, max: 0 };
      v.n++; v.max = Math.max(v.max, r.ms || 0);
      dbMap.set(k, v);
    }
    if (r.kind === "perf" && r.message?.startsWith("vitals")) {
      const lcp = Number(/lcp=(\d+)/.exec(r.message)?.[1] || 0);
      const cls = Number(/cls=([\d.]+)/.exec(r.message)?.[1] || 0);
      const v = vit.get(r.path || "?") || { lcp: [], cls: 0 };
      if (lcp) v.lcp.push(lcp);
      v.cls = Math.max(v.cls, cls);
      vit.set(r.path || "?", v);
    }
    if (r.kind === "env" && r.detail) {
      const ua = r.detail;
      const os = /Android/i.test(ua) ? "Android" : /iPhone|iPad|iOS/i.test(ua) ? "iOS" : /Windows/i.test(ua) ? "Windows" : /Mac OS/i.test(ua) ? "macOS" : /Linux/i.test(ua) ? "Linux" : "outro";
      const br = /Brave/i.test(ua) ? "Brave" : /Edg\//.test(ua) ? "Edge" : /OPR\//.test(ua) ? "Opera" : /Firefox/i.test(ua) ? "Firefox" : /Chrome/i.test(ua) ? "Chrome" : /Safari/i.test(ua) ? "Safari" : "outro";
      const l = `${os} · ${br}`;
      dev.set(l, (dev.get(l) || 0) + 1);
      const nt = /· (\S+) rtt=/.exec(r.message || "")?.[1] || "rede?";
      net.set(nt, (net.get(nt) || 0) + 1);
    }
  }
  const tech: Tech = {
    latency: [...byPath.entries()].filter(([, v]) => v.length >= 3).map(([path, v]) => { v.sort((a, b) => a - b); return { path, calls: v.length, p50: pct(v, 50), p95: pct(v, 95), p99: pct(v, 99), max: v[v.length - 1] }; }).sort((a, b) => b.p95 - a.p95).slice(0, 25),
    statusMix: [...statusMap.entries()].map(([k, n]) => { const i = k.lastIndexOf(" "); return { path: k.slice(0, i), status: k.slice(i + 1), n }; }).filter((x) => !/^2\d\d$/.test(x.status)).sort((a, b) => b.n - a.n).slice(0, 25),
    hourly: [...hourMap.entries()].map(([hour, v]) => ({ hour, ...v })).sort((a, b) => a.hour.localeCompare(b.hour)),
    sessionsWorst: [...sessMap.entries()].map(([session, v]) => ({ session, ...v })).filter((x) => x.errors > 0).sort((a, b) => b.errors - a.errors).slice(0, 10),
    failedResources: [...resMap.entries()].map(([url, n]) => ({ url, n })).sort((a, b) => b.n - a.n).slice(0, 15),
    slowDb: [...dbMap.entries()].map(([sql, v]) => ({ sql, n: v.n, max_ms: v.max })).sort((a, b) => b.max_ms - a.max_ms).slice(0, 15),
    vitals: [...vit.entries()].map(([path, v]) => { v.lcp.sort((a, b) => a - b); return { path, n: v.lcp.length, lcp_p75: pct(v.lcp, 75), cls_max: v.cls }; }),
    devices: [...dev.entries()].map(([label, n]) => ({ label, n })).sort((a, b) => b.n - a.n),
    network: [...net.entries()].map(([label, n]) => ({ label, n })).sort((a, b) => b.n - a.n),
    probes,
    errorContext: [],
  };
  // Contexto: os 6 eventos que antecederam cada um dos 8 erros mais recentes (mesma sessão, ou geral se anônimo)
  const errs = raw.filter((r) => r.level === "error" && !(r.message || "").endsWith("falha de rede")).slice(0, 8);
  for (const er of errs) {
    const before = await queryAll<LogRow>(er.session ? "SELECT * FROM app_logs WHERE id < ? AND session = ? ORDER BY id DESC LIMIT 6" : "SELECT * FROM app_logs WHERE id < ? ORDER BY id DESC LIMIT 6", ...(er.session ? [er.id, er.session] : [er.id])).catch(() => [] as LogRow[]);
    tech.errorContext.push({ error: er, before: before.reverse() });
  }
  // Achados derivados dos cruzamentos
  for (const r of tech.failedResources.filter((x) => x.n >= 2)) add({ sev: "aviso", area: "Recursos", title: `Recurso falhou ${r.n}x: ${r.url.slice(0, 90)}`, detail: "Imagem/script/estilo que o navegador não conseguiu carregar.", fix: "Abra a URL num navegador anônimo: 403/404 = bucket privado ou arquivo removido." });
  for (const v of tech.vitals.filter((x) => x.n >= 3 && x.lcp_p75 > 4000)) add({ sev: "aviso", area: "Desempenho", title: `LCP p75 alto em ${v.path}: ${v.lcp_p75} ms`, detail: "Conteúdo principal demora a aparecer para usuários reais.", fix: "Reduza imagens/dados bloqueantes dessa página." });
  for (const d of tech.slowDb.filter((x) => x.max_ms > 1500)) add({ sev: "aviso", area: "Banco", title: `Consulta D1 lenta (${d.max_ms} ms, ${d.n}x)`, detail: d.sql, fix: "Crie índice ou reduza o volume da consulta." });
  for (const l of tech.latency.filter((x) => x.p95 > 6000 && x.calls >= 5)) add({ sev: "aviso", area: "Desempenho", title: `p95 de ${l.path}: ${l.p95} ms (p50 ${l.p50})`, detail: "Cauda lenta: 1 em cada 20 chamadas passa disso.", fix: "Procure consulta/integração externa nessa rota." });

  const crit = findings.filter((f) => f.sev === "critico").length;
  const warn = findings.filter((f) => f.sev === "aviso").length;
  const score = Math.max(0, Math.round((10 - crit * 1.5 - warn * 0.4) * 10) / 10);
  const grade = score >= 9 ? "Excelente" : score >= 7.5 ? "Bom" : score >= 5 ? "Atenção" : "Crítico";
  return { score, grade, at: new Date().toISOString(), findings, checks, counts, endpoints: eps, deadButtons: dead, topErrors, apiErrors, app: { version: "3.0.1", models: [...GEMINI_MODELS] }, tech };
}

/** Relatório .md completo: digital/sombra do app (auditoria + mecânica cruzada + linha do tempo). */
export async function buildReport(): Promise<string> {
  const a = await runAudit();
  const recent = await listLogs({ limit: 1500 });
  const L: string[] = [];
  L.push(`# VIPFlix — Log avançado e auditoria`, ``, `Gerado em ${a.at} · versão ${a.app.version}`, ``, `## Nota: ${a.score.toFixed(1)}/10 — ${a.grade}`, ``);
  L.push(`## Achados (${a.findings.length})`, ``);
  if (!a.findings.length) L.push(`Nenhum problema encontrado.`, ``);
  for (const sev of ["critico", "aviso", "info"] as const) {
    for (const f of a.findings.filter((x) => x.sev === sev)) L.push(`- **[${sev.toUpperCase()}] ${f.area} — ${f.title}**  `, `  ${f.detail}${f.fix ? `  \n  _Correção:_ ${f.fix}` : ""}`);
  }
  L.push(``, `## Verificações`, ``, `| Verificação | Resultado | Nota |`, `|---|---|---|`);
  for (const c of a.checks) L.push(`| ${c.name} | ${c.ok ? "OK" : "FALHA"} | ${c.note.replace(/\|/g, "/")} |`);
  L.push(``, `## Mecânica cruzada — contagens`, ``, `| Item | Valor |`, `|---|---|`);
  for (const [k, v] of Object.entries(a.counts)) L.push(`| ${k} | ${v} |`);
  L.push(``, `## Endpoints (24h)`, ``, `| Endpoint | Chamadas | Erros | Média ms |`, `|---|---|---|---|`);
  for (const e of a.endpoints) L.push(`| ${e.path} | ${e.calls} | ${e.errors} | ${e.avg_ms ?? "-"} |`);
  L.push(``, `## Botões sem efeito (24h)`, ``);
  if (!a.deadButtons.length) L.push(`Nenhum.`);
  for (const d of a.deadButtons) L.push(`- "${d.label}" em ${d.path}: ${d.n}x`);
  L.push(``, `## Erros de script (24h)`, ``);
  if (!a.topErrors.length) L.push(`Nenhum.`);
  for (const e of a.topErrors) L.push(`- ${e.message} (${e.n}x) — ${e.path || "?"}`);
  L.push(``, `## Erros de API — detalhe (24h)`, ``);
  if (!a.apiErrors.length) L.push(`Nenhum.`);
  for (const e of a.apiErrors) L.push(`- ${e.ts} ${e.path} ${e.message}${e.ms ? ` (${e.ms} ms)` : ""}${e.detail ? ` — ${e.detail.replace(/\s+/g, " ").slice(0, 300)}` : ""}`);
  const t = a.tech;
  L.push(``, `## Sondas em tempo real`, ``, `| Sonda | Resultado | ms | Nota |`, `|---|---|---|---|`);
  for (const p of t.probes) L.push(`| ${p.name} | ${p.ok ? "OK" : "FALHA"} | ${p.ms} | ${p.note.replace(/\|/g, "/")} |`);
  L.push(``, `## Latência por endpoint (p50 / p95 / p99 / máx)`, ``, `| Endpoint | Chamadas | p50 | p95 | p99 | máx |`, `|---|---|---|---|---|---|`);
  for (const l of t.latency) L.push(`| ${l.path} | ${l.calls} | ${l.p50} | ${l.p95} | ${l.p99} | ${l.max} |`);
  L.push(``, `## Respostas não-2xx por rota`, ``);
  if (!t.statusMix.length) L.push(`Nenhuma.`);
  for (const x of t.statusMix) L.push(`- ${x.path} → ${x.status}: ${x.n}x`);
  L.push(``, `## Atividade por hora (UTC)`, ``, `| Hora | Eventos | Erros |`, `|---|---|---|`);
  for (const h of t.hourly) L.push(`| ${h.hour} | ${h.events} | ${h.errors} |`);
  L.push(``, `## Sessões com mais erros`, ``);
  if (!t.sessionsWorst.length) L.push(`Nenhuma.`);
  for (const x of t.sessionsWorst) L.push(`- ${x.session}: ${x.errors} erro(s) em ${x.events} evento(s), último ${x.last}`);
  L.push(``, `## Recursos que falharam (URL)`, ``);
  if (!t.failedResources.length) L.push(`Nenhum.`);
  for (const x of t.failedResources) L.push(`- ${x.n}x ${x.url}`);
  L.push(``, `## Consultas D1 lentas/falhas`, ``);
  if (!t.slowDb.length) L.push(`Nenhuma.`);
  for (const x of t.slowDb) L.push(`- ${x.max_ms} ms (${x.n}x) ${x.sql.replace(/\|/g, "/")}`);
  L.push(``, `## Web Vitals reais`, ``);
  if (!t.vitals.length) L.push(`Sem amostras ainda.`);
  for (const v of t.vitals) L.push(`- ${v.path}: LCP p75 ${v.lcp_p75} ms · CLS máx ${v.cls_max} (${v.n} amostras)`);
  L.push(``, `## Aparelhos e rede`, ``, t.devices.map((d) => `- ${d.label}: ${d.n}`).join("\n") || "Sem dados.", ``, t.network.map((d) => `- rede ${d.label}: ${d.n}`).join("\n"));
  L.push(``, `## Contexto dos erros (o que aconteceu antes)`, ``);
  if (!t.errorContext.length) L.push(`Nenhum erro recente.`);
  for (const c of t.errorContext) {
    L.push(`### ${c.error.ts} — ${c.error.kind} ${c.error.path || ""} — ${(c.error.message || "").slice(0, 160)}`);
    if (c.error.detail) L.push("```", c.error.detail.slice(0, 700), "```");
    for (const b of c.before) L.push(`- antes: ${b.ts.slice(11, 23)} ${b.level} ${b.kind} ${b.path || ""} ${(b.message || "").slice(0, 100)}${b.ms != null ? ` ${b.ms}ms` : ""}`);
    L.push(``);
  }
  // Último "Testar sistema": todas as falhas e avisos, com a etapa e o motivo
  const st = await queryAll<{ level: string; message: string | null; detail: string | null }>("SELECT level, message, detail FROM app_logs WHERE kind = 'selftest' AND level IN ('error','warn') ORDER BY id DESC LIMIT 80").catch(() => []);
  const last = await queryFirst<{ v: string }>("SELECT v FROM app_kv WHERE k = 'selftest_last'").catch(() => null);
  L.push(``, `## Testar sistema (último teste)`, ``, last ? `Resumo: ${last.v}` : `Nenhum teste completo executado ainda.`, ``);
  for (const x of st) L.push(`- [${x.level}] ${x.message || ""}${x.detail ? ` — ${x.detail.slice(0, 300)}` : ""}`);
  L.push(``, `## Modelos Gemini autorizados`, ``, a.app.models.map((m) => `- ${m}`).join("\n"));
  L.push(``, `## Linha do tempo (últimos ${recent.length} eventos, mais recente primeiro)`, ``, `| Hora | Nível | Origem | Tipo | Sessão | Caminho | Mensagem | Detalhe | ms |`, `|---|---|---|---|---|---|---|---|---|`);
  for (const r of recent) L.push(`| ${r.ts} | ${r.level} | ${r.source} | ${r.kind} | ${r.session || ""} | ${(r.path || "").replace(/\|/g, "/")} | ${(r.message || "").replace(/[|\n]/g, " ").slice(0, 200)} | ${(r.detail || "").replace(/[|\n]/g, " ").slice(0, 160)} | ${r.ms ?? ""} |`);
  L.push(``, `_Segredos (senhas, tokens, chaves) nunca são gravados nos logs._`);
  return L.join("\n");
}
