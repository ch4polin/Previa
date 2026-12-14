"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronLeft, SendHorizontal } from "lucide-react";
import Avatar from "./Avatar";
import { playPing, setChatOpen } from "@/lib/sound";

type Msg = { id: string; mine: boolean; text: string; created_at: string };

/** Moldura comum do chat: tela cheia no celular, janela no computador. */
export const SHELL = "feed-in w-full max-w-md h-[100dvh] sm:h-[min(720px,90dvh)] flex flex-col bg-black sm:ring-1 sm:ring-white/10 sm:rounded-3xl shadow-2xl overflow-hidden pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]";

const hour = (d: string) => new Date(d).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });

/** Balões agrupados como no Instagram, com horário central a cada intervalo de 20 minutos. */
export function Bubbles({ list }: { list: { id: string; mine: boolean; text: string; created_at: string }[] }) {
  return (
    <>
      {list.map((m, i) => {
        const prev = list[i - 1];
        const next = list[i + 1];
        const gap = !prev || Date.parse(m.created_at) - Date.parse(prev.created_at) > 20 * 60000;
        const joined = !gap && prev?.mine === m.mine;
        const joinsNext = next?.mine === m.mine && Date.parse(next.created_at) - Date.parse(m.created_at) <= 20 * 60000;
        const img = m.text.startsWith("IMG::") ? m.text.slice(5) : null;
        return (
          <div key={m.id}>
            {gap && <p className="text-center text-[11px] text-zinc-500 py-3">{new Date(m.created_at).toLocaleDateString("pt-BR", { day: "2-digit", month: "short" })} · {hour(m.created_at)}</p>}
            <div title={hour(m.created_at)} className={`w-fit max-w-[75%] whitespace-pre-wrap break-words rounded-[20px] ${joined ? "mt-0.5" : "mt-2"} ${img ? "overflow-hidden" : "px-3.5 py-2"} ${m.mine ? `ml-auto bg-gradient-to-br from-fuchsia-600 to-pink-600 ${joined ? "rounded-tr-md" : ""} ${joinsNext ? "rounded-br-md" : ""}` : `bg-zinc-800 ${joined ? "rounded-tl-md" : ""} ${joinsNext ? "rounded-bl-md" : ""}`}`}>
              {img ? (
                // eslint-disable-next-line @next/next/no-img-element
                <a href={img} target="_blank" rel="noopener noreferrer"><img src={img} alt="print" className="max-w-[220px] max-h-56 object-contain" /></a>
              ) : m.text}
            </div>
          </div>
        );
      })}
    </>
  );
}

/** Conversa privada entre dois usuários (consulta a cada 3s; toca um som quando chega mensagem). */
export default function DirectChat({ name, onClose }: { name: string; onClose: () => void }) {
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [avatar, setAvatar] = useState<string | null>(null);
  const [aiOnline, setAiOnline] = useState(false);
  const [text, setText] = useState("");
  const [err, setErr] = useState("");
  const [sending, setSending] = useState(false);
  const [typing, setTyping] = useState(false);
  const last = useRef("");
  const first = useRef(true);
  const end = useRef<HTMLDivElement>(null);

  const add = (list: Msg[]) =>
    setMsgs((m) => {
      const fresh = list.filter((x) => !m.some((y) => y.id === x.id));
      return fresh.length ? [...m, ...fresh].sort((a, b) => a.created_at.localeCompare(b.created_at)) : m;
    });

  useEffect(() => {
    setChatOpen(true);
    return () => setChatOpen(false);
  }, []);

  useEffect(() => {
    let stop = false;
    async function pull() {
      if (document.hidden) return;
      try {
        const r = await fetch(`/api/dm?with=${encodeURIComponent(name)}&after=${encodeURIComponent(last.current)}`, { cache: "no-store" });
        const d = await r.json();
        if (stop) return;
        if (!r.ok) return setErr(d.error || "Erro ao carregar");
        if (d.user?.avatar_url !== undefined) setAvatar(d.user.avatar_url);
        setAiOnline(!!d.user?.ai_online);
        setTyping(!!d.typing);
        const list: Msg[] = Array.isArray(d.messages) ? d.messages : [];
        if (list.length) {
          last.current = list[list.length - 1].created_at;
          if (!first.current && list.some((m) => !m.mine)) playPing();
          add(list);
        }
        first.current = false;
      } catch {
        /* próximo ciclo */
      }
    }
    void pull();
    const t = setInterval(pull, 3000);
    return () => {
      stop = true;
      clearInterval(t);
    };
  }, [name]);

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
    setErr("");
    try {
      const r = await fetch("/api/dm", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ to: name, text: v }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || "Falha ao enviar");
      setText("");
      if (d.message) {
        last.current = d.message.created_at > last.current ? d.message.created_at : last.current;
        add([d.message]);
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Falha ao enviar");
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[88] bg-black/70 backdrop-blur-sm flex items-center justify-center sm:p-4" onClick={(e) => { e.stopPropagation(); onClose(); }}>
      <div role="dialog" aria-modal="true" aria-label={`Conversa com ${name}`} onClick={(e) => e.stopPropagation()} className={SHELL}>
        <div className="flex items-center gap-2.5 px-2 py-2.5 border-b border-white/10">
          <button onClick={onClose} aria-label="Voltar" className="w-9 h-9 rounded-full flex items-center justify-center hover:bg-white/10"><ChevronLeft className="w-6 h-6" /></button>
          <span className="relative shrink-0">
            <Avatar src={avatar} className="w-9 h-9" />
            {aiOnline && <span aria-label="Online" title="Online" className="absolute bottom-0 right-0 w-3 h-3 rounded-full bg-emerald-500 ring-2 ring-black" />}
          </span>
          <p className="flex-1 min-w-0 text-[15px] font-semibold truncate">{name}</p>
        </div>
        <div className="flex-1 overflow-y-auto px-3 py-2 text-[15px]">
          {!msgs.length && (
            <div className="flex flex-col items-center gap-2 py-8">
              <Avatar src={avatar} className="w-20 h-20" />
              <p className="font-semibold">{name}</p>
              <p className="text-xs text-zinc-500">Diga olá para @{name}.</p>
            </div>
          )}
          <Bubbles list={msgs} />
          {typing && (
            <div aria-label="Digitando" className="mt-2 w-fit flex items-center gap-1 rounded-[20px] bg-zinc-800 px-4 py-3.5">
              <span className="w-1.5 h-1.5 rounded-full bg-zinc-400 animate-bounce [animation-delay:-0.2s]" />
              <span className="w-1.5 h-1.5 rounded-full bg-zinc-400 animate-bounce [animation-delay:-0.1s]" />
              <span className="w-1.5 h-1.5 rounded-full bg-zinc-400 animate-bounce" />
            </div>
          )}
          <div ref={end} />
        </div>
        {err && <p className="px-4 pb-1 text-xs text-red-300">{err}</p>}
        <div className="m-3 flex items-center gap-2 rounded-full bg-zinc-900 ring-1 ring-white/10 pl-4 pr-1.5 py-1.5">
          <input value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => e.key === "Enter" && send()} maxLength={1000} placeholder="Mensagem..." aria-label="Mensagem" className="flex-1 min-w-0 h-9 bg-transparent outline-none text-base" />
          <button onClick={send} disabled={sending || !text.trim()} aria-label="Enviar" className="w-9 h-9 shrink-0 rounded-full bg-pink-600 disabled:opacity-30 flex items-center justify-center"><SendHorizontal className="w-4 h-4" /></button>
        </div>
      </div>
    </div>
  );
}
