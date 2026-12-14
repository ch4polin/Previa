"use client";

import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, Folder, Loader2, X } from "lucide-react";

type Entry = { name: string; path: string; isFolder: boolean; url: string | null };
const IMG = /\.(png|jpe?g|webp|gif|avif)$/i;

/** Seletor de imagem: navega no bucket já carimbado (Users) e devolve a URL pública ao clicar. */
export function ImagePicker({ onPick, onClose, title = "Escolher imagem" }: { onPick: (url: string) => void; onClose: () => void; title?: string }) {
  const [bucket, setBucket] = useState("");
  const [prefix, setPrefix] = useState("");
  const [items, setItems] = useState<Entry[]>([]);
  const [busy, setBusy] = useState(true);
  const [err, setErr] = useState("");

  const load = useCallback(async (b: string, p: string) => {
    setBusy(true);
    setErr("");
    try {
      const r = await fetch(`/api/admin/supabase/storage?bucket=${encodeURIComponent(b)}&prefix=${encodeURIComponent(p)}`, { cache: "no-store" });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || "Falha ao listar");
      setItems((d.entries || []).filter((e: Entry) => e.isFolder || IMG.test(e.name)));
    } catch (e) {
      setErr("Erro: " + ((e as Error).message || "falha ao listar"));
      setItems([]);
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    fetch("/api/admin/avatar-bucket", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        if (!d.bucket) {
          setBusy(false);
          setErr("Nenhum bucket carimbado como Users. Carimbe um em Mídias e categorias.");
          return;
        }
        setBucket(d.bucket);
        void load(d.bucket, "");
      })
      .catch(() => {
        setBusy(false);
        setErr("Erro: não foi possível ler o carimbo Users");
      });
  }, [load]);

  const go = (p: string) => {
    setPrefix(p);
    void load(bucket, p);
  };
  const up = () => go(prefix.split("/").slice(0, -1).join("/"));

  return (
    <div className="fixed inset-0 z-[100] bg-black/70 flex items-end sm:items-center justify-center p-0 sm:p-4" onClick={onClose}>
      <div className="w-full sm:max-w-lg max-h-[85dvh] flex flex-col rounded-t-2xl sm:rounded-2xl bg-[#141414] ring-1 ring-white/10" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center gap-2 p-3 border-b border-white/10">
          {prefix && (
            <button onClick={up} aria-label="Voltar" className="p-1.5 rounded-lg bg-white/5">
              <ArrowLeft className="w-4 h-4" />
            </button>
          )}
          <p className="flex-1 text-sm font-semibold truncate">
            {title} <span className="text-xs text-zinc-500 font-normal">{bucket}/{prefix}</span>
          </p>
          <button onClick={onClose} aria-label="Fechar" className="p-1.5 rounded-lg bg-white/5">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-3 overflow-y-auto">
          {busy && <Loader2 className="w-5 h-5 animate-spin mx-auto text-zinc-400" />}
          {err && <p className="text-xs text-red-300">{err}</p>}
          {!busy && !err && items.length === 0 && <p className="text-xs text-zinc-500">Pasta sem imagens.</p>}
          <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
            {items.map((e) =>
              e.isFolder ? (
                <button key={e.path} onClick={() => go(e.path)} className="aspect-square rounded-xl bg-white/5 ring-1 ring-white/10 flex flex-col items-center justify-center gap-1 text-[10px] text-zinc-300 p-1">
                  <Folder className="w-6 h-6 text-amber-300" />
                  <span className="truncate max-w-full">{e.name}</span>
                </button>
              ) : (
                <button key={e.path} onClick={() => e.url && onPick(e.url)} className="aspect-square rounded-xl overflow-hidden ring-1 ring-white/10 hover:ring-pink-400/60">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={e.url || ""} alt={e.name} loading="lazy" className="w-full h-full object-cover" />
                </button>
              )
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
