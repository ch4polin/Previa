"use client";

import { useEffect, useRef, useState } from "react";
import { MessageCircle } from "lucide-react";
import ChatHub from "./ChatHub";
import type { ChatMsg } from "./ChatBox";

const KEY = "vf_chat_seen";
const get = () => {
  try {
    return localStorage.getItem(KEY) || "";
  } catch {
    return "";
  }
};

/** Botão de chat no canto direito com contador e aviso de nova mensagem do suporte. */
export default function ChatLauncher({
  raised = false,
  request = 0,
  dim = false,
  supportOnly = false,
}: {
  raised?: boolean;
  request?: number;
  dim?: boolean;
  supportOnly?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [unread, setUnread] = useState(0);
  const [dmUnread, setDmUnread] = useState(0);
  const [start, setStart] = useState<"direct" | "support">(supportOnly ? "support" : "direct");
  const dmOk = useRef(!supportOnly); // sem conta: só o suporte, sem Direct
  const [toast, setToast] = useState("");
  const seen = useRef("");
  const openRef = useRef(false);
  const unreadRef = useRef(0);
  openRef.current = open;

  useEffect(() => {
    seen.current = get();
  }, []);

  useEffect(() => {
    if (request > 0) { setStart("support"); setOpen(true); } // menu "Suporte e senha" abre direto no suporte
  }, [request]);

  function onSeen(ts: string) {
    if (ts > seen.current) {
      seen.current = ts;
      try {
        localStorage.setItem(KEY, ts);
      } catch {
        /* sem storage */
      }
    }
    unreadRef.current = 0;
    setUnread(0);
  }

  useEffect(() => {
    let stop = false;
    async function check() {
      if (openRef.current) return;
      try {
        if (dmOk.current) {
          const dr = await fetch("/api/dm", { cache: "no-store" });
          if (!dr.ok) dmOk.current = false;
          else {
            const dd = await dr.json().catch(() => ({}));
            if (!stop) setDmUnread((Array.isArray(dd?.conversations) ? dd.conversations : []).reduce((n: number, c: { unread?: number }) => n + (Number(c?.unread) || 0), 0));
          }
        }
        const r = await fetch(`/api/chat?after=${encodeURIComponent(seen.current)}`, { cache: "no-store" });
        const d = await r.json();
        const fresh: ChatMsg[] = (Array.isArray(d?.messages) ? d.messages : []).filter((m: ChatMsg) => m && m.sender === "admin");
        if (!stop && fresh.length) {
          const t = String(fresh[fresh.length - 1].text || "");
          if (fresh.length > unreadRef.current) {
            setToast(t);
            setTimeout(() => setToast(""), 6000);
            try {
              if (typeof Notification !== "undefined" && Notification.permission === "granted" && document.hidden) {
                new Notification("VIPFlix — Suporte", { body: t });
              }
            } catch {
              /* sem suporte */
            }
          }
          unreadRef.current = fresh.length;
          setUnread(fresh.length);
        }
      } catch {
        /* próximo ciclo */
      }
    }
    void check();
    const t = setInterval(check, 5000);
    return () => {
      stop = true;
      clearInterval(t);
    };
  }, []);

  function toggle() {
    if (!open) setStart(supportOnly ? "support" : "direct");
    setOpen((o) => !o);
    setToast("");
    try {
      if (typeof Notification !== "undefined" && Notification.permission === "default") {
        void Promise.resolve(Notification.requestPermission()).catch(() => {});
      }
    } catch {
      /* ignora */
    }
  }

  return (
    <div className={dim ? "opacity-20 pointer-events-none transition-opacity duration-200" : "opacity-100 transition-opacity duration-200"}>
      {toast && !open && (
        <button
          onClick={toggle}
          className={`fixed ${raised ? "bottom-[calc(10.25rem+env(safe-area-inset-bottom))]" : "bottom-24"} right-3 z-[85] max-w-[260px] text-left text-sm bg-zinc-900/90 backdrop-blur-xl ring-1 ring-pink-500/40 rounded-2xl px-3.5 py-2.5 shadow-2xl`}
        >
          <span className="block text-[11px] text-pink-300 font-semibold">Nova mensagem do suporte</span>
          <span className="block truncate">{toast}</span>
        </button>
      )}
      <button
        onClick={toggle}
        className={`fixed ${raised ? "bottom-[calc(6.25rem+env(safe-area-inset-bottom))]" : "bottom-5"} right-3 z-[86] w-12 h-12 rounded-2xl bg-gradient-to-br from-pink-500 to-fuchsia-600 shadow-lg shadow-pink-600/40 transition hover:scale-105 active:scale-95 flex items-center justify-center`}
        aria-label="Chat"
      >
        <MessageCircle className="w-5 h-5" />
        {unread + dmUnread > 0 && !open && (
          <span className="absolute -top-1 -right-1 min-w-5 h-5 px-1 rounded-full bg-white text-pink-600 text-[11px] font-bold flex items-center justify-center">
            {unread + dmUnread}
          </span>
        )}
      </button>
      {open && <ChatHub key={start} start={start} supportOnly={supportOnly} onClose={() => setOpen(false)} onSeen={onSeen} />}
    </div>
  );
}
