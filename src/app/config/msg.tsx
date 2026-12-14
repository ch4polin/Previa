"use client";

import { useEffect } from "react";

/** Mensagem de resultado de botão: aparece no lugar de sempre E como aviso flutuante (impossível de passar despercebida). */
export function Msg({ text, className = "text-xs text-pink-300" }: { text: string; className?: string }) {
  useEffect(() => {
    if (text) window.dispatchEvent(new CustomEvent("vf-toast", { detail: text }));
  }, [text]);
  if (!text) return null;
  return <p className={className}>{text}</p>;
}
