"use client";

import { useEffect, useRef, useState } from "react";
import { Check, ChevronLeft, Copy, Headset, KeyRound, X, SendHorizontal, ImagePlus, UserX } from "lucide-react";
import { Bubbles, SHELL } from "../social/DirectChat";

export type ChatMsg = { id: string; sender: "user" | "admin"; text: string; created_at: string };

// Chat de suporte em tempo real (consulta a cada 3s), ligado ao token do visitante.
export default function ChatBox({ onClose, onSeen, onSwitch }: { onClose: () => void; onSeen: (ts: string) => void; onSwitch?: () => void }) {
  const [msgs, setMsgs] = useState<ChatMsg[]>([]);
  const [text, setText] = useState("");
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const [typing, setTyping] = useState(false);
  const [token, setToken] = useState("");
  const [copied, setCopied] = useState(false);
  const [hasAccount, setHasAccount] = useState<boolean | null>(null);
  const [notice, setNotice] = useState(false);
  const last = useRef("");
  const end = useRef<HTMLDivElement>(null);

  const add = (list: (ChatMsg | null | undefined)[]) =>
    setMsgs((m) => {
      const valid = list.filter((x): x is ChatMsg => !!x && typeof x.id === "string" && typeof x.text === "string");
      const fresh = valid.filter((x) => !m.some((y) => y.id === x.id));
      return fresh.length ? [...m, ...fresh].sort((a, b) => String(a.created_at || "").localeCompare(String(b.created_at || ""))) : m;
    });

  // O token fica sempre à mão para o suporte localizar a conta
  useEffect(() => {
    fetch("/api/profile", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (d?.token) setToken(d.token); if (typeof d?.has_username === "boolean") setHasAccount(d.has_username); })
      .catch(() => {});
  }, []);

  async function copyToken() {
    try {
      await navigator.clipboard.writeText(token);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* sem permissão */
    }
  }

  function askRecovery() {
    // Só acessou e gerou token, sem criar usuário: não existe conta para recuperar.
    if (hasAccount === false) { setNotice(true); return; }
    setText(`Esqueci minha senha. Meu token: ${token || "(abra o perfil para copiar)"}`);
  }

  useEffect(() => {
    let stop = false;
    let busy = false;
    async function pull() {
      if (document.hidden || busy) return;
      busy = true;
      try {
        const r = await fetch(`/api/chat?after=${encodeURIComponent(last.current)}`, { cache: "no-store" });
        const d = await r.json();
        const list: ChatMsg[] = Array.isArray(d?.messages) ? d.messages : [];
        if (!stop) setTyping(!!d?.typing);
        if (!stop && list.length) {
          last.current = list[list.length - 1].created_at || last.current;
          add(list);
          onSeen(last.current);
        }
      } catch {
        /* tenta no próximo ciclo */
      } finally {
        busy = false;
      }
    }
    void pull();
    const t = setInterval(pull, 3000);
    return () => {
      stop = true;
      clearInterval(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    try {
      end.current?.scrollIntoView({ behavior: "smooth" });
    } catch {
      /* sem suporte */
    }
  }, [msgs, typing]);

  async function send() {
    const v = text.trim();
    if (!v || sending) return;
    setSending(true);
    setError("");
    try {
      const r = await fetch("/api/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: v }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || "Falha ao enviar");
      setText("");
      if (d.message) add([d.message]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Falha ao enviar");
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[87] bg-black/70 backdrop-blur-sm flex items-center justify-center sm:p-4" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label="Suporte" onClick={(e) => e.stopPropagation()} className={SHELL}>
        <div className="flex items-center gap-2.5 px-2 py-2.5 border-b border-white/10">
          <button onClick={onSwitch || onClose} aria-label={onSwitch ? "Voltar" : "Fechar chat"} className="w-9 h-9 rounded-full flex items-center justify-center hover:bg-white/10"><ChevronLeft className="w-6 h-6" /></button>
          <span className="relative shrink-0">
            <span className="w-9 h-9 rounded-full bg-gradient-to-br from-pink-500 to-fuchsia-600 flex items-center justify-center"><Headset className="w-4 h-4" /></span>
            <span className="absolute bottom-0 right-0 w-3 h-3 rounded-full bg-emerald-500 ring-2 ring-black" />
          </span>
          <div className="leading-tight">
            <p className="text-[15px] font-semibold">Suporte</p>
            <p className="text-[12px] text-zinc-400">{typing ? "digitando..." : "Online"}</p>
          </div>
        </div>
        <div className="flex items-center gap-2 px-3 py-2 border-b border-white/10 bg-white/[0.02]">
          <button onClick={copyToken} disabled={!token} className="min-w-0 flex-1 flex items-center gap-2 text-left" aria-label="Copiar token">
            <span className="min-w-0">
              <span className="block text-[10px] uppercase tracking-wider text-zinc-500">Seu token</span>
              <span className="block text-[11px] text-zinc-300 font-mono truncate">{token || "carregando…"}</span>
            </span>
            {copied ? <Check className="w-4 h-4 text-emerald-400 shrink-0" /> : <Copy className="w-4 h-4 text-zinc-500 shrink-0" />}
          </button>
          <button onClick={askRecovery} className="shrink-0 h-8 px-3 rounded-full bg-white/10 hover:bg-white/15 text-[11px] font-medium flex items-center gap-1.5">
            <KeyRound className="w-3.5 h-3.5" /> Recuperar senha
          </button>
        </div>
        {notice && (
          <div role="alert" className="mx-3 mt-3 rounded-2xl bg-amber-500/10 ring-1 ring-amber-400/30 p-3.5 space-y-2">
            <div className="flex items-start gap-2.5">
              <UserX className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
              <div className="min-w-0 flex-1 space-y-1.5">
                <p className="text-[13px] font-semibold text-amber-200">Conta não encontrada</p>
                <p className="text-xs text-zinc-300 leading-relaxed">Este dispositivo apenas acessou a plataforma e gerou um token de sessão. Nenhum cadastro de usuário foi concluído; portanto, não há conta nem senha a recuperar.</p>
                <p className="text-xs text-zinc-400 leading-relaxed">Para utilizar o serviço com identidade própria, retorne à tela inicial e selecione “Criar conta”.</p>
                <p className="text-[10px] font-mono text-zinc-500 break-all">Situação: sem cadastro · Token de sessão: {token || "—"}</p>
              </div>
              <button onClick={() => setNotice(false)} aria-label="Fechar aviso" className="w-6 h-6 shrink-0 rounded-full flex items-center justify-center hover:bg-white/10">
                <X className="w-3.5 h-3.5 text-zinc-400" />
              </button>
            </div>
          </div>
        )}
        <div className="flex-1 overflow-y-auto px-3 py-2 text-[15px]">
          {!msgs.length && <p className="text-xs text-zinc-500 text-center py-8">Envie sua mensagem.</p>}
          <Bubbles list={msgs.map((m) => ({ ...m, mine: m.sender === "user" }))} />
          {typing && (
            <div aria-label="Suporte digitando" className="mt-2 w-fit flex gap-1 rounded-[20px] bg-zinc-800 px-4 py-3.5">
              {[0, 150, 300].map((d) => <span key={d} style={{ animationDelay: `${d}ms` }} className="w-2 h-2 rounded-full bg-zinc-400 animate-bounce" />)}
            </div>
          )}
          <div ref={end} />
        </div>
        {error && <p className="px-4 pb-1 text-xs text-red-300">{error}</p>}
        <div className="flex items-center gap-2 p-3 border-t border-white/10">
          <label className="w-11 h-11 shrink-0 rounded-full bg-white/5 ring-1 ring-white/10 flex items-center justify-center cursor-pointer active:scale-95" aria-label="Enviar print">
            <ImagePlus className="w-4 h-4 text-zinc-300" />
            <input
              type="file"
              accept="image/*"
              className="hidden"
              disabled={sending}
              onChange={async (e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (!file || sending) return;
                setSending(true);
                setError("");
                try {
                  const fd = new FormData();
                  fd.append("file", file);
                  const up = await fetch("/api/chat/upload", { method: "POST", body: fd });
                  const uj = await up.json().catch(() => ({}));
                  if (!up.ok) throw new Error(uj.error || "Falha no upload");
                  const r = await fetch("/api/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text: "IMG::" + uj.url }) });
                  const d = await r.json().catch(() => ({}));
                  if (!r.ok) throw new Error(d.error || "Falha ao enviar");
                  if (d.message) add([d.message]);
                } catch (err) {
                  setError(err instanceof Error ? err.message : "Erro");
                } finally {
                  setSending(false);
                }
              }}
            />
          </label>
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && send()}
            maxLength={1000}
            className="flex-1 min-w-0 h-11 px-4 rounded-full bg-white/5 ring-1 ring-white/10 text-base outline-none focus:ring-pink-500/50"
            placeholder="Mensagem…"
          />
          <button onClick={send} disabled={sending || !text.trim()} className="w-11 h-11 shrink-0 rounded-full bg-pink-600 flex items-center justify-center disabled:opacity-40" aria-label="Enviar">
            <SendHorizontal className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
