"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";

type Ev = { ts: string; level: "info" | "warn" | "error"; kind: string; path: string; message: string; detail?: string; ms?: number };

const queue: Ev[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;
let rawFetch: typeof fetch | null = null;
let installed = false;
let lastHiddenAt = 0; // última vez que a aba ficou oculta
let netCount = 0; // chamadas de rede (usado para saber se um clique "fez alguma coisa")
let lastSignal = 0; // última reação visível (toast, mídia, cópia, navegação)

const SKIP_OK = /^\/api\/(log|presence|admin\/logs|admin\/notifications)/;
const short = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + "…" : s);

function push(e: Omit<Ev, "ts" | "path"> & { path?: string }) {
  queue.push({ ts: new Date().toISOString(), path: e.path ?? location.pathname, ...e });
  if (queue.length > 500) queue.splice(0, queue.length - 500);
  if (!timer) timer = setTimeout(flush, 4000);
}

function flush(useBeacon = false) {
  timer = null;
  if (!queue.length) return;
  const events = queue.splice(0, 40);
  const body = JSON.stringify({ events });
  try {
    if (useBeacon && navigator.sendBeacon) {
      navigator.sendBeacon("/api/log", new Blob([body], { type: "application/json" }));
    } else {
      const back = () => { queue.unshift(...events); if (queue.length > 500) queue.length = 500; if (!timer) timer = setTimeout(flush, 8000); };
      (rawFetch || fetch)("/api/log", { method: "POST", headers: { "Content-Type": "application/json" }, body, keepalive: true }).then((r) => { if (!r.ok && r.status >= 500) back(); }).catch(back);
    }
  } catch {
    /* coletor nunca atrapalha o app */
  }
  if (queue.length) timer = setTimeout(flush, 1500);
}

function labelOf(el: Element): string {
  const a = el.getAttribute("aria-label") || el.getAttribute("title") || (el as HTMLElement).innerText || el.textContent || "";
  return short(a.replace(/\s+/g, " ").trim(), 40) || `<${el.tagName.toLowerCase()}>`;
}

