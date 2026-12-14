"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Bell, X } from "lucide-react";
import { brl } from "@/lib/plans";

export const RANGE_LABELS = [["today", "Hoje"], ["yesterday", "Ontem"], ["7d", "7 dias"], ["all", "Tudo"]] as const;
export type Range = (typeof RANGE_LABELS)[number][0];
type Item = { go: string; title: string; text: string; at: string; kind?: string };
const DOT: Record<string, string> = { visits: "bg-sky-400", leads: "bg-amber-400", pix: "bg-orange-400", paid: "bg-emerald-400" };
type Alerts = { chat_today: number; pending_total: number; pending_amount: number; free_pending: number };

export function alertList(a: Alerts | null | undefined): { text: string; go: string }[] {
  if (!a) return [];
  const l: { text: string; go: string }[] = [];
  if (a.free_pending > 0) l.push({ text: `${a.free_pending} pedido(s) de acesso grátis aguardando`, go: "checklist" });
  if (a.chat_today > 0) l.push({ text: `${a.chat_today} mensagem(ns) de chat hoje`, go: "chat" });
  if (a.pending_total > 0) l.push({ text: `${a.pending_total} Pix pendente(s) • ${brl(a.pending_amount)} a receber`, go: "gateway" });
  return l;
}

export function RangeTabs({ value, onChange }: { value: Range; onChange: (r: Range) => void }) {
  return (
    <div className="grid grid-cols-4 gap-1 rounded-xl bg-white/5 p-1">
      {RANGE_LABELS.map(([k, l]) => (
        <button key={k} onClick={() => onChange(k)} aria-pressed={value === k} className={`h-8 rounded-lg text-xs ${value === k ? "bg-pink-600 text-white" : "text-zinc-400"}`}>{l}</button>
      ))}
    </div>
  );
}

const time = (s: string) => new Date(s.replace(" ", "T") + "Z").getTime();
const SEEN = "vf-admin-seen";

const fetchData = async (r: Range): Promise<{ items: Item[]; alerts: Alerts | null }> => {
  const res = await fetch(`/api/admin/notifications?range=${r}`, { cache: "no-store" });
  if (!res.ok) throw new Error();
  const j = await res.json();
  return { items: j.items, alerts: j.alerts ?? null };
};

/** Busca a lista e atualiza sozinha (ao vivo) enquanto a aba está visível. */
function useLive(range: Range, on: boolean, tick = 0) {
  const [items, setItems] = useState<Item[] | null>(null);
  const [alerts, setAlerts] = useState<Alerts | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    if (!on) return;
    let live = true;
    setItems(null);
    const load = () => {
      if (document.hidden) return;
      fetchData(range)
        .then((x) => { if (live) { setItems(x.items); setAlerts(x.alerts); setError(false); } })
        .catch(() => live && setError(true));
    };
    load();
    const t = setInterval(load, 5000);
    return () => { live = false; clearInterval(t); };
  }, [range, on, tick]);
  return { items, alerts, error };
}

function Row({ i, onClick }: { i: Item; onClick: () => void }) {
  return (
    <button onClick={onClick} className="w-full text-left px-4 py-3 hover:bg-white/5">
      <span className="flex justify-between gap-2 text-xs"><b className="flex items-center gap-2 min-w-0">{i.kind && DOT[i.kind] && <span className={`w-2 h-2 rounded-full shrink-0 ${DOT[i.kind]}`} />}<span className="truncate">{i.title}</span></b><time className="text-zinc-500">{new Date(time(i.at)).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })}</time></span>
      <span className="block truncate text-xs text-zinc-400">{i.text}</span>
    </button>
  );
}

function NotificationModal({ initial, onClose, onGo }: { initial: Range; onClose: () => void; onGo: (id: string) => void }) {
  const [range, setRange] = useState<Range>(initial);
  const [tick, setTick] = useState(0);
  const [busy, setBusy] = useState(false);
  const { items, alerts, error } = useLive(range, true, tick);
  const al = alertList(alerts);
  const clear = async () => {
    if (!window.confirm("Apagar do banco TODAS as notificações (leads, Pix gerados e pagos, visitas, chat, pedidos grátis e denúncias)? Visitas com acesso pago ou permanente não são apagadas, só somem da lista. Não dá para desfazer.")) return;
    setBusy(true);
    try {
      const r = await fetch("/api/admin/notifications?all=1", { method: "DELETE" });
      if (!r.ok) window.alert("Falha ao limpar as notificações.");
    } catch {
      window.alert("Falha ao limpar as notificações.");
    }
    setBusy(false);
    setTick((n) => n + 1);
  };
  return createPortal(
    <div className="fixed inset-0 z-[100] bg-black/70 flex items-end sm:items-center justify-center sm:p-4" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label="Notificações" onClick={(e) => e.stopPropagation()} className="w-full sm:max-w-md h-[75dvh] flex flex-col rounded-t-2xl sm:rounded-2xl bg-[#141414] ring-1 ring-white/10 text-white">
        <div className="p-3 space-y-3 border-b border-white/10">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">Notificações</h2>
            <button onClick={onClose} aria-label="Fechar" className="p-1"><X className="w-4 h-4" /></button>
          </div>
          <RangeTabs value={range} onChange={setRange} />
        </div>
        <div className="flex-1 overflow-y-auto divide-y divide-white/5">
          {al.map((a) => <button key={a.text} onClick={() => { onClose(); onGo(a.go); }} className="w-full text-left px-4 py-3 text-xs bg-amber-500/10 text-amber-200">{a.text} →</button>)}
          {!items?.length && <p className="p-4 text-xs text-zinc-500">{error ? "Não foi possível carregar. Tente outro período." : items ? "Nenhuma notificação neste período." : "Carregando…"}</p>}
          {items?.map((i, n) => <Row key={n} i={i} onClick={() => { onClose(); onGo(i.go); }} />)}
        </div>
        <div className="p-3 border-t border-white/10">
          <button onClick={clear} disabled={busy} className="w-full h-10 rounded-xl text-sm font-semibold bg-red-600 hover:bg-red-500 text-white disabled:opacity-50">{busy ? "Limpando…" : "Limpar"}</button>
        </div>
      </div>
    </div>,
    document.body
  );
}

