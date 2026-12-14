"use client";

import { Compass, Flame, Home, Menu, MessageSquare } from "lucide-react";

export type Tab = "feed" | "trending" | "explore" | "liked" | "forum";

const ITEMS: { id: Tab | "menu"; label: string; icon: typeof Home }[] = [
  { id: "feed", label: "Prévias", icon: Home },
  { id: "trending", label: "Em alta", icon: Flame },
  { id: "explore", label: "Feed", icon: Compass },
  { id: "forum", label: "Chat", icon: MessageSquare },
  { id: "menu", label: "Menu", icon: Menu },
];

/** Barra inferior: 4 atalhos + "Menu" (abre o menu geral). Tocar na aba ativa volta ao topo (Início também atualiza). */
export default function BottomNav({
  tab,
  onTab,
  onRetap,
  onMenu,
  menuOpen,
}: {
  tab: Tab;
  onTab: (t: Tab) => void;
  onRetap: (t: Tab) => void;
  onMenu: () => void;
  menuOpen: boolean;
}) {
  return (
    <nav
      aria-label="Navegação"
      className="fixed left-1/2 -translate-x-1/2 bottom-[calc(0.75rem+env(safe-area-inset-bottom))] z-40 w-[min(94vw,460px)] rounded-full bg-[color:var(--tech-surface)]/85 backdrop-blur-2xl ring-1 ring-white/10 shadow-2xl shadow-black/60"
    >
      <ul className="grid grid-cols-5 p-1.5">
        {ITEMS.map(({ id, label, icon: Icon }) => {
          const isMenu = id === "menu";
          const active = isMenu ? menuOpen : id === tab && !menuOpen;
          return (
            <li key={id}>
              <button
                onClick={() => (isMenu ? onMenu() : id === tab ? onRetap(id) : onTab(id))}
                aria-current={active && !isMenu ? "page" : undefined}
                aria-haspopup={isMenu ? "dialog" : undefined}
                aria-expanded={isMenu ? menuOpen : undefined}
                className={`relative w-full h-12 rounded-full flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition active:scale-95 ${
                  active ? "text-white bg-white/[0.07]" : "text-zinc-500 hover:text-zinc-300"
                }`}
              >
                <Icon className={`w-[18px] h-[18px] ${active ? "text-[color:var(--tech-accent)]" : ""}`} />
                <span>{label}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
