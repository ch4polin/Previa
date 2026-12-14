"use client";

import { useCallback, useEffect, useState } from "react";
import { Copy, Plus, Save, Trash2 } from "lucide-react";

/* eslint-disable @typescript-eslint/no-explicit-any */
const box = "rounded-xl border border-white/10 bg-[#141414] p-4 space-y-3";
const inp = "w-full px-3 py-2 rounded-lg bg-black/40 border border-white/10 text-sm";
const H = { "Content-Type": "application/json" };

async function call(method: string, body?: unknown, qs = "") {
  const r = await fetch("/api/admin/landing-pages" + qs, { method, headers: H, body: body ? JSON.stringify(body) : undefined, cache: "no-store" });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || "HTTP " + r.status);
  return d;
}

/** Várias landings, cada uma com slug único (ex.: /maria), perfil, textos e botões próprios. */
export default function LandingPagesEditor(p: {
  uploading: string;
  handleUpload: (e: any, onDone: (url: string) => void, label: string, aspect?: string) => void;
}) {
  const [pages, setPages] = useState<any[]>([]);
  const [open, setOpen] = useState("");
  const [slug, setSlug] = useState("");
  const [name, setName] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setPages((await call("GET")).pages || []);
    } catch (e) {
      setMsg("Erro: " + (e as Error).message);
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const run = async (fn: () => Promise<string | void>) => {
    setBusy(true);
    setMsg("");
    try {
      const m = await fn();
      if (m) setMsg(m);
    } catch (e) {
      setMsg("Erro: " + (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const patch = (id: string, v: any) => setPages((l) => l.map((x) => (x.id === id ? { ...x, ...v } : x)));
  const link = (s: string) => (typeof window !== "undefined" ? window.location.origin : "") + "/" + s;

  const create = () => run(async () => {
    const d = await call("POST", { slug, profile_name: name || "VIPFlix" });
    setSlug("");
    setName("");
    await load();
    setOpen(d.page.id);
    return "Landing criada: /" + d.page.slug;
  });
  const save = (pg: any) => run(async () => {
    const d = await call("PUT", pg);
    await load();
    return "Salva: /" + d.page.slug;
  });
  const clone = (pg: any) => {
    const raw = prompt(`Slug da cópia de /${pg.slug}:`, pg.slug + "-2");
    if (!raw || !raw.trim()) return;
    void run(async () => {
      const d = await call("POST", { slug: raw, clone_from: pg.id });
      await load();
      setOpen(d.page.id);
      return "Clonada: /" + d.page.slug;
    });
  };
  const remove = (pg: any) => {
    if (!confirm(`Excluir a landing /${pg.slug}?`)) return;
    void run(async () => {
      await call("DELETE", undefined, "?id=" + encodeURIComponent(pg.id));
      await load();
      return "Landing excluída";
    });
  };

  return (
    <div className={box}>
      <h3 className="text-sm font-semibold">Landings com slug</h3>
      <p className="text-[11px] text-zinc-500">Cada landing abre em /slug (único). O botão principal abre as prévias, igual à landing principal.</p>
      <div className="flex gap-2">
        <input className={inp} placeholder="slug (ex.: maria)" value={slug} onChange={(e) => setSlug(e.target.value)} />
        <input className={inp} placeholder="Título" value={name} onChange={(e) => setName(e.target.value)} />
        <button onClick={() => void create()} disabled={busy || !slug.trim()} className="btn-primary px-3 rounded-lg shrink-0"><Plus className="w-4 h-4" /></button>
      </div>
      {msg && <p className="text-xs text-pink-300">{msg}</p>}
      {pages.map((pg) => (
        <div key={pg.id} className="rounded-xl border border-white/10 bg-white/[0.02]">
          <button onClick={() => setOpen(open === pg.id ? "" : pg.id)} className="w-full flex items-center gap-2 px-3 py-2 text-left text-sm">
            <span className="flex-1 min-w-0 truncate font-medium">/{pg.slug} <span className="text-zinc-500 font-normal">· {pg.profile_name}</span></span>
            <span className={`text-[10px] ${pg.is_active ? "text-emerald-400" : "text-zinc-500"}`}>{pg.is_active ? "Ativa" : "Desativada"}</span>
          </button>
          {open === pg.id && (
            <div className="p-3 pt-0 space-y-2">
              <label className="block text-[11px] text-zinc-400">Slug (único)
                <input className={inp} value={pg.slug} onChange={(e) => patch(pg.id, { slug: e.target.value })} />
              </label>
              <div className="flex items-center gap-2 text-[11px] text-zinc-400">
                <span className="truncate flex-1">{link(pg.slug)}</span>
                <button onClick={() => { void navigator.clipboard?.writeText(link(pg.slug)); setMsg("Link copiado"); }} className="p-1.5 rounded-lg bg-white/5"><Copy className="w-3.5 h-3.5" /></button>
              </div>
              <label className="block text-[11px] text-zinc-400">Título<input className={inp} value={pg.profile_name || ""} onChange={(e) => patch(pg.id, { profile_name: e.target.value })} /></label>
              <label className="block text-[11px] text-zinc-400">Foto (URL)<input className={inp} value={pg.profile_photo_url || ""} onChange={(e) => patch(pg.id, { profile_photo_url: e.target.value })} /></label>
              <label className="inline-flex px-3 py-2 rounded-lg bg-white/5 hover:bg-white/10 text-sm cursor-pointer">
                {p.uploading === "photo" ? "Enviando..." : "Enviar foto"}
                <input type="file" accept="image/*" className="hidden" disabled={!!p.uploading} onChange={(e) => p.handleUpload(e, (url) => patch(pg.id, { profile_photo_url: url }), "photo", "1:1")} />
              </label>
              <label className="block text-[11px] text-zinc-400">Selo<input className={inp} maxLength={60} value={pg.badge_text || ""} onChange={(e) => patch(pg.id, { badge_text: e.target.value })} /></label>
              <label className="block text-[11px] text-zinc-400">Botão principal (abre as prévias)<input className={inp} maxLength={30} value={pg.cta_title || ""} onChange={(e) => patch(pg.id, { cta_title: e.target.value })} /></label>
              <div className="space-y-1.5">
                <p className="text-[11px] text-zinc-400">Botões extras</p>
                {(pg.buttons || []).map((b: any, i: number) => (
                  <div key={i} className="flex gap-1.5">
                    <input className={inp} placeholder="Texto" value={b.title} onChange={(e) => patch(pg.id, { buttons: pg.buttons.map((x: any, j: number) => (j === i ? { ...x, title: e.target.value } : x)) })} />
                    <input className={inp} placeholder="https://..." value={b.url} onChange={(e) => patch(pg.id, { buttons: pg.buttons.map((x: any, j: number) => (j === i ? { ...x, url: e.target.value } : x)) })} />
                    <button onClick={() => patch(pg.id, { buttons: pg.buttons.filter((_: any, j: number) => j !== i) })} className="p-2 text-zinc-400 hover:text-red-400"><Trash2 className="w-4 h-4" /></button>
                  </div>
                ))}
                <button onClick={() => patch(pg.id, { buttons: [...(pg.buttons || []), { title: "", url: "", icon: "link" }] })} className="px-3 py-1.5 text-xs rounded-lg bg-white/5 flex items-center gap-1.5"><Plus className="w-3.5 h-3.5" /> Botão</button>
              </div>
              <label className="block text-[11px] text-zinc-400">Prévia (texto abaixo do botão)<input className={inp} maxLength={200} value={pg.preview_text || ""} onChange={(e) => patch(pg.id, { preview_text: e.target.value })} /></label>
              <label className="block text-[11px] text-zinc-400">Rodapé<input className={inp} maxLength={300} value={pg.footer_text || ""} onChange={(e) => patch(pg.id, { footer_text: e.target.value })} /></label>
              <label className="block text-[11px] text-zinc-400">Termos<input className={inp} maxLength={100} value={pg.terms_text || ""} onChange={(e) => patch(pg.id, { terms_text: e.target.value })} /></label>
              <label className="flex items-center gap-2 text-xs text-zinc-300"><input type="checkbox" checked={!!pg.is_active} onChange={(e) => patch(pg.id, { is_active: e.target.checked })} /> Landing ativa</label>
              <div className="flex gap-2">
                <button onClick={() => void save(pg)} disabled={busy} className="btn-primary flex-1 px-3 py-2 text-sm rounded-lg flex items-center justify-center gap-2"><Save className="w-4 h-4" /> Salvar</button>
                <button onClick={() => clone(pg)} disabled={busy} className="px-3 py-2 text-sm rounded-lg bg-white/5 flex items-center gap-1.5"><Copy className="w-4 h-4" /> Clonar</button>
                <button onClick={() => remove(pg)} disabled={busy} className="px-3 py-2 text-sm rounded-lg border border-red-500/30 text-red-300">Excluir</button>
              </div>
            </div>
          )}
        </div>
      ))}
      {!pages.length && <p className="text-xs text-zinc-500">Nenhuma landing com slug ainda.</p>}
    </div>
  );
}
