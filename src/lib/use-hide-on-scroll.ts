"use client";

import { useEffect, useState } from "react";

/** true = esconder o cabeçalho (rolando para baixo); volta a aparecer ao rolar para cima ou no topo. */
export function useHideOnScroll(threshold = 8, offset = 72): boolean {
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    let last = window.scrollY;
    let raf = 0;
    const onScroll = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        const y = Math.max(0, window.scrollY);
        const d = y - last;
        if (y <= 8) setHidden(false);
        else if (d > threshold && y > offset) setHidden(true);
        else if (d < -threshold) setHidden(false);
        if (Math.abs(d) > threshold || y <= 8) last = y;
      });
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [threshold, offset]);
  return hidden;
}
