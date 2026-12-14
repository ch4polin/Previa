"use client";

import { useCallback, useEffect, useState } from "react";
import { X, Gift, QrCode, Copy, Check, ArrowLeft, Loader2, Clock } from "lucide-react";
import { brl, type Plan } from "@/lib/plans";
import Avatar from "@/components/social/Avatar";

type Card = { id: string; title: string; text: string | null; media_url: string | null; media_type: string; link_url?: string | null };
type View = "choose" | "free" | "free-wait" | "plans" | "form" | "pix" | "done";

const input = "w-full px-3.5 py-3 rounded-xl bg-white/5 ring-1 ring-white/10 text-sm placeholder:text-zinc-500 outline-none transition focus:bg-white/10 focus:ring-pink-500/50";
const row = "w-full text-left rounded-2xl bg-white/5 ring-1 ring-white/10 hover:bg-white/10 hover:ring-pink-500/40 p-4 flex gap-3 items-center transition";

export default function UnlockModal({
  locked,
  onClose,
  onUnlocked,
}: {
  locked: boolean; // true = tempo acabou: não pode fechar
  onClose: () => void;
  onUnlocked: () => void;
}) {
  const [view, setView] = useState<View>("choose");
  const [cards, setCards] = useState<Card[]>([]);
  const [done, setDone] = useState<Record<string, boolean>>({});
  const [plan, setPlan] = useState<Plan | null>(null);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [form, setForm] = useState({ name: "", cpf: "", email: "", phone: "" });
  const [pix, setPix] = useState<{ id: string; code: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [me, setMe] = useState<{ name: string; token: string; avatar_url: string | null } | null>(null);

  useEffect(() => {
    fetch("/api/profile", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then(setMe)
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (view !== "plans") return;
    fetch("/api/plans")
      .then((r) => r.json())
      .then((d) => setPlans(d.plans || []))
      .catch(() => {});
  }, [view]);

  // Checklist grátis: carrega cards e progresso salvo no aparelho
  useEffect(() => {
    if (view !== "free") return;
    fetch("/api/checklist")
      .then((r) => r.json())
      .then((d) => setCards(d.cards || []))
      .catch(() => {});
    try {
      setDone(JSON.parse(localStorage.getItem("vf_checklist") || "{}"));
    } catch {
      /* sem storage */
    }
  }, [view]);

  function toggle(id: string) {
    setDone((d) => {
      const n = { ...d, [id]: !d[id] };
      try {
        localStorage.setItem("vf_checklist", JSON.stringify(n));
      } catch {
        /* ignora */
      }
      return n;
    });
  }

  const allDone = cards.every((c) => done[c.id]);

  const checkAccess = useCallback(async () => {
    const r = await fetch("/api/session/validate").catch(() => null);
    const d = r ? await r.json().catch(() => ({})) : {};
    if (d.valid) {
      setView("done");
      setTimeout(onUnlocked, 1200);
      return true;
    }
    return false;
  }, [onUnlocked]);

  // Acompanha a liberação manual do grátis
  useEffect(() => {
    if (view !== "free-wait") return;
    const t = setInterval(() => void checkAccess(), 5000);
    return () => clearInterval(t);
  }, [view, checkAccess]);

  // Acompanha o pagamento PIX (confirmado pelo webhook)
  useEffect(() => {
    if (view !== "pix" || !pix) return;
    const t = setInterval(async () => {
      const r = await fetch(`/api/pay/status?id=${pix.id}`).catch(() => null);
      const d = r ? await r.json().catch(() => ({})) : {};
      if (d.status === "paid") {
        clearInterval(t);
        await checkAccess();
      }
    }, 3000);
    return () => clearInterval(t);
  }, [view, pix, checkAccess]);

  async function sendFree() {
    setBusy(true);
    setErr("");
    try {
      const r = await fetch("/api/free", { method: "POST" });
      if (!r.ok) throw new Error("Não foi possível enviar o pedido");
      setView("free-wait");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Erro");
    } finally {
      setBusy(false);
    }
  }

  async function gerarPix() {
    if (!plan) return;
    setBusy(true);
    setErr("");
    try {
      const r = await fetch("/api/pay/create", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ plan: plan.id, ...form }),
      });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || "Erro ao gerar PIX");
      setPix({ id: d.paymentId, code: d.pixCode });
      setView("pix");
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Erro");
    } finally {
      setBusy(false);
    }
  }

  async function copy() {
    if (!pix) return;
    try {
      await navigator.clipboard.writeText(pix.code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* usuário copia manualmente */
    }
  }

  const back = view !== "choose" && view !== "done" && view !== "free-wait" && view !== "pix";

  return (
    <div className="fixed inset-0 z-[70] bg-black/70 backdrop-blur-md flex items-center justify-center p-4">
      <div className="w-full max-w-md max-h-[92dvh] overflow-y-auto bg-zinc-900/95 backdrop-blur-xl rounded-3xl ring-1 ring-white/10 shadow-2xl shadow-black/60 p-6 space-y-4">
        <div className="flex items-center gap-2">
          {back && (
            <button onClick={() => { setErr(""); setView(view === "form" ? "plans" : "choose"); }} aria-label="Voltar">
              <ArrowLeft className="w-5 h-5 text-zinc-400" />
            </button>
          )}
          <h3 className="font-bold text-lg flex-1">Área VIP</h3>
          {!locked && (
            <button onClick={onClose} aria-label="Fechar">
              <X className="w-5 h-5 text-zinc-400" />
            </button>
          )}
        </div>
        {me && view === "choose" && (
          <div className="flex items-center gap-3 rounded-2xl bg-white/5 ring-1 ring-white/10 p-3">
            <Avatar src={me.avatar_url} className="w-12 h-12" />
            <div className="min-w-0">
              <p className="font-semibold truncate">@{me.name}</p>
              <p className="text-[11px] text-zinc-500 font-mono truncate">Token {me.token.slice(0, 8)}…</p>
            </div>
          </div>
        )}
        {locked && view === "choose" && (
          <p className="text-xs text-zinc-400">Seu tempo de prévia acabou. Libere o acesso para continuar.</p>
        )}

        {view === "choose" && (
          <div className="space-y-3">
            <button onClick={() => setView("free")} className={row}>
              <Gift className="w-6 h-6 text-pink-400 shrink-0" />
              <span>
                <span className="block font-semibold">Grátis</span>
                <span className="block text-xs text-zinc-400">Acesso em menos de 5 minutos</span>
              </span>
            </button>
            <button onClick={() => setView("plans")} className={row}>
              <QrCode className="w-6 h-6 text-pink-400 shrink-0" />
              <span>
                <span className="block font-semibold">PIX</span>
                <span className="block text-xs text-zinc-400">Pagamento via Pix</span>
              </span>
            </button>
          </div>
        )}

        {view === "free" && (
          <div className="space-y-3">
            <p className="text-xs text-zinc-400">Siga o passo a passo e marque cada etapa concluída.</p>
            {cards.map((c, i) => (
              <div key={c.id} className="rounded-2xl bg-white/5 ring-1 ring-white/10 p-3.5 space-y-2">
                <label className="flex items-start gap-3 cursor-pointer">
                  <input type="checkbox" className="mt-1 w-4 h-4 accent-pink-500" checked={!!done[c.id]} onChange={() => toggle(c.id)} />
                  <span className="text-sm font-medium">Etapa {i + 1}: {c.title}</span>
                </label>
                {c.text && <p className="text-xs text-zinc-400 whitespace-pre-line pl-7">{c.text}</p>}
                {c.media_url && c.media_type === "video" && (
                  <video src={c.media_url} controls playsInline className="w-full rounded-lg" />
                )}
                {c.media_url && c.media_type === "image" && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={c.media_url} alt={c.title} className="w-full rounded-lg" />
                )}
                {c.link_url && (
                  <a
                    href={c.link_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="ml-7 inline-flex items-center justify-center rounded-xl bg-pink-600/90 hover:bg-pink-500 px-4 py-2 text-sm font-semibold active:scale-95 transition"
                  >
                    {c.title}
                  </a>
                )}
              </div>
            ))}
            {!cards.length && <p className="text-xs text-zinc-500">Nenhuma etapa cadastrada ainda.</p>}
            {err && <p className="text-xs text-red-300">{err}</p>}
            <button disabled={!allDone || busy} onClick={sendFree} className="btn-primary w-full py-2.5 text-sm disabled:opacity-40">
              {busy ? "Enviando..." : "Concluí tudo — solicitar liberação"}
            </button>
          </div>
        )}

        {view === "free-wait" && (
          <div className="text-center space-y-3 py-4">
            <Clock className="w-10 h-10 text-pink-400 mx-auto" />
            <p className="font-semibold">Pedido enviado</p>
            <p className="text-xs text-zinc-400">Estamos conferindo suas etapas. Esta tela libera sozinha assim que for aprovado.</p>
            <Loader2 className="w-5 h-5 animate-spin mx-auto text-zinc-500" />
          </div>
        )}

        {view === "plans" && (
          <div className="space-y-3">
            {!plans.length && <p className="text-xs text-zinc-500">Carregando planos...</p>}
            {plans.map((p) => (
              <button
                key={p.id}
                onClick={() => { setPlan(p); setView("form"); }}
                className="w-full flex items-center justify-between rounded-2xl bg-white/5 ring-1 ring-white/10 hover:bg-white/10 hover:ring-pink-500/40 p-4 transition"
              >
                <span className="font-semibold flex items-center gap-2">
                  {p.label}
                  {p.discount_percent > 0 && (
                    <span className="text-[10px] font-bold bg-pink-600 px-1.5 py-0.5 rounded">-{Math.round(p.discount_percent)}%</span>
                  )}
                </span>
                <span className="text-right">
                  {p.discount_percent > 0 && <span className="block text-[11px] text-zinc-500 line-through">{brl(p.price)}</span>}
                  <span className="text-pink-300 font-bold">{brl(p.final)}</span>
                </span>
              </button>
            ))}
          </div>
        )}

        {view === "form" && plan && (
          <div className="space-y-3">
            <p className="text-sm">
              {plan.label} — <span className="text-pink-300 font-semibold">{brl(plan.final)}</span>
            </p>
            <input className={input} placeholder="Nome completo" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            <input className={input} placeholder="CPF" inputMode="numeric" value={form.cpf} onChange={(e) => setForm({ ...form, cpf: e.target.value })} />
            <input className={input} placeholder="E-mail" type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            <input className={input} placeholder="Telefone com DDD" inputMode="tel" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
            {err && <p className="text-xs text-red-300">{err}</p>}
            <button disabled={busy} onClick={gerarPix} className="btn-primary w-full py-2.5 text-sm disabled:opacity-40">
              {busy ? "Gerando PIX..." : "Gerar PIX"}
            </button>
          </div>
        )}

        {view === "pix" && pix && plan && (
          <div className="space-y-3">
            <p className="text-sm">Pague {brl(plan.final)} ({plan.label}) com o PIX copia e cola:</p>
            <textarea readOnly value={pix.code} rows={4} className={`${input} font-mono text-[11px] break-all`} onFocus={(e) => e.currentTarget.select()} />
            <button onClick={copy} className="btn-primary w-full py-2.5 text-sm flex items-center justify-center gap-2">
              {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />} {copied ? "Copiado!" : "Copiar código PIX"}
            </button>
            <p className="text-xs text-zinc-400 text-center flex items-center justify-center gap-2">
              <Loader2 className="w-3.5 h-3.5 animate-spin" /> Aguardando pagamento — libera automaticamente.
            </p>
          </div>
        )}

        {view === "done" && (
          <div className="text-center py-6 space-y-2">
            <Check className="w-10 h-10 text-green-400 mx-auto" />
            <p className="font-semibold">Acesso liberado!</p>
          </div>
        )}
      </div>
    </div>
  );
}
