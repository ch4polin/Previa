"use client";

import { useCallback, useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { brl } from "@/lib/plans";
import { HealthPanel } from "./panels";
import { RangeTabs, type Range, CategoryList, ActivityList } from "./notifications";

type N = Record<string, number>;
type Stats = {
  pay: N;
  usr: N;
  series: { d: string; revenue: number; pix: number; paid: number; visitors: number }[];
  byPlan: { plan_id: string; label: string | null; sales: number; revenue: number }[];
  topMedia: { id: string; title: string; views: number; completed: number; likes: number }[];
  recent: { payer_name: string | null; plan_id: string; amount: number; status: string; created_at: string; paid_at: string | null }[];
};

const box = "rounded-xl border border-white/10 bg-[#141414] p-4";
const pct = (a: number, b: number) => (b > 0 ? `${((a / b) * 100).toFixed(1).replace(".", ",")}%` : "0%");
const dm = (d: string) => d.slice(8, 10) + "/" + d.slice(5, 7);
const when = (s: string) => new Date(s.includes("T") ? s : s.replace(" ", "T") + "Z").toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

function Card({ label, value, sub, tone = "pink" }: { label: string; value: string | number; sub?: string; tone?: "pink" | "green" | "amber" | "sky" }) {
  const c = { pink: "text-pink-400", green: "text-green-400", amber: "text-amber-400", sky: "text-sky-400" }[tone];
  return (
    <div className={box}>
      <div className="text-[11px] text-zinc-500">{label}</div>
      <div className={`text-xl md:text-2xl font-bold mt-1 ${c}`}>{value}</div>
      {sub && <div className="text-[11px] text-zinc-500 mt-0.5">{sub}</div>}
    </div>
  );
}

function Bars({ data, pick, money }: { data: Stats["series"]; pick: (x: Stats["series"][number]) => number; money?: boolean }) {
  const max = Math.max(1, ...data.map(pick));
  return (
    <div className="flex items-end gap-1 h-32">
      {data.map((x) => {
        const v = pick(x);
        return (
          <div key={x.d} className="flex-1 min-w-0 flex flex-col items-center justify-end h-full gap-1" title={`${dm(x.d)}: ${money ? brl(v) : v}`}>
            <div className="w-full rounded-t bg-gradient-to-t from-pink-700 to-pink-400" style={{ height: `${Math.max(v > 0 ? 4 : 1, (v / max) * 100)}%`, opacity: v > 0 ? 1 : 0.25 }} />
            <span className="text-[9px] text-zinc-600">{x.d.slice(8, 10)}</span>
          </div>
        );
      })}
    </div>
  );
}

function Funnel({ tick }: { tick: number }) {
  const [range, setRange] = useState<Range>("today");
  const [f, setF] = useState<{ visits: number; leads: number; pix: number; paid: number; revenue: number } | null>(null);
  useEffect(() => {
    let live = true;
    setF(null);
    fetch(`/api/admin/notifications?range=${range}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => live && setF(j?.funnel || null))
      .catch(() => {});
    return () => { live = false; };
  }, [range, tick]);
  const steps: [string, number | undefined][] = [["Visitas", f?.visits], ["Leads", f?.leads], ["Pix gerados", f?.pix], ["Pagos", f?.paid]];
  const max = Math.max(1, f?.visits || 0, f?.leads || 0, f?.pix || 0);
  const w = steps.map(([, v]) => Math.max(18, ((v || 0) / max) * 100));
  return (
    <section className={`${box} space-y-3`}>
      <RangeTabs value={range} onChange={setRange} />
      <div>
        {steps.map(([label, v], k) => {
          const top = w[k], bottom = w[k + 1] ?? w[k] * 0.8;
          return (
            <div key={label} className="relative h-16 mb-0.5">
              <div className="absolute inset-0 bg-pink-600" style={{ opacity: 0.85 - k * 0.15, clipPath: `polygon(${50 - top / 2}% 0, ${50 + top / 2}% 0, ${50 + bottom / 2}% 100%, ${50 - bottom / 2}% 100%)` }} />
              <div className="relative h-full flex flex-col items-center justify-center [text-shadow:0_1px_3px_#000]">
                <b className="text-lg leading-none">{v ?? "—"}</b>
                <span className="text-[11px]">{label}</span>
              </div>
            </div>
          );
        })}
      </div>
      <div className="rounded-xl bg-green-500/10 ring-1 ring-green-500/25 py-2.5 text-center">
        <p className="text-[11px] text-zinc-400">Receita</p>
        <p className="text-xl font-bold text-green-400 leading-tight">{f ? brl(f.revenue) : "—"}</p>
      </div>
      {f && <p className="text-[11px] text-zinc-500 text-center">Visita → Lead {pct(f.leads, f.visits)} · Lead → Pix {pct(f.pix, f.leads)} · Pix → pago {pct(f.paid, f.pix)} · Lead → pago {pct(f.paid, f.leads)}</p>}
    </section>
  );
}

/** Limpar (vermelho, no fim de cada aba): apaga do banco leads, Pix gerados, pagos e visitas. */
function ClearButton({ onDone }: { onDone: () => void }) {
  const [busy, setBusy] = useState(false);
  const clear = async () => {
    if (!window.confirm("Apagar do banco TODOS os leads, Pix gerados, pagos e visitas? Visitas com acesso pago ou permanente não são apagadas, só somem da tela. Não dá para desfazer.")) return;
    setBusy(true);
    try {
      const r = await fetch("/api/admin/notifications", { method: "DELETE" });
      if (!r.ok) window.alert("Falha ao limpar o painel.");
    } catch {
      window.alert("Falha ao limpar o painel.");
    }
    setBusy(false);
    onDone();
  };
  return (
    <button onClick={clear} disabled={busy} className="w-full h-11 rounded-xl text-sm font-semibold bg-red-600 hover:bg-red-500 text-white disabled:opacity-50">
      {busy ? "Limpando…" : "Limpar"}
    </button>
  );
}

export function OverviewDashboard({ onGo }: { onGo: (id: string) => void }) {
  const [s, setS] = useState<Stats | null>(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<"panel" | "sales" | "content" | "health">("panel");
  const [chart, setChart] = useState<"revenue" | "visitors" | "pix">("revenue");
  const [tick, setTick] = useState(0);

  const load = useCallback(async () => {
    setBusy(true);
    setErr("");
    try {
      const r = await fetch("/api/admin/stats", { cache: "no-store" });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
      setS(j);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "falha ao carregar");
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (err) return <div className={`${box} text-xs text-red-300`}>Erro ao carregar o painel: {err}</div>;
  if (!s) return <div className={`${box} text-xs text-zinc-500`}>Carregando indicadores...</div>;

  const p = s.pay;
  const u = s.usr;
  const ticket = p.paid_total ? p.revenue_total / p.paid_total : 0;
  return (
    <div className="space-y-4">
      <nav className="flex gap-4 overflow-x-auto border-b border-white/10">
        {([["panel", "Painel"], ["sales", "Vendas"], ["content", "Conteúdo"], ["health", "Saúde"]] as const).map(([k, l]) => (
          <button key={k} onClick={() => setTab(k)} className={`pb-2 text-sm border-b-2 ${tab === k ? "border-pink-500 text-white" : "border-transparent text-zinc-500"}`}>{l}</button>
        ))}
      </nav>
      {tab === "panel" && <Funnel tick={tick} />}
      {tab === "panel" && <ActivityList onGo={onGo} />}
      {tab === "health" && <HealthPanel />}

      {tab === "sales" && <>
      <CategoryList kind="pix" title="Pix gerados" onGo={onGo} />
      <CategoryList kind="paid" title="Pix pagos" onGo={onGo} />
      <section className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Card label="Receita hoje" value={brl(p.revenue_today)} sub={`${p.paid_today} venda(s)`} tone="green" />
        <Card label="Receita 7 dias" value={brl(p.revenue_7d)} sub={`${p.paid_7d} vendas`} tone="green" />
        <Card label="Receita 30 dias" value={brl(p.revenue_30d)} tone="green" />
        <Card label="Receita total" value={brl(p.revenue_total)} sub={`ticket médio ${brl(ticket)}`} tone="green" />
        <Card label="Pix gerados" value={p.pix_total} sub={`${p.pix_today} hoje • ${p.pix_7d} em 7 dias`} />
        <Card label="Pix pagos" value={p.paid_total} sub={`${p.pending_total} pendentes`} />
        <Card label="Conversão Pix → pago" value={pct(p.paid_total, p.pix_total)} sub={`7 dias: ${pct(p.paid_7d, p.pix_7d)}`} tone="amber" />
        <Card label="Conversão visitante → comprador" value={pct(u.buyers, u.visitors_total)} sub={`${u.buyers} de ${u.visitors_total}`} tone="amber" />
        <Card label="Visitantes (total)" value={u.visitors_total} sub={`${u.visitors_today} hoje • ${u.visitors_7d} em 7 dias`} tone="sky" />
        <Card label="Acessos ativos agora" value={u.active_now} sub={`${u.permanent} permanentes`} tone="sky" />
        <Card label="Membros / VIP" value={`${u.members} / ${u.vips}`} tone="sky" />
        <Card label="Pix a receber" value={brl(p.pending_amount)} sub={`${p.pending_total} pendentes`} tone="amber" />
      </section>

      <section className={box}>
        <div className="flex items-center justify-between mb-3 gap-2">
          <h3 className="text-sm font-semibold">Últimos 14 dias</h3>
          <div className="flex gap-1.5">
            {([["revenue", "Receita"], ["pix", "Pix"], ["visitors", "Visitantes"]] as const).map(([k, l]) => (
              <button key={k} onClick={() => setChart(k)} className={`px-2.5 py-1 rounded-lg text-[11px] border ${chart === k ? "bg-pink-600/20 border-pink-500/30 text-pink-300" : "border-white/10 text-zinc-400"}`}>
                {l}
              </button>
            ))}
          </div>
        </div>
        <Bars data={s.series} money={chart === "revenue"} pick={(x) => (chart === "revenue" ? x.revenue : chart === "pix" ? x.pix : x.visitors)} />
      </section>

        <section className={`${box} space-y-2`}>
          <h3 className="text-sm font-semibold">Receita por plano</h3>
          {s.byPlan.length ? (
            s.byPlan.map((x) => (
              <div key={x.plan_id} className="flex justify-between text-xs">
                <span className="text-zinc-300">{x.label || x.plan_id}</span>
                <span className="text-zinc-400">{x.sales} venda(s) • <span className="text-green-400">{brl(x.revenue)}</span></span>
              </div>
            ))
          ) : (
            <p className="text-xs text-zinc-500">Nenhuma venda ainda.</p>
          )}
        </section>

      <section className={`${box} space-y-2`}>
        <h3 className="text-sm font-semibold">Últimos Pix</h3>
        {s.recent.length ? (
          s.recent.map((x, i) => (
            <div key={i} className="flex items-center justify-between gap-2 text-xs">
              <span className="truncate text-zinc-300">{x.payer_name || "—"} <span className="text-zinc-600">• {x.plan_id}</span></span>
              <span className="shrink-0 flex items-center gap-2">
                <span className="text-zinc-500">{when(x.created_at)}</span>
                <span className="font-medium">{brl(x.amount)}</span>
                <span className={x.status === "paid" ? "text-green-400" : "text-amber-400"}>{x.status === "paid" ? "pago" : "pendente"}</span>
              </span>
            </div>
          ))
        ) : (
          <p className="text-xs text-zinc-500">Nenhum Pix gerado ainda.</p>
        )}
      </section>
      </>}

      {tab === "content" && <div className="grid md:grid-cols-2 gap-4">
        <section className={`${box} space-y-2`}>
          <h3 className="text-sm font-semibold">Engajamento</h3>
          <div className="grid grid-cols-2 gap-2 text-xs">
            <div className="rounded-lg bg-black/30 p-2.5"><span className="text-zinc-500 block">Visualizações</span>{u.views}</div>
            <div className="rounded-lg bg-black/30 p-2.5"><span className="text-zinc-500 block">Vídeos completos</span>{u.completed}</div>
            <div className="rounded-lg bg-black/30 p-2.5"><span className="text-zinc-500 block">Curtidas</span>{u.likes}</div>
            <div className="rounded-lg bg-black/30 p-2.5"><span className="text-zinc-500 block">Comentários</span>{u.comments}</div>
            <div className="rounded-lg bg-black/30 p-2.5"><span className="text-zinc-500 block">Mídias ativas</span>{u.media_active}</div>
            <div className="rounded-lg bg-black/30 p-2.5"><span className="text-zinc-500 block">Categorias ativas</span>{u.categories_active}</div>
          </div>
        </section>

        <section className={`${box} space-y-2`}>
          <h3 className="text-sm font-semibold">Mídias mais vistas</h3>
          {s.topMedia.length ? (
            s.topMedia.map((m) => (
              <div key={m.id} className="flex justify-between gap-2 text-xs">
                <span className="truncate text-zinc-300">{m.title}</span>
                <span className="shrink-0 text-zinc-500">{m.views} views • {m.likes} ♥</span>
              </div>
            ))
          ) : (
            <p className="text-xs text-zinc-500">Sem mídias ainda.</p>
          )}
        </section>
      </div>}
      <ClearButton onDone={() => { setTick((t) => t + 1); void load(); }} />
    </div>
  );
}
