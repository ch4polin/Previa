"use client";

import { useEffect, useRef, useState } from "react";

// Só um vídeo do feed toca por vez: quem entra em foco "toma" a vez e os demais pausam.
let owner = "";
const subs = new Set<(id: string) => void>();
const claim = (id: string) => {
  owner = id;
  subs.forEach((f) => f(id));
};

const saveData = () => {
  try {
    const c = (navigator as unknown as { connection?: { saveData?: boolean; effectiveType?: string } }).connection;
    return !!c && (!!c.saveData || /2g/.test(c.effectiveType || ""));
  } catch {
    return false;
  }
};

/** Prévia automática (sem som) do vídeo quando o card está bem visível. Respeita economia de dados. */
export function useAutoPreview(id: string, enabled: boolean) {
  const box = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(false);

  useEffect(() => {
    if (!enabled || saveData()) return;
    const el = box.current;
    if (!el) return;
    const on = (o: string) => setActive(o === id);
    subs.add(on);
    const io = new IntersectionObserver(
      ([e]) => {
        if (e.intersectionRatio >= 0.65) claim(id);
        else if (owner === id) claim("");
      },
      { threshold: [0, 0.65, 1] }
    );
    io.observe(el);
    return () => {
      io.disconnect();
      subs.delete(on);
      if (owner === id) owner = "";
    };
  }, [id, enabled]);

  return { box, active };
}
