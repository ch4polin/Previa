"use client";

import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";

/** Tela preta ao tentar capturar/imprimir a tela (melhor esforço do navegador). Não atua no painel /config. */
export default function ScreenGuard() {
  const path = usePathname() || "";
  const off = path.startsWith("/config") || path.startsWith("/dashboard-config");
  const [timed, setTimed] = useState(false);
  const [away, setAway] = useState(false);

  useEffect(() => {
    if (off) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const pauseAll = () => document.querySelectorAll("video").forEach((v) => v.pause());
    const cover = (ms: number) => {
      pauseAll();
      setTimed(true);
      clearTimeout(timer);
      timer = setTimeout(() => setTimed(false), ms);
    };
    const leave = () => {
      pauseAll();
      setAway(true);
    };
    const back = () => {
      if (document.visibilityState === "visible") setAway(false);
    };
    const onKey = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      const shot =
        k === "printscreen" ||
        k === "snapshot" ||
        (e.metaKey && e.shiftKey && ["3", "4", "5", "s"].includes(k)) ||
        (e.ctrlKey && e.shiftKey && k === "s") ||
        (e.ctrlKey && ["p", "s"].includes(k));
      if (shot) {
        cover(6000);
        try {
          void navigator.clipboard?.writeText("");
        } catch {
          /* sem permissão */
        }
      }
    };
    const onVis = () => (document.hidden ? leave() : back());
    const onMedia = (e: Event) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === "VIDEO" || t.tagName === "IMG" || t.closest?.(".no-save"))) e.preventDefault();
    };
    document.addEventListener("contextmenu", onMedia);
    document.addEventListener("dragstart", onMedia);
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("keyup", onKey, true);
    window.addEventListener("blur", leave);
    window.addEventListener("focus", back);
    window.addEventListener("pagehide", leave);
    window.addEventListener("pageshow", back);
    window.addEventListener("beforeprint", () => cover(6000));
    document.addEventListener("visibilitychange", onVis);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("keyup", onKey, true);
      window.removeEventListener("blur", leave);
      window.removeEventListener("focus", back);
      window.removeEventListener("pagehide", leave);
      window.removeEventListener("pageshow", back);
      document.removeEventListener("visibilitychange", onVis);
      document.removeEventListener("contextmenu", onMedia);
      document.removeEventListener("dragstart", onMedia);
    };
  }, [off]);

  if (off || !(timed || away)) return null;
  return <div className="fixed inset-0 z-[9999] bg-black" onClick={() => setAway(false)} aria-hidden />;
}
