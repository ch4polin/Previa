"use client";

import { useEffect, useState } from "react";
import Image from "next/image";

interface PreloaderProps {
  visible: boolean;
  /** "pink" = landing · "tech" = dashboard (mesma estrutura, só muda logo e fundo) */
  variant?: "pink" | "tech";
}

/** Tela de carregamento: apenas a logo. Some com fade quando `visible` vira false. */
export default function Preloader({ visible, variant = "pink" }: PreloaderProps) {
  const [mounted, setMounted] = useState(true);

  useEffect(() => {
    if (visible) {
      setMounted(true);
      return;
    }
    const t = setTimeout(() => setMounted(false), 600);
    return () => clearTimeout(t);
  }, [visible]);

  if (!mounted) return null;

  const tech = variant === "tech";
  return (
    <div
      className={`${tech ? "app-tech bg-[#111214]" : "bg-[#0a0a0a]"} fixed inset-0 z-[100] flex items-center justify-center transition-opacity duration-500 ease-out ${
        visible ? "opacity-100" : "opacity-0 pointer-events-none"
      }`}
      aria-label="Carregando"
      role="status"
    >
      <Image
        src={tech ? "/logo-vp.png" : "/logo.png"}
        alt=""
        width={tech ? 132 : 180}
        height={58}
        priority
        draggable={false}
        className={`object-contain select-none preload-logo ${tech ? "" : "drop-shadow-[0_0_20px_rgba(255,45,149,0.5)]"}`}
      />
    </div>
  );
}
