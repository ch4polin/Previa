"use client";

import { Check, Lock } from "lucide-react";
import { FRAME_IDS, frameRequirement, frameUnlocked } from "@/lib/frames";

/** Endereço da imagem da moldura, ou null se o id não for de uma moldura em imagem. */
export function frameUrl(id?: string | null): string | null {
  return id && FRAME_IDS.includes(id) ? `/molduras/${id.slice(4)}.png` : null;
}

/** Moldura por cima do avatar: o pai precisa ser `relative` e ter o tamanho do avatar. */
export function FrameOverlay({ id, height }: { id?: string | null; height?: number }) {
  const src = frameUrl(id);
  if (!src) return null;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={src} alt="" aria-hidden draggable={false} className="pointer-events-none absolute left-1/2 top-1/2 max-w-none -translate-x-1/2 -translate-y-1/2 object-contain" style={height ? { height, width: "auto" } : { width: "140%", height: "140%" }} />
  );
}

/** Escolha de moldura do próprio perfil: as bloqueadas mostram o que falta para liberar. */
export function FramePicker({ value, role, level, onPick, busy }: { value?: string | null; role?: string | null; level: number; onPick: (id: string) => void; busy?: boolean }) {
  const opts = [{ id: "frame_none", label: "Nenhuma" }, ...FRAME_IDS.map((id) => ({ id, label: id.slice(4).replace("moldura_", "").replace("_", " ") }))];
  const cur = value && frameUrl(value) ? value : "frame_none";
  return (
    <div className="grid grid-cols-4 gap-2">
      {opts.map((o) => {
        const on = cur === o.id;
        const src = frameUrl(o.id);
        const open = !src || frameUnlocked(o.id, role, level);
        return (
          <button key={o.id} type="button" disabled={busy || !open} onClick={() => onPick(o.id)} aria-pressed={on} aria-label={`Moldura ${o.label}${open ? "" : ` (${frameRequirement(o.id)})`}`}
            className={`relative aspect-square rounded-2xl bg-white/[0.04] ring-1 flex items-center justify-center p-1.5 ${on ? "ring-2 ring-pink-400" : "ring-white/[0.06]"} ${open ? "hover:bg-white/[0.06] disabled:opacity-60" : "cursor-not-allowed"}`}>
            {src ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={src} alt="" loading="lazy" draggable={false} className={`w-full h-full object-contain ${open ? "" : "opacity-30 grayscale"}`} />
            ) : (
              <span className="text-[10px] text-zinc-400">Nenhuma</span>
            )}
            {!open && (
              <span className="absolute inset-x-0 bottom-1 flex flex-col items-center gap-0.5 text-[9px] font-semibold text-zinc-300">
                <Lock className="w-3 h-3" />{frameRequirement(o.id)}
              </span>
            )}
            {on && <Check className="absolute top-1 right-1 w-3.5 h-3.5 text-pink-300" />}
          </button>
        );
      })}
    </div>
  );
}
