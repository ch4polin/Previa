"use client";

import { useEffect, useState } from "react";
import { Eye, EyeOff, Plus, Save, Trash2 } from "lucide-react";
import { ShareLinkCard } from "./extras";
import LandingPagesEditor from "./landing-pages-editor";

/* eslint-disable @typescript-eslint/no-explicit-any */
const box = "rounded-xl border border-white/10 bg-[#141414] p-4 space-y-3";
const inp = "w-full px-3 py-2 rounded-lg bg-black/40 border border-white/10 text-sm";
const H = { "Content-Type": "application/json" };
const DEF = {
  landing_badge: "CONTEÚDO EXCLUSIVO",
  landing_preview: "Prévia grátis de 5 minutos · sem cadastro",
  footer_text: "OnlyFans - Privacy - FatalFans - Fansly - XVideos RED",
  landing_terms: "Termos · Remoção de conteúdo",
};

/** Tudo da landing em um só lugar, na mesma ordem da página (exceto a logo, que é fixa). */
export default function LandingEditor(p: {
  settings: { profile_name: string; profile_photo_url: string };
  setSettings: (fn: (s: any) => any) => void;
  uploading: string;
  handleUpload: (e: any, onDone: (url: string) => void, label: string, aspect?: string) => void;
  buttons: any[];
  btnForm: { title: string; url: string; icon: string };
  setBtnForm: (v: any) => void;
  iconOptions: { v: string; l: string }[];
  addButton: () => void;
  toggleButton: (b: any) => void;
  deleteButton: (id: string) => void;
  reload: () => Promise<void> | void;
}) {
  const [kv, setKv] = useState(DEF);
  const [edits, setEdits] = useState<Record<string, { title: string; url: string }>>({});
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetch("/api/admin/kv", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => setKv({ ...DEF, ...Object.fromEntries(Object.keys(DEF).map((k) => [k, typeof d[k] === "string" ? d[k] : (DEF as any)[k]])) }))
      .catch(() => {});
  }, []);

  const val = (b: any) => edits[b.id] ?? { title: b.title || "", url: b.url || "" };

  async function putProfile(photo: string) {
    const r = await fetch("/api/admin/landing", { method: "PUT", headers: H, body: JSON.stringify({ profile_name: p.settings.profile_name, profile_photo_url: photo }) });
    if (!r.ok) throw new Error(((await r.json().catch(() => ({}))) as any).error || "falha ao salvar");
  }

  async function saveAll() {
    setBusy(true);
    setMsg("");
    try {
      await putProfile(p.settings.profile_photo_url);
      const k = await fetch("/api/admin/kv", { method: "POST", headers: H, body: JSON.stringify(kv) });
      if (!k.ok) throw new Error("falha ao salvar textos");
      for (const b of p.buttons) {
        const e = edits[b.id];
        if (!e) continue;
        const r = await fetch("/api/admin/landing", { method: "PATCH", headers: H, body: JSON.stringify({ id: b.id, title: e.title, ...(b.is_special ? {} : { url: e.url }) }) });
        if (!r.ok) throw new Error("falha ao salvar botão");
      }
      setEdits({});
      await p.reload();
      setMsg("Landing salva");
    } catch (e) {
      setMsg("Erro: " + (e instanceof Error ? e.message : String(e)));
    } finally {
      setBusy(false);
    }
  }

  const sec = (n: number, t: string, body: React.ReactNode) => (
    <div className={box}>
      <h3 className="text-sm font-semibold">{n}. {t}</h3>
      {body}
    </div>
  );

  return (
    <section className="space-y-4">
      {sec(1, "Selo", <input className={inp} maxLength={60} value={kv.landing_badge} onChange={(e) => setKv({ ...kv, landing_badge: e.target.value })} />)}

      {sec(2, "Logo (fixa, não editável)", (
        // eslint-disable-next-line @next/next/no-img-element
        <img src="/logo.png" alt="" className="h-12 object-contain" />
      ))}

      {sec(3, "Foto", (
        <div className="flex gap-3 items-start">
          <div className="w-20 h-20 rounded-full overflow-hidden ring-2 ring-pink-500/50 shrink-0 bg-black/40 flex items-center justify-center text-xl font-bold">
            {p.settings.profile_photo_url
              // eslint-disable-next-line @next/next/no-img-element
              ? <img key={p.settings.profile_photo_url} src={p.settings.profile_photo_url} alt="" className="w-full h-full object-cover" referrerPolicy="no-referrer" onError={(e) => { (e.target as HTMLImageElement).style.display = "none"; setMsg("A foto salva não carrega: confira se o bucket está público."); }} />
              : (p.settings.profile_name || "V").charAt(0).toUpperCase()}
          </div>
          <div className="flex-1 min-w-0 space-y-2">
            <input className={inp} placeholder="URL da foto ou envie ao lado" value={p.settings.profile_photo_url} onChange={(e) => p.setSettings((s) => ({ ...s, profile_photo_url: e.target.value }))} />
            <label className="inline-flex px-3 py-2 rounded-lg bg-white/5 hover:bg-white/10 text-sm cursor-pointer">
              {p.uploading === "photo" ? "Enviando..." : "Enviar foto"}
              <input
                type="file"
                accept="image/*"
                className="hidden"
                disabled={!!p.uploading}
                onChange={(e) =>
                  p.handleUpload(e, async (url) => {
                    p.setSettings((s) => ({ ...s, profile_photo_url: url }));
                    try {
                      await putProfile(url); // grava na hora: a landing já mostra a foto nova
                      setMsg("Foto enviada e salva na landing");
                    } catch (err) {
                      setMsg("Foto enviada, mas não salvou: " + (err instanceof Error ? err.message : String(err)));
                    }
                  }, "photo", "1:1")
                }
              />
            </label>
          </div>
        </div>
      ))}

      {sec(4, "Título", <input className={inp} value={p.settings.profile_name} onChange={(e) => p.setSettings((s) => ({ ...s, profile_name: e.target.value }))} />)}

      {sec(5, "Botão", (
        <div className="space-y-2">
          {p.buttons.map((b) => (
            <div key={b.id} className="rounded-xl border border-white/10 bg-white/[0.02] p-2.5 space-y-2">
              <div className="flex items-center gap-2">
                <input className={inp} placeholder="Texto do botão" value={val(b).title} onChange={(e) => setEdits({ ...edits, [b.id]: { ...val(b), title: e.target.value } })} />
                <button onClick={() => p.toggleButton(b)} className="p-2 rounded-lg hover:bg-white/5 text-zinc-400" title="Mostrar/ocultar">
                  {b.is_active ? <Eye className="w-4 h-4 text-green-400" /> : <EyeOff className="w-4 h-4" />}
                </button>
                {!b.is_special && (
                  <button onClick={() => p.deleteButton(b.id)} className="p-2 rounded-lg hover:bg-white/5 text-zinc-400 hover:text-red-400"><Trash2 className="w-4 h-4" /></button>
                )}
              </div>
              {b.is_special
                ? <p className="text-[11px] text-zinc-500">Botão principal: abre as prévias.</p>
                : <input className={inp} placeholder="Link (https://...)" value={val(b).url} onChange={(e) => setEdits({ ...edits, [b.id]: { ...val(b), url: e.target.value } })} />}
            </div>
          ))}
          <div className="grid sm:grid-cols-3 gap-2 pt-1">
            <input className={inp} placeholder="Novo botão: título" value={p.btnForm.title} onChange={(e) => p.setBtnForm({ ...p.btnForm, title: e.target.value })} />
            <input className={inp} placeholder="Link (https://...)" value={p.btnForm.url} onChange={(e) => p.setBtnForm({ ...p.btnForm, url: e.target.value })} />
            <select className={inp} value={p.btnForm.icon} onChange={(e) => p.setBtnForm({ ...p.btnForm, icon: e.target.value })}>
              {p.iconOptions.map((o) => <option key={o.v} value={o.v}>{o.l}</option>)}
            </select>
          </div>
          <button onClick={p.addButton} className="px-3 py-2 text-sm rounded-lg bg-white/5 hover:bg-white/10 flex items-center gap-2"><Plus className="w-4 h-4" /> Adicionar botão</button>
        </div>
      ))}

      {sec(6, "Prévia (texto abaixo do botão)", <input className={inp} maxLength={200} value={kv.landing_preview} onChange={(e) => setKv({ ...kv, landing_preview: e.target.value })} />)}

      {sec(7, "Rodapé", (
        <>
          <input className={inp} maxLength={300} value={kv.footer_text} onChange={(e) => setKv({ ...kv, footer_text: e.target.value })} />
          <input className={inp} maxLength={100} value={kv.landing_terms} onChange={(e) => setKv({ ...kv, landing_terms: e.target.value })} />
        </>
      ))}

      <button onClick={() => void saveAll()} disabled={busy} className="btn-primary w-full px-4 py-3 text-sm rounded-xl flex items-center justify-center gap-2">
        <Save className="w-4 h-4" /> {busy ? "Salvando..." : "Salvar landing"}
      </button>
      {msg && <p className="text-xs text-pink-300">{msg}</p>}
      <LandingPagesEditor uploading={p.uploading} handleUpload={p.handleUpload} />
      <ShareLinkCard />
    </section>
  );
}