/** Linha do tempo única (visitante, lead, Pix gerado, Pix pago): últimos 5 ao vivo, mais recente em cima. */
export function ActivityList({ onGo }: { onGo: (id: string) => void }) {
  const [all, setAll] = useState(false);
  const [items, setItems] = useState<Item[] | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    let live = true;
    const load = () => {
      if (document.hidden) return;
      fetch(`/api/admin/notifications?range=all&kind=activity&limit=${all ? 500 : 5}`, { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : Promise.reject()))
        .then((j) => { if (live) { setItems(j.items); setError(false); } })
        .catch(() => live && setError(true));
    };
    load();
    const t = setInterval(load, 5000);
    return () => { live = false; clearInterval(t); };
  }, [all]);
  return (
    <section className="rounded-xl border border-white/10 bg-[#141414] overflow-hidden">
      <div className="flex items-center justify-between px-4 py-3 border-b border-white/10">
        <h3 className="text-sm font-semibold">Atividade</h3>
        <button onClick={() => setAll((v) => !v)} className="text-xs text-pink-300">{all ? "Ver só 5" : "Ver todos"}</button>
      </div>
      <div className={`divide-y divide-white/5 ${all ? "max-h-96 overflow-y-auto" : ""}`}>
        {!items?.length && <p className="p-4 text-xs text-zinc-500">{error ? "Não foi possível carregar." : items ? "Nada ainda." : "Carregando…"}</p>}
        {items?.map((i, n) => <Row key={n} i={i} onClick={() => onGo(i.go)} />)}
      </div>
    </section>
  );
}

/** Lista por tipo: últimos 5 (ao vivo); "Ver todos" expande para todo o período. */
export function CategoryList({ kind, title, onGo }: { kind: "visits" | "leads" | "pix" | "paid"; title: string; onGo: (id: string) => void }) {
  const [all, setAll] = useState(false);
  const [items, setItems] = useState<Item[] | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    let live = true;
    const load = () => {
      if (document.hidden) return;
      fetch(`/api/admin/notifications?range=all&kind=${kind}&limit=${all ? 500 : 5}`, { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : Promise.reject()))
        .then((j) => { if (live) { setItems(j.items); setError(false); } })
        .catch(() => live && setError(true));
    };
    load();
    const t = setInterval(load, 10_000);
    return () => { live = false; clearInterval(t); };
  }, [kind, all]);
  return (
    <section className="rounded-xl border border-white/10 bg-[#141414] overflow-hidden">
      <div className="flex items-center justify-between px-4 py-3 border-b border-white/10">
        <h3 className="text-sm font-semibold">{title}</h3>
        <button onClick={() => setAll((v) => !v)} className="text-xs text-pink-300">{all ? "Ver só 5" : "Ver todos"}</button>
      </div>
      <div className={`divide-y divide-white/5 ${all ? "max-h-96 overflow-y-auto" : ""}`}>
        {!items?.length && <p className="p-4 text-xs text-zinc-500">{error ? "Não foi possível carregar." : items ? "Nada ainda." : "Carregando…"}</p>}
        {items?.map((i, n) => <Row key={n} i={i} onClick={() => onGo(i.go)} />)}
      </div>
    </section>
  );
}

export function NotificationBell({ onGo }: { onGo: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const [unread, setUnread] = useState(0);
  const [nAlerts, setNAlerts] = useState(0);

  useEffect(() => {
    const check = () => {
      if (document.hidden) return;
      let seen = 0;
      try { seen = Number(localStorage.getItem(SEEN)) || 0; } catch { /* sem armazenamento */ }
      fetchData("7d").then((x) => { setUnread(x.items.filter((i) => time(i.at) > seen).length); setNAlerts(alertList(x.alerts).length); }).catch(() => {});
    };
    check();
    const t = setInterval(check, 10_000);
    return () => clearInterval(t);
  }, []);

  const show = () => {
    setOpen(true);
    setUnread(0);
    try { localStorage.setItem(SEEN, String(Date.now())); } catch { /* sem armazenamento */ }
  };

  return (
    <>
      <button onClick={show} aria-label="Notificações" className="relative p-2 rounded-lg bg-white/5 ring-1 ring-white/10">
        <Bell className="w-4 h-4" />
        {unread + nAlerts > 0 && <span className="absolute -top-1 -right-1 min-w-4 h-4 px-1 rounded-full bg-pink-600 text-[9px] leading-4">{unread + nAlerts > 99 ? "99+" : unread + nAlerts}</span>}
      </button>
      {open && <NotificationModal initial="today" onClose={() => setOpen(false)} onGo={onGo} />}
    </>
  );
}
