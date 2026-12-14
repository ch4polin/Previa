"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2, Trash2, Upload, X } from "lucide-react";
import Community from "./Community";
import ProfileSheet from "./ProfileSheet";

type Vid = { id: string; url: string; title: string | null; size: number };

/** Menu "Usuários": lista de membros (verificados primeiro) e envio dos vídeos do próprio usuário. */
export default function UsersModal({ onClose }: { onClose: () => void }) {
  const [who, setWho] = useState("");
  const [mine, setMine] = useState<Vid[]>([]);
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");
  const pick = useRef<HTMLInputElement>(null);

  const load = () =>
    fetch("/api/profile/video", { cache: "no-store" }).then((r) => r.json()).then((d) => setMine(Array.isArray(d.videos) ? d.videos : [])).catch(() => {});
  useEffect(() => {
    void load();
  }, []);

  async function upload(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f || busy) return;
    setMsg("");
    setBusy("Enviando vídeo…");
    try {
      const s = await fetch("/api/profile/video", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "sign", filename: f.name, size: f.size }) });
      const sd = await s.json().catch(() => ({}));
      if (!s.ok) throw new Error(sd.error || "Falha ao iniciar o envio");
      const fd = new FormData();
      fd.append("cacheControl", "31536000");
      fd.append("", f);
      const up = await fetch(sd.uploadUrl, { method: "PUT", body: fd });
      if (!up.ok) throw new Error("Falha no envio do vídeo");
      const c = await fetch("/api/profile/video", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "confirm", path: sd.path, size: f.size, title: f.name.replace(/\.[^.]+$/, "") }) });
      const cd = await c.json().catch(() => ({}));
      if (!c.ok) throw new Error(cd.error || "Falha ao salvar");
      setMsg("Vídeo enviado");
      await load();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "Erro no envio");
    } finally {
      setBusy("");
    }
  }

  async function remove(id: string) {
    if (!confirm("Apagar este vídeo?")) return;
    await fetch("/api/profile/video", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }) });
    await load();
  }

  return (
    <div className="fixed inset-0 z-[76] bg-black/60 backdrop-blur-sm flex items-end sm:items-center justify-center" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label="Usuários" onClick={(e) => e.stopPropagation()} className="feed-in w-full max-w-lg max-h-[92dvh] flex flex-col bg-[color:var(--tech-surface)] ring-1 ring-white/10 rounded-t-[28px] sm:rounded-[28px] overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-white/10">
          <p className="text-sm font-semibold">Usuários</p>
          <button onClick={onClose} aria-label="Fechar" className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-white/10"><X className="w-4 h-4" /></button>
        </div>
        <div className="overflow-y-auto p-4 space-y-5">
          <div className="rounded-2xl bg-white/[0.04] ring-1 ring-white/[0.06] p-3 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-sm font-semibold">Meus vídeos</p>
              <button onClick={() => pick.current?.click()} disabled={!!busy} className="h-9 px-4 rounded-full bg-[color:var(--tech-accent)] text-[#111214] text-xs font-bold flex items-center gap-1.5 disabled:opacity-50">
                {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />} {busy || "Enviar vídeo"}
              </button>
              <input ref={pick} type="file" accept="video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov,.m4v" className="hidden" onChange={upload} />
            </div>
            {msg && <p className="text-xs text-zinc-400" aria-live="polite">{msg}</p>}
            {!mine.length ? (
              <p className="text-xs text-zinc-500">Nenhum vídeo ainda. Até 20 vídeos de 300 MB (MP4, WEBM ou MOV), salvos na sua pasta.</p>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                {mine.map((v) => (
                  <div key={v.id} className="relative">
                    <video src={v.url} controls preload="metadata" playsInline className="w-full aspect-video rounded-xl bg-black object-cover" />
                    <button onClick={() => remove(v.id)} aria-label="Apagar vídeo" className="absolute top-1.5 right-1.5 w-7 h-7 rounded-full bg-black/70 flex items-center justify-center"><Trash2 className="w-3.5 h-3.5 text-rose-300" /></button>
                  </div>
                ))}
              </div>
            )}
          </div>
          <Community onOpen={setWho} refreshKey={0} />
        </div>
      </div>
      {who && <ProfileSheet name={who} onClose={() => setWho("")} />}
    </div>
  );
}
