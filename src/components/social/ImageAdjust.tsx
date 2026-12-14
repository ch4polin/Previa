"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

const MAX_BYTES = 500 * 1024;

/** Arrastar e ajustar (zoom) antes do envio. Devolve exatamente a área mostrada na moldura. */
export default function ImageAdjust({ file, width, height, round = false, onDone }: { file: File; width: number; height: number; round?: boolean; onDone: (b: Blob | null) => void }) {
  const [url, setUrl] = useState("");
  const [nat, setNat] = useState({ w: 0, h: 0 });
  const [zoom, setZoom] = useState(1);
  const [pos, setPos] = useState({ x: 0.5, y: 0.5 }); // centro do recorte, em fração da imagem
  const img = useRef<HTMLImageElement>(null);
  const frame = useRef<HTMLDivElement>(null);
  const points = useRef(new Map<number, { x: number; y: number }>());

  useEffect(() => {
    const u = URL.createObjectURL(file);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);

  // Área visível em pixels da imagem original
  const ar = width / height;
  const cw = nat.w ? Math.min(nat.w, nat.h * ar) / zoom : 0;
  const ch = cw / ar;
  const clampPos = (x: number, y: number) => {
    const mx = nat.w ? cw / nat.w / 2 : 0.5;
    const my = nat.h ? ch / nat.h / 2 : 0.5;
    return { x: Math.min(1 - mx, Math.max(mx, x)), y: Math.min(1 - my, Math.max(my, y)) };
  };
  const c = clampPos(pos.x, pos.y);
  const setZ = (z: number) => setZoom(Math.min(4, Math.max(1, z)));

  function move(e: React.PointerEvent) {
    const prev = points.current.get(e.pointerId);
    if (!prev || !nat.w || !frame.current) return;
    const other = [...points.current].find(([id]) => id !== e.pointerId)?.[1];
    points.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (other) {
      // pinça com dois dedos
      const before = Math.hypot(prev.x - other.x, prev.y - other.y);
      if (before) setZ((zoom * Math.hypot(e.clientX - other.x, e.clientY - other.y)) / before);
      return;
    }
    const k = cw / frame.current.clientWidth;
    setPos(clampPos(c.x - ((e.clientX - prev.x) * k) / nat.w, c.y - ((e.clientY - prev.y) * k) / nat.h));
  }

  function save() {
    if (!img.current || !cw) return;
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const g = canvas.getContext("2d")!;
    g.fillStyle = "#000";
    g.fillRect(0, 0, width, height);
    g.drawImage(img.current, c.x * nat.w - cw / 2, c.y * nat.h - ch / 2, cw, ch, 0, 0, width, height);
    const out = (q: number) => canvas.toBlob((b) => (b && b.size > MAX_BYTES && q > 0.4 ? out(q - 0.15) : onDone(b)), "image/jpeg", q);
    out(0.9);
  }

  return createPortal(
    <div className="fixed inset-0 z-[300] bg-black/90 flex items-center justify-center p-4" onClick={(e) => e.stopPropagation()}>
      <div role="dialog" aria-modal="true" aria-label="Ajustar imagem" className="w-full max-w-md space-y-4">
        <p className="text-center text-sm font-semibold">Arraste e ajuste</p>
        <div
          ref={frame}
          className={`relative mx-auto overflow-hidden touch-none select-none cursor-move bg-zinc-900 ring-2 ring-white/70 ${round ? "w-72 max-w-full rounded-full" : "w-full rounded-2xl"}`}
          style={{ aspectRatio: `${width} / ${height}` }}
          onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); points.current.set(e.pointerId, { x: e.clientX, y: e.clientY }); }}
          onPointerMove={move}
          onPointerUp={(e) => points.current.delete(e.pointerId)}
          onPointerCancel={(e) => points.current.delete(e.pointerId)}
          onWheel={(e) => setZ(zoom - e.deltaY / 500)}
        >
          {url && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              ref={img}
              src={url}
              alt=""
              draggable={false}
              onLoad={(e) => setNat({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
              onError={() => onDone(null)}
              className="absolute max-w-none pointer-events-none"
              style={cw ? { width: `${(nat.w / cw) * 100}%`, left: `${50 - ((c.x * nat.w) / cw) * 100}%`, top: `${50 - ((c.y * nat.h) / ch) * 100}%` } : { opacity: 0 }}
            />
          )}
        </div>
        <input type="range" min={1} max={4} step={0.01} value={zoom} onChange={(e) => setZ(Number(e.target.value))} aria-label="Zoom" className="w-full accent-pink-500" />
        <div className="flex gap-2">
          <button onClick={() => onDone(null)} className="flex-1 h-11 rounded-full bg-white/10 text-sm">Cancelar</button>
          <button onClick={save} disabled={!nat.w} className="flex-1 h-11 rounded-full bg-pink-600 text-sm font-semibold disabled:opacity-40">Salvar</button>
        </div>
      </div>
    </div>,
    document.body
  );
}
