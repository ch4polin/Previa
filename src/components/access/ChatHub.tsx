"use client";

import { useEffect, useState } from "react";
import ChatBox from "./ChatBox";
import DmInbox from "../social/DmInbox";

/** Chat do app: abre no Direct (conversas privadas) e tem o botão "Suporte" no topo, que troca para o chat com o suporte. Sem conta/usuário, só o suporte. */
export default function ChatHub({ start = "direct", supportOnly = false, onClose, onSeen }: { start?: "direct" | "support"; supportOnly?: boolean; onClose: () => void; onSeen: (ts: string) => void }) {
  const [direct, setDirect] = useState<boolean | null>(null);
  const [mode, setMode] = useState<"direct" | "support">(start);

  useEffect(() => {
    if (supportOnly) return;
    let stop = false;
    fetch("/api/dm", { cache: "no-store" })
      .then((r) => !stop && setDirect(r.ok))
      .catch(() => !stop && setDirect(false));
    return () => { stop = true; };
  }, []);

  if (supportOnly) return <ChatBox onClose={onClose} onSeen={onSeen} />;
  if (mode === "support" || direct === false) return <ChatBox onClose={onClose} onSeen={onSeen} onSwitch={direct ? () => setMode("direct") : undefined} />;
  if (direct === null) return null;
  return <DmInbox elevated onClose={onClose} onSupport={() => setMode("support")} />;
}
