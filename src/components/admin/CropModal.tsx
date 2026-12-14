"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Crop, Loader2, Pause, Play, X } from "lucide-react";

type Box = { x: number; y: number; w: number; h: number };
const FULL: Box = { x: 0, y: 0, w: 1, h: 1 };
const ASPECTS: { id: string; ar: number | null }[] = [
  { id: "Livre", ar: null },
  { id: "16:9", ar: 16 / 9 },
  { id: "9:16", ar: 9 / 16 },
  { id: "1:1", ar: 1 },
  { id: "4:5", ar: 4 / 5 },
  { id: "3:4", ar: 3 / 4 },
];
const clamp = (n: number, a = 0, b = 1) => Math.min(b, Math.max(a, n));
const baseName = (n: string) => n.replace(/\.[^.]+$/, "") || "arquivo";
const fmt = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

/** Recorte de imagem/vídeo antes do envio. Devolve o arquivo cortado, o original ou null (cancelado). */
export default function CropModal({
  file,
  defaultAspect,
  onResult,
}: {
  file: File;
  defaultAspect?: string;
  onResult: (f: File | null) => void;
}) {
  const isVideo = file.type.startsWith("video/");
  const url = useMemo(() => URL.createObjectURL(file), [file]);
  useEffect(() => () => URL.revokeObjectURL(url), [url]);

  const [nat, setNat] = useState({ w: 0, h: 0 });
  const [box, setBox] = useState<Box>(FULL);
  const [aspect, setAspect] = useState(defaultAspect || "Livre");
  const [dur, setDur] = useState(0);
  const [range, setRange] = useState<[number, number]>([0, 0]);
  const [playing, setPlaying] = useState(false);
  const [busy, setBusy] = useState(false);
  const [prog, setProg] = useState(0);
  const [err, setErr] = useState("");

  const stage = useRef<HTMLDivElement>(null);
  const img = useRef<HTMLImageElement>(null);
  const vref = useRef<HTMLVideoElement>(null);
  const drag = useRef<{ h: string; start: { x: number; y: number }; box: Box } | null>(null);
  const cancel = useRef(false);

  const arOf = (id: string) => ASPECTS.find((a) => a.id === id)?.ar ?? null;

  function fit(id: string, w = nat.w, h = nat.h) {
    const ar = arOf(id);
    if (!ar || !w || !h) return setBox(FULL);
    // largura/altura normalizadas com a proporção em pixels
    let bw = 1;
    let bh = (bw * w) / (ar * h);
    if (bh > 1) {
      bh = 1;
      bw = (bh * ar * h) / w;
    }
    setBox({ x: (1 - bw) / 2, y: (1 - bh) / 2, w: bw, h: bh });
  }

  function pickAspect(id: string) {
    setAspect(id);
    fit(id);
  }

  const pt = (e: React.PointerEvent) => {
    const r = stage.current!.getBoundingClientRect();
    return { x: clamp((e.clientX - r.left) / r.width), y: clamp((e.clientY - r.top) / r.height) };
  };

  function resize(h: string, b: Box, p: { x: number; y: number }): Box {
    const ar = arOf(aspect);
    const left = h.includes("l");
    const top = h.includes("t");
    const ax = left ? b.x + b.w : b.x;
    const ay = top ? b.y + b.h : b.y;
    let w = Math.abs(p.x - ax);
    let hh = Math.abs(p.y - ay);
    if (ar && nat.w && nat.h) {
      const maxW = left ? ax : 1 - ax;
      const maxH = top ? ay : 1 - ay;
      w = Math.min(Math.max(w, 0.05), maxW);
      hh = (w * nat.w) / (ar * nat.h);
      if (hh > maxH) {
        hh = maxH;
        w = (hh * ar * nat.h) / nat.w;
      }
    } else {
      w = Math.max(w, 0.05);
      hh = Math.max(hh, 0.05);
    }
    return { x: left ? ax - w : ax, y: top ? ay - hh : ay, w, h: hh };
  }

  function onDown(e: React.PointerEvent<HTMLDivElement>) {
    const h = (e.target as HTMLElement).dataset.h;
    if (!h) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { h, start: pt(e), box };
  }
  function onMove(e: React.PointerEvent<HTMLDivElement>) {
    const d = drag.current;
    if (!d) return;
    const p = pt(e);
    if (d.h === "move") {
      setBox({
        ...d.box,
        x: clamp(d.box.x + p.x - d.start.x, 0, 1 - d.box.w),
        y: clamp(d.box.y + p.y - d.start.y, 0, 1 - d.box.h),
      });
    } else setBox(resize(d.h, d.box, p));
  }

  const isFull = box.w > 0.99 && box.h > 0.99;
  const trimmed = isVideo && (range[0] > 0.05 || range[1] < dur - 0.05);
  const nothing = isFull && !trimmed;

  function togglePreview() {
    const v = vref.current;
    if (!v) return;
    if (!v.paused) return v.pause();
    if (v.currentTime < range[0] || v.currentTime >= range[1] - 0.1) v.currentTime = range[0];
    void v.play().catch(() => {});
  }

  async function cropImage() {
    const el = img.current;
    if (!el) return null;
    const sw = Math.max(1, Math.round(box.w * nat.w));
    const sh = Math.max(1, Math.round(box.h * nat.h));
    const c = document.createElement("canvas");
    c.width = sw;
    c.height = sh;
    c.getContext("2d")!.drawImage(el, box.x * nat.w, box.y * nat.h, sw, sh, 0, 0, sw, sh);
    const png = file.type === "image/png";
    const blob: Blob | null = await new Promise((r) => c.toBlob(r, png ? "image/png" : "image/jpeg", 0.92));
    if (!blob) throw new Error("Não foi possível gerar o recorte");
    return new File([blob], `${baseName(file.name)}-recorte.${png ? "png" : "jpg"}`, { type: blob.type });
  }

  // Recorte de vídeo no navegador: regrava o trecho escolhido (tempo real) já recortado.
  async function cropVideo() {
    if (typeof MediaRecorder === "undefined") throw new Error("Este navegador não permite cortar vídeo");
    const v = document.createElement("video");
    v.src = url;
    v.playsInline = true;
    v.preload = "auto";
    await new Promise<void>((ok, bad) => {
      v.onloadedmetadata = () => ok();
      v.onerror = () => bad(new Error("Não foi possível abrir o vídeo"));
    });
    const sx = box.x * v.videoWidth;
    const sy = box.y * v.videoHeight;
    const sw = box.w * v.videoWidth;
    const sh = box.h * v.videoHeight;
    const scale = Math.min(1, 1920 / Math.max(sw, sh));
    const cw = Math.max(2, Math.round((sw * scale) / 2) * 2);
    const ch = Math.max(2, Math.round((sh * scale) / 2) * 2);
    const canvas = document.createElement("canvas");
    canvas.width = cw;
    canvas.height = ch;
    const g = canvas.getContext("2d")!;
    const stream = canvas.captureStream(30);

    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ac = new AC();
    try {
      const src = ac.createMediaElementSource(v);
      const dest = ac.createMediaStreamDestination();
      src.connect(dest); // áudio só para a gravação (não toca nos alto-falantes)
      dest.stream.getAudioTracks().forEach((t) => stream.addTrack(t));
      await ac.resume();
    } catch {
      /* segue sem áudio */
    }

    const mime =
      ["video/mp4;codecs=avc1.42E01E,mp4a.40.2", "video/mp4", "video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"].find((m) =>
        MediaRecorder.isTypeSupported(m)
      ) || "";
    const rec = new MediaRecorder(stream, { mimeType: mime || undefined, videoBitsPerSecond: 5_000_000 });
    const chunks: BlobPart[] = [];
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    const stopped = new Promise<void>((r) => (rec.onstop = () => r()));

    const [start, end] = range;
    v.currentTime = start;
    await new Promise<void>((r) => (v.onseeked = () => r()));
    rec.start(1000);
    await v.play();
    await new Promise<void>((done) => {
      const iv = setInterval(() => {
        g.drawImage(v, sx, sy, sw, sh, 0, 0, cw, ch);
        setProg(clamp((v.currentTime - start) / Math.max(0.1, end - start)));
        if (cancel.current || v.currentTime >= end - 0.04 || v.ended) {
          clearInterval(iv);
          done();
        }
      }, 33);
    });
    v.pause();
    rec.stop();
    await stopped;
    ac.close().catch(() => {});
    if (cancel.current) return null;
    const type = (mime.split(";")[0] || "video/webm").trim();
    return new File([new Blob(chunks, { type })], `${baseName(file.name)}-recorte.${type.includes("mp4") ? "mp4" : "webm"}`, { type });
  }

  async function confirm() {
    setErr("");
    setBusy(true);
    setProg(0);
    cancel.current = false;
    vref.current?.pause();
    try {
      const out = isVideo ? await cropVideo() : await cropImage();
      if (out) onResult(out);
      else setBusy(false);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Erro ao cortar");
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[300] bg-black/80 backdrop-blur-md flex items-center justify-center p-3">
      <div className="w-full max-w-2xl max-h-[96dvh] overflow-y-auto rounded-3xl bg-zinc-900/95 ring-1 ring-white/10 shadow-2xl p-4 sm:p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Crop className="w-5 h-5 text-pink-400" />
          <h3 className="flex-1 font-semibold">Cortar {isVideo ? "vídeo" : "imagem"}</h3>
          <button onClick={() => (busy ? (cancel.current = true) : onResult(null))} className="p-2 rounded-xl hover:bg-white/10" aria-label="Fechar">
            <X className="w-5 h-5 text-zinc-400" />
          </button>
        </div>

        <div className="flex justify-center rounded-2xl bg-black/60 p-2">
          <div
            ref={stage}
            className="relative inline-block overflow-hidden touch-none select-none"
            onPointerDown={onDown}
            onPointerMove={onMove}
            onPointerUp={() => (drag.current = null)}
            onPointerCancel={() => (drag.current = null)}
          >
            {isVideo ? (
              <video
                ref={vref}
                src={url}
                muted
                playsInline
                preload="metadata"
                className="block max-h-[48dvh] max-w-full"
                onLoadedMetadata={(e) => {
                  const v = e.currentTarget;
                  setNat({ w: v.videoWidth, h: v.videoHeight });
                  setDur(v.duration);
                  setRange([0, v.duration]);
                  fit(aspect, v.videoWidth, v.videoHeight);
                }}
                onPlay={() => setPlaying(true)}
                onPause={() => setPlaying(false)}
                onTimeUpdate={(e) => e.currentTarget.currentTime >= range[1] && e.currentTarget.pause()}
              />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                ref={img}
                src={url}
                alt=""
                draggable={false}
                className="block max-h-[48dvh] max-w-full"
                onLoad={(e) => {
                  const i = e.currentTarget;
                  setNat({ w: i.naturalWidth, h: i.naturalHeight });
                  fit(aspect, i.naturalWidth, i.naturalHeight);
                }}
              />
            )}
            <div
              data-h="move"
              className="absolute cursor-move ring-2 ring-white rounded-sm shadow-[0_0_0_9999px_rgba(0,0,0,0.62)]"
              style={{ left: `${box.x * 100}%`, top: `${box.y * 100}%`, width: `${box.w * 100}%`, height: `${box.h * 100}%` }}
            >
              {(["tl", "tr", "bl", "br"] as const).map((c) => (
                <span
                  key={c}
                  data-h={c}
                  className={`absolute w-6 h-6 bg-white rounded-md shadow ${c[0] === "t" ? "-top-3" : "-bottom-3"} ${c[1] === "l" ? "-left-3" : "-right-3"} ${
                    c === "tl" || c === "br" ? "cursor-nwse-resize" : "cursor-nesw-resize"
                  }`}
                />
              ))}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          {ASPECTS.map((a) => (
            <button
              key={a.id}
              onClick={() => pickAspect(a.id)}
              className={`h-8 px-3.5 rounded-full text-xs font-medium ring-1 transition ${
                aspect === a.id ? "bg-pink-500/15 text-pink-200 ring-pink-500/40" : "bg-white/5 text-zinc-300 ring-white/10 hover:bg-white/10"
              }`}
            >
              {a.id}
            </button>
          ))}
          <button onClick={() => fit(aspect)} className="h-8 px-3.5 rounded-full text-xs bg-white/5 text-zinc-300 ring-1 ring-white/10 hover:bg-white/10">
            Redefinir
          </button>
        </div>

        {isVideo && dur > 0 && (
          <div className="space-y-2 rounded-2xl bg-white/5 ring-1 ring-white/10 p-3">
            <div className="flex items-center gap-2 text-xs text-zinc-300">
              <button onClick={togglePreview} className="w-8 h-8 rounded-xl bg-white/10 flex items-center justify-center" aria-label="Prévia">
                {playing ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
              </button>
              <span className="tabular-nums">
                Trecho: {fmt(range[0])} – {fmt(range[1])} ({fmt(range[1] - range[0])})
              </span>
            </div>
            <label className="flex items-center gap-2 text-[11px] text-zinc-400">
              Início
              <input
                type="range"
                min={0}
                max={dur}
                step={0.1}
                value={range[0]}
                className="flex-1 accent-pink-500"
                onChange={(e) => {
                  const s = Math.min(Number(e.target.value), range[1] - 0.5);
                  setRange([Math.max(0, s), range[1]]);
                  if (vref.current) vref.current.currentTime = Math.max(0, s);
                }}
              />
            </label>
            <label className="flex items-center gap-2 text-[11px] text-zinc-400">
              Fim&nbsp;&nbsp;
              <input
                type="range"
                min={0}
                max={dur}
                step={0.1}
                value={range[1]}
                className="flex-1 accent-pink-500"
                onChange={(e) => {
                  const f = Math.max(Number(e.target.value), range[0] + 0.5);
                  setRange([range[0], Math.min(dur, f)]);
                  if (vref.current) vref.current.currentTime = Math.min(dur, f);
                }}
              />
            </label>
            <p className="text-[11px] text-zinc-500">O corte do vídeo é feito no navegador e leva o tempo do trecho escolhido. Mantenha esta aba aberta.</p>
          </div>
        )}

        {busy && (
          <div className="space-y-1.5">
            <div className="h-2 rounded-full bg-white/10 overflow-hidden">
              <div className="h-full bg-gradient-to-r from-pink-500 to-fuchsia-600 transition-[width]" style={{ width: `${Math.round(prog * 100)}%` }} />
            </div>
            <p className="text-xs text-zinc-400 flex items-center gap-2">
              <Loader2 className="w-3.5 h-3.5 animate-spin" /> Cortando… {Math.round(prog * 100)}%
            </p>
          </div>
        )}
        {err && <p className="text-xs text-red-300">{err}</p>}

        <div className="flex flex-col-reverse sm:flex-row gap-2 sm:justify-end">
          <button disabled={busy} onClick={() => onResult(null)} className="h-11 px-5 rounded-xl text-sm bg-white/5 ring-1 ring-white/10 hover:bg-white/10 disabled:opacity-40">
            Cancelar
          </button>
          <button disabled={busy} onClick={() => onResult(file)} className="h-11 px-5 rounded-xl text-sm bg-white/5 ring-1 ring-white/10 hover:bg-white/10 disabled:opacity-40">
            Enviar original
          </button>
          <button
            disabled={busy || nothing || !nat.w}
            onClick={confirm}
            className="h-11 px-5 rounded-xl text-sm font-semibold bg-gradient-to-r from-pink-500 to-fuchsia-600 shadow-lg shadow-pink-600/30 disabled:opacity-40"
          >
            Cortar e enviar
          </button>
        </div>
      </div>
    </div>
  );
}
