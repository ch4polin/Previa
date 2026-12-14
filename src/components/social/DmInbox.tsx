"use client";

import { useEffect, useState } from "react";
import { ChevronLeft, Headset, Loader2, Search } from "lucide-react";
import Avatar from "./Avatar";
import DirectChat, { SHELL } from "./DirectChat";
import { timeAgo } from "./types";

type Conv = { name: string; avatar_url: string | null; last_text: string; last_at: string; unread: number; ai_online?: number | boolean };

/** Caixa de entrada das conversas privadas. */
export default function DmInbox({ onClose, onSupport, elevated = false }: { onClose: () => void; onSupport?: () => void; elevated?: boolean }) {
  const [list, setList] = useState<Conv[] | null>(null);
  const [open, setOpen] = useState("");
  const [q, setQ] = useState("");
  const shown = (list || []).filter((c) => c.name.toLowerCase().includes(q.trim().toLowerCase()));

  useEffect(() => {
    let stop = false;
    const load = () =>
      fetch("/api/dm", { cache: "no-store" })
        .then((r) => r.json())
        .then((d) => !stop && setList(Array.isArray(d.conversations) ? d.conversations : []))
        .catch(() => !stop && setList((l) => l || []));
    void load();
    const t = setInterval(load, 8000);
    return () => {
      stop = true;
      clearInterval(t);
    };
  }, [open]);

  return (
    <div className={`fixed inset-0 ${elevated ? "z-[87]" : "z-[80]"} bg-black/70 backdrop-blur-sm flex items-center justify-center sm:p-4`} onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label="Direct" onClick={(e) => e.stopPropagation()} className={SHELL}>
        <div className="flex items-center gap-2 px-2 py-2.5">
          <button onClick={onClose} aria-label="Fechar" className="w-9 h-9 rounded-full flex items-center justify-center hover:bg-white/10"><ChevronLeft className="w-6 h-6" /></button>
          <p className="text-xl font-bold">Mensagens</p>
        </div>
        <label className="mx-4 mb-2 flex items-center gap-2 h-10 px-3.5 rounded-xl bg-zinc-900">
          <Search className="w-4 h-4 text-zinc-500" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Pesquisar" aria-label="Pesquisar conversa" className="flex-1 min-w-0 bg-transparent outline-none text-base" />
        </label>
        <div className="flex-1 overflow-y-auto">
          {onSupport && (
            <button onClick={onSupport} className="w-full flex items-center gap-3 px-4 py-2.5 text-left hover:bg-white/[0.05]">
              <span className="relative shrink-0">
                <span className="w-14 h-14 rounded-full bg-gradient-to-br from-pink-500 to-fuchsia-600 flex items-center justify-center"><Headset className="w-6 h-6" /></span>
                <span className="absolute bottom-0 right-0 w-4 h-4 rounded-full bg-emerald-500 ring-[3px] ring-black" />
              </span>
              <span className="min-w-0">
                <span className="block text-[15px] font-medium">Suporte</span>
                <span className="block text-[13px] text-emerald-400">Online</span>
              </span>
            </button>
          )}
          {!list ? (
            <div className="flex justify-center py-10"><Loader2 className="w-5 h-5 animate-spin text-zinc-500" /></div>
          ) : !shown.length ? (
            <p className="text-sm text-zinc-500 text-center py-10 px-6">{q ? "Nenhuma conversa encontrada." : "Nenhuma conversa ainda. Abra o perfil de um usuário e toque em \"Mensagem privada\"."}</p>
          ) : (
            <ul>
              {shown.map((c) => (
                <li key={c.name}>
                  <button onClick={() => setOpen(c.name)} className="w-full flex items-center gap-3 px-4 py-2.5 text-left hover:bg-white/[0.05]">
                    <span className="relative shrink-0">
                      <Avatar src={c.avatar_url} className="w-14 h-14" />
                      {!!c.ai_online && <span aria-label="Online" title="Online" className="absolute bottom-0 right-0 w-4 h-4 rounded-full bg-emerald-500 ring-[3px] ring-black" />}
                    </span>
                    <span className="flex-1 min-w-0">
                      <span className={`block text-[15px] truncate ${c.unread ? "font-bold" : "font-medium"}`}>{c.name}</span>
                      {!!c.ai_online && <span className="block text-[13px] text-emerald-400">Online</span>}
                      <span className={`block text-[13px] truncate ${c.unread ? "text-white font-semibold" : "text-zinc-500"}`}>{c.last_text.startsWith("IMG::") ? "📷 Foto" : c.last_text}</span>
                    </span>
                    <span className="shrink-0 flex flex-col items-end gap-1">
                      <span className={`text-[11px] ${c.unread ? "text-emerald-400 font-semibold" : "text-zinc-500"}`}>{timeAgo(c.last_at)}</span>
                      {c.unread > 0 ? <span aria-label={`${c.unread} não lidas`} className="min-w-5 h-5 px-1.5 rounded-full bg-emerald-500 text-black text-[11px] font-bold flex items-center justify-center">{c.unread > 99 ? "99+" : c.unread}</span> : <span className="h-5" />}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
      {open && <DirectChat name={open} onClose={() => setOpen("")} />}
    </div>
  );
}