function install() {
  if (installed) return;
  installed = true;
  rawFetch = window.fetch.bind(window);

  // 1) Todas as chamadas de API: método, rota, status, tempo. Erros guardam o texto devolvido.
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    let path = url;
    try { path = new URL(url, location.href).pathname; } catch { /* mantém */ }
    const method = (init?.method || (typeof input === "object" && "method" in input ? input.method : "GET") || "GET").toUpperCase();
    const own = /^\/api\/(log)$/.test(path);
    if (!own) netCount++;
    const t0 = performance.now();
    const w0 = Date.now();
    // Consultas de fundo (chat, presença, feed) não podem ficar penduradas: com o app em segundo plano o navegador as congela.
    const poll = /^\/api\/(chat|presence|social\/(posts|stories)|dm|community)$/.test(path) && (method === "GET" || path === "/api/presence");
    if (poll && !init?.signal && typeof AbortSignal !== "undefined" && "timeout" in AbortSignal) init = { ...init, signal: AbortSignal.timeout(20000) };
    try {
      const res = await rawFetch!(input, init);
      const ms = performance.now() - t0;
      if (!own) {
        if (!res.ok) {
          let detail = "";
          try { detail = short(await res.clone().text(), 300); } catch { /* sem corpo */ }
          push({ // Visitante sem acesso (401/402 nas rotas de sessão) é resposta esperada, não erro.
          level: (res.status === 401 && /^\/api\/(session\/validate|profile)$/.test(path)) || (res.status === 402 && path === "/api/feed") ? "info" : "error", kind: "fetch", path, message: `${method} ${res.status}`, detail, ms });
        } else if (!SKIP_OK.test(path)) {
          const size = res.headers.get("content-length");
          const cache = res.headers.get("cf-cache-status");
          const extra = [size ? `${size}B` : "", cache ? `cache:${cache}` : ""].filter(Boolean).join(" ");
          push({ level: ms > 3000 ? "warn" : "info", kind: "fetch", path, message: `${method} ${res.status}`, detail: ms > 3000 ? `lenta ${extra}`.trim() : extra || undefined, ms });
        }
      }
      return res;
    } catch (e) {
      const ms = performance.now() - t0;
      // Requisição congelada em segundo plano / cancelada por tempo não é erro do app: vira aviso.
      const bg = document.hidden || lastHiddenAt >= w0 - 1000 || ms > 30000 || (e as Error)?.name === "TimeoutError" || (e as Error)?.name === "AbortError";
      if (!own) push({ level: bg ? "warn" : "error", kind: "fetch", path, message: `${method} falha de rede`, detail: String((e as Error)?.message || e), ms });
      throw e;
    }
  };

  // 2) Erros de script, promessas rejeitadas e console.error
  window.addEventListener("error", (e) => {
    if (e.target && e.target !== window) {
      const t = e.target as HTMLElement & { src?: string; href?: string };
      const src = (t.src || t.href || "").replace(/([?&](?:token|key|apikey|sig|signature)=)[^&]+/gi, "$1***");
      push({ level: "warn", kind: "resource", message: `Falha ao carregar ${t.tagName?.toLowerCase()} ${short(src, 160)}`, detail: src });
    } else {
      push({ level: "error", kind: "error", message: short(e.message || "Erro de script", 200), detail: `${e.filename || ""}:${e.lineno || 0}:${e.colno || 0}\n${short(String(e.error?.stack || ""), 600)}` });
    }
  }, true);
  window.addEventListener("unhandledrejection", (e) => {
    const r = e.reason as Error | undefined;
    push({ level: "error", kind: "promise", message: short(String(r?.message || r || "Promessa rejeitada"), 200), detail: short(String(r?.stack || ""), 600) });
  });
  const ce = console.error.bind(console);
  console.error = (...a: unknown[]) => {
    push({ level: "error", kind: "console", message: short(a.map((x) => (x instanceof Error ? x.message : typeof x === "string" ? x : JSON.stringify(x))).join(" "), 300) });
    ce(...a);
  };

  // 3) Sinais de que um clique "teve efeito"
  const touch = () => { lastSignal = Date.now(); };
  window.addEventListener("vf-toast", touch);
  ["play", "pause", "volumechange", "seeked", "fullscreenchange", "popstate", "hashchange", "pagehide", "beforeunload", "copy"].forEach((n) => document.addEventListener(n, touch, true));
  try {
    const cb = navigator.clipboard;
    if (cb?.writeText) { const w = cb.writeText.bind(cb); cb.writeText = (t: string) => { touch(); return w(t); }; }
    const wo = window.open.bind(window);
    window.open = (...a: Parameters<typeof window.open>) => { touch(); return wo(...a); };
  } catch { /* navegador restringe */ }

  // Botões que abrem o seletor de arquivo (input.click() por código) também "têm efeito".
  document.addEventListener("click", (e) => { if ((e.target as HTMLInputElement | null)?.type === "file") touch(); }, true);

  let mutated = 0;
  new MutationObserver(() => { mutated = Date.now(); }).observe(document.documentElement, { subtree: true, childList: true, attributes: true, characterData: true });

  // 4) Cliques: registra e detecta botão morto (nada mudou na tela, nenhuma requisição, nenhuma mensagem)
  document.addEventListener("click", (ev) => {
    const el = (ev.target as Element | null)?.closest?.("button, a[href], [role=button], [role=tab], summary");
    if (!el) return;
    const label = labelOf(el);
    const disabled = (el as HTMLButtonElement).disabled || el.getAttribute("aria-disabled") === "true";
    push({ level: "info", kind: "click", message: label + (disabled ? " (desativado)" : "") });
    if (disabled) {
      try { navigator.vibrate?.(5); } catch { /* sem vibração */ }
      return;
    }
    try { if (matchMedia("(pointer: coarse)").matches) navigator.vibrate?.(8); } catch { /* sem vibração */ }
    const isLink = el.tagName === "A";
    const inLabelFile = !!el.closest("label")?.querySelector("input[type=file]");
    const type = (el as HTMLButtonElement).type;
    if (isLink || inLabelFile || type === "submit" || el.closest("form")) return; // abre página/arquivo/envia formulário
    const t0 = Date.now();
    const n0 = netCount;
    setTimeout(() => {
      const reacted = netCount !== n0 || mutated >= t0 || lastSignal >= t0;
      if (!reacted) {
        push({ level: "warn", kind: "dead-click", message: label, detail: short(el.outerHTML, 200) });
        window.dispatchEvent(new CustomEvent("vf-dead-click", { detail: label }));
      }
    }, 700);
  }, true);

  // 5) Ambiente do aparelho (uma vez por carregamento): ajuda a cruzar bug x navegador/rede/tela
  try {
    const n = navigator as Navigator & { connection?: { effectiveType?: string; rtt?: number; downlink?: number; saveData?: boolean }; deviceMemory?: number };
    const c = n.connection;
    push({
      level: "info",
      kind: "env",
      message: `${innerWidth}x${innerHeight}@${devicePixelRatio} · ${c?.effectiveType || "rede?"} rtt=${c?.rtt ?? "?"} down=${c?.downlink ?? "?"}${c?.saveData ? " saveData" : ""} · mem=${n.deviceMemory ?? "?"}GB cpu=${n.hardwareConcurrency ?? "?"}`,
      detail: `${n.userAgent} | lang=${n.language} | tz=${Intl.DateTimeFormat().resolvedOptions().timeZone} | standalone=${matchMedia("(display-mode: standalone)").matches} | online=${n.onLine} | referrer=${document.referrer ? new URL(document.referrer).origin : "-"}`,
    });
  } catch { /* sem dados do aparelho */ }
  window.addEventListener("online", () => push({ level: "info", kind: "network", message: "online" }));
  window.addEventListener("offline", () => push({ level: "warn", kind: "network", message: "offline" }));

  // 6) Desempenho real: navegação, LCP, CLS, tarefas longas (>150 ms) e memória
  try {
    const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
    window.addEventListener("load", () => setTimeout(() => {
      const n2 = (performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined) || nav;
      if (n2) push({ level: "info", kind: "perf", message: `navegação ttfb=${Math.round(n2.responseStart)} dcl=${Math.round(n2.domContentLoadedEventEnd)} load=${Math.round(n2.loadEventEnd)} tipo=${n2.type}`, ms: n2.loadEventEnd });
      const paint = performance.getEntriesByName("first-contentful-paint")[0];
      if (paint) push({ level: "info", kind: "perf", message: `fcp=${Math.round(paint.startTime)}`, ms: paint.startTime });
    }, 0));
    let lcp = 0;
    let cls = 0;
    new PerformanceObserver((l) => { const e = l.getEntries(); lcp = e[e.length - 1]?.startTime || lcp; }).observe({ type: "largest-contentful-paint", buffered: true });
    new PerformanceObserver((l) => { for (const e of l.getEntries() as (PerformanceEntry & { value: number; hadRecentInput: boolean })[]) if (!e.hadRecentInput) cls += e.value; }).observe({ type: "layout-shift", buffered: true });
    new PerformanceObserver((l) => { for (const e of l.getEntries()) if (e.duration > 150) push({ level: "warn", kind: "perf", message: `tarefa longa ${Math.round(e.duration)}ms`, ms: e.duration }); }).observe({ type: "longtask", buffered: false });
    const vitals = () => {
      const m = (performance as Performance & { memory?: { usedJSHeapSize: number; jsHeapSizeLimit: number } }).memory;
      push({ level: cls > 0.25 || lcp > 4000 ? "warn" : "info", kind: "perf", message: `vitals lcp=${Math.round(lcp)} cls=${cls.toFixed(3)}${m ? ` heap=${Math.round(m.usedJSHeapSize / 1048576)}MB/${Math.round(m.jsHeapSizeLimit / 1048576)}MB` : ""}`, ms: lcp });
    };
    document.addEventListener("visibilitychange", () => { if (document.hidden) vitals(); });
  } catch { /* navegador sem PerformanceObserver */ }

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) lastHiddenAt = Date.now();
    push({ level: "info", kind: "visibility", message: document.hidden ? "aba oculta" : "aba visível" });
    if (document.hidden) flush(true);
  });
  window.addEventListener("pagehide", () => flush(true));
}

/** "Digital" do app: coleta cliques, navegação, chamadas de API, erros e botões sem efeito para Config → Logs. */
export default function ClientLogger() {
  const path = usePathname();
  useEffect(() => { install(); }, []);
  useEffect(() => {
    lastSignal = Date.now();
    push({ level: "info", kind: "nav", message: path || "/" });
  }, [path]);
  return null;
}
