"use client";

import { Msg } from "./msg";
import { useCallback, useEffect, useState } from "react";
import { Pencil, Plus, RotateCcw, Save, Trash2, Upload } from "lucide-react";

const box = "rounded-xl border border-white/10 bg-[#141414] p-4 space-y-3";
const inp = "w-full px-3 py-2 rounded-lg bg-black/40 border border-white/10 text-sm";
const H = { "Content-Type": "application/json" };

type Camp = {
  id: string;
  name: string;
  advertiser: string | null;
  avatar_url: string | null;
  kind: string;
  media_url: string | null;
  text: string | null;
  cta_label: string | null;
  click_url: string | null;
  chance: number;
  chance_eff: number;
  boost: number;
  ctr: number;
  enabled: number;
  starts_at: string | null;
  ends_at: string | null;
  impressions: number;
  clicks: number;
  likes: number;
  comments: number;
  shares: number;
  saves: number;
  completes: number;
  skips: number;
};
type Data = { cfg: { enabled: boolean; every: number }; campaigns: Camp[]; player: (Camp & { enabled: boolean | number }) | null };
type Form = { id: string; name: string; advertiser: string; avatar_url: string; kind: "image" | "video"; media_url: string; text: string; cta_label: string; click_url: string; chance: number; enabled: boolean; starts_at: string; ends_at: string };

const EMPTY: Form = { id: "", name: "", advertiser: "", avatar_url: "", kind: "image", media_url: "", text: "", cta_label: "Saiba mais", click_url: "", chance: 50, enabled: true, starts_at: "", ends_at: "" };

function Toggle({ label, hint, value, onChange }: { label: string; hint?: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <button type="button" onClick={() => onChange(!value)} className="w-full flex items-center justify-between gap-3 text-left py-1.5">
      <span>
        <span className="block text-sm text-zinc-200">{label}</span>
        {hint && <span className="block text-[11px] text-zinc-500">{hint}</span>}
      </span>
      <span className={`shrink-0 w-10 h-6 rounded-full p-0.5 transition ${value ? "bg-pink-600" : "bg-white/10"}`}>
        <span className={`block w-5 h-5 rounded-full bg-white transition ${value ? "translate-x-4" : ""}`} />
      </span>
    </button>
  );
}

const Stat = ({ l, v }: { l: string; v: string | number }) => (
  <div className="rounded-lg bg-white/[0.04] px-2 py-1.5 text-center">
    <p className="text-sm font-semibold tabular-nums">{v}</p>
    <p className="text-[10px] text-zinc-500">{l}</p>
  </div>
);

export function AnunciosPanel() {
  const [d, setD] = useState<Data | null>(null);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [up, setUp] = useState("");
  const [f, setF] = useState<Form | null>(null);
  const [cfg, setCfg] = useState({ enabled: true, every: 5 });

  const load = useCallback(async () => {
    try {
      const r = await fetch("/api/admin/ads", { cache: "no-store" });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
      setD(j);
      setCfg(j.cfg);
    } catch (e) {
      setMsg("Erro: " + (e instanceof Error ? e.message : "falha ao carregar"));
    }
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  async function call(method: "POST" | "PUT", body: unknown, ok: string) {
    setBusy(true);
    setMsg("");
    try {
      const r = await fetch("/api/admin/ads", { method, headers: H, body: JSON.stringify(body) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
      setMsg(ok);
      await load();
      return true;
    } catch (e) {
      setMsg("Erro: " + (e instanceof Error ? e.message : "falha"));
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function upload(e: React.ChangeEvent<HTMLInputElement>, field: "media_url" | "avatar_url") {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !f) return;
    setUp(field);
    setMsg("");
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("target", "ads");
      const r = await fetch("/api/admin/upload", { method: "POST", body: fd });
      const t = await r.text();
      let j: { url?: string; type?: string; error?: string } = {};
      try {
        j = JSON.parse(t);
      } catch {
        /* resposta não era JSON */
      }
      if (!r.ok || !j.url) throw new Error(j.error || t.slice(0, 160) || `HTTP ${r.status}`);
      setF((x) => (x ? { ...x, [field]: j.url as string, ...(field === "media_url" ? { kind: j.type === "photo" ? "image" : "video" } : {}) } : x));
      setMsg("Arquivo enviado. Clique em Salvar anúncio para aplicar.");
    } catch (err) {
      setMsg("Erro no envio: " + (err instanceof Error ? err.message : "falha"));
    } finally {
      setUp("");
    }
  }

  const edit = (c: Camp) =>
    setF({
      id: c.id,
      name: c.name,
      advertiser: c.advertiser || "",
      avatar_url: c.avatar_url || "",
      kind: c.kind === "video" ? "video" : "image",
      media_url: c.media_url || "",
      text: c.text || "",
      cta_label: c.cta_label || "Saiba mais",
      click_url: c.click_url || "",
      chance: c.chance,
      enabled: !!c.enabled,
      starts_at: c.starts_at || "",
      ends_at: c.ends_at || "",
    });

  if (!d) return <div className={`${box} text-xs text-zinc-500`}>{msg || "Carregando..."}</div>;
  const p = d.player;

  return (
    <section className="space-y-4">
      <Msg text={msg} />

      <div className={box}>
        <h2 className="text-sm font-semibold">Anúncios no feed (estilo Instagram)</h2>
        <Toggle label="Mostrar anúncios no feed" hint="Aparecem entre os posts, com selo “Anúncio · Patrocinado”" value={cfg.enabled} onChange={(v) => setCfg({ ...cfg, enabled: v })} />
        <label className="text-[11px] text-zinc-500 space-y-1 block">
          Contador: um espaço de anúncio a cada quantos posts (1 a 50)
          <input type="number" min={1} max={50} className={inp} value={cfg.every} onChange={(e) => setCfg({ ...cfg, every: Number(e.target.value) })} />
        </label>
        <p className="text-[11px] text-zinc-500">
          Em cada espaço, cada anúncio é sorteado pela chance real: chance base (0 a 100%) × engajamento. Curtir, comentar, compartilhar, salvar e clicar aumentam a chance (até 2,5x, máximo 100%). Chance 0 nunca aparece.
        </p>
        <button disabled={busy} onClick={() => void call("PUT", cfg, "Contador salvo")} className="btn-primary px-4 py-2 text-sm rounded-lg flex items-center gap-2 disabled:opacity-40">
          <Save className="w-4 h-4" /> Salvar contador
        </button>
      </div>

      {p && (
        <div className={box}>
          <h2 className="text-sm font-semibold">AD dos vídeos (antes de cada vídeo)</h2>
          <p className="text-[11px] text-zinc-500">
            {p.enabled ? "Ativo" : "Desligado"} · chance base {p.chance}% · chance real {p.chance_eff}% · engajamento {p.boost}x. Arquivo, pular e chance são configurados em AD e Player.
          </p>
          <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
            <Stat l="Impressões" v={p.impressions} />
            <Stat l="Cliques" v={p.clicks} />
            <Stat l="CTR" v={`${p.ctr}%`} />
            <Stat l="Assistidos" v={p.completes} />
            <Stat l="Pulados" v={p.skips} />
          </div>
        </div>
      )}

      <div className={box}>
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-semibold flex-1">Campanhas do feed</h2>
          {!f && (
            <button onClick={() => setF({ ...EMPTY })} className="px-3 py-1.5 rounded-lg bg-pink-600/20 border border-pink-500/30 text-pink-300 text-xs flex items-center gap-1.5">
              <Plus className="w-3.5 h-3.5" /> Novo anúncio
            </button>
          )}
        </div>

        {f && (
          <div className="rounded-lg border border-white/10 p-3 space-y-3 bg-black/20">
            <input className={inp} placeholder="Nome da campanha (interno)" maxLength={80} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
            <input className={inp} placeholder="Nome do anunciante (aparece no anúncio)" maxLength={60} value={f.advertiser} onChange={(e) => setF({ ...f, advertiser: e.target.value })} />
            <div className="flex gap-2">
              <input className={`${inp} flex-1 min-w-0`} placeholder="Foto do anunciante (link ou envie)" value={f.avatar_url} onChange={(e) => setF({ ...f, avatar_url: e.target.value })} />
              <label className="shrink-0 px-3 py-2 rounded-lg bg-white/5 hover:bg-white/10 text-sm cursor-pointer flex items-center gap-1.5">
                <Upload className="w-4 h-4" /> {up === "avatar_url" ? "..." : "Enviar"}
                <input type="file" accept="image/*" className="hidden" disabled={!!up} onChange={(e) => void upload(e, "avatar_url")} />
              </label>
            </div>
            <div className="flex gap-2">
              {(["image", "video"] as const).map((k) => (
                <button key={k} type="button" onClick={() => setF({ ...f, kind: k })} className={`px-3 py-1.5 rounded-lg text-xs border ${f.kind === k ? "bg-pink-600/20 border-pink-500/30 text-pink-300" : "border-white/10 text-zinc-400"}`}>
                  {k === "video" ? "Vídeo" : "Imagem"}
                </button>
              ))}
            </div>
            <div className="flex gap-2">
              <input className={`${inp} flex-1 min-w-0`} placeholder="Mídia do anúncio (link ou envie)" value={f.media_url} onChange={(e) => setF({ ...f, media_url: e.target.value })} />
              <label className="shrink-0 px-3 py-2 rounded-lg bg-white/5 hover:bg-white/10 text-sm cursor-pointer flex items-center gap-1.5">
                <Upload className="w-4 h-4" /> {up === "media_url" ? "Enviando..." : "Enviar"}
                <input type="file" accept="video/*,image/*" className="hidden" disabled={!!up} onChange={(e) => void upload(e, "media_url")} />
              </label>
            </div>
            <textarea className={`${inp} min-h-[72px]`} placeholder="Texto do anúncio" maxLength={2000} value={f.text} onChange={(e) => setF({ ...f, text: e.target.value })} />
            <div className="grid grid-cols-2 gap-2">
              <input className={inp} placeholder="Botão (ex.: Saiba mais)" maxLength={30} value={f.cta_label} onChange={(e) => setF({ ...f, cta_label: e.target.value })} />
              <input className={inp} placeholder="Link do botão (https://...)" value={f.click_url} onChange={(e) => setF({ ...f, click_url: e.target.value })} />
            </div>
            <label className="text-[11px] text-zinc-500 space-y-1 block">
              Chance de aparecer: <span className="text-pink-300 font-semibold">{f.chance}%</span>
              <input type="range" min={0} max={100} value={f.chance} onChange={(e) => setF({ ...f, chance: Number(e.target.value) })} className="w-full accent-pink-500" />
            </label>
            <div className="grid grid-cols-2 gap-2">
              <label className="text-[11px] text-zinc-500 space-y-1">
                Começa em (opcional)
                <input type="datetime-local" className={inp} value={f.starts_at ? f.starts_at.slice(0, 16) : ""} onChange={(e) => setF({ ...f, starts_at: e.target.value ? new Date(e.target.value).toISOString() : "" })} />
              </label>
              <label className="text-[11px] text-zinc-500 space-y-1">
                Termina em (opcional)
                <input type="datetime-local" className={inp} value={f.ends_at ? f.ends_at.slice(0, 16) : ""} onChange={(e) => setF({ ...f, ends_at: e.target.value ? new Date(e.target.value).toISOString() : "" })} />
              </label>
            </div>
            <Toggle label="Campanha ativa" value={f.enabled} onChange={(v) => setF({ ...f, enabled: v })} />
            <div className="flex gap-2">
              <button
                disabled={busy || !!up}
                onClick={async () => {
                  if (await call("POST", { action: "save", ...f }, "Anúncio salvo")) setF(null);
                }}
                className="btn-primary px-4 py-2 text-sm rounded-lg flex items-center gap-2 disabled:opacity-40"
              >
                <Save className="w-4 h-4" /> {busy ? "Salvando..." : "Salvar anúncio"}
              </button>
              <button onClick={() => setF(null)} className="px-4 py-2 text-sm rounded-lg bg-white/5">
                Cancelar
              </button>
            </div>
          </div>
        )}

        {!d.campaigns.length && !f && <p className="text-xs text-zinc-500">Nenhum anúncio criado ainda.</p>}

        {d.campaigns.map((c) => (
          <div key={c.id} className="rounded-lg border border-white/10 p-3 space-y-2">
            <div className="flex items-center gap-2">
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold truncate">{c.name}</p>
                <p className="text-[11px] text-zinc-500">
                  Chance base {c.chance}% · real {c.chance_eff}% (engajamento {c.boost}x) · {c.enabled ? "ativo" : "pausado"}
                </p>
              </div>
              <button onClick={() => void call("POST", { action: "toggle", id: c.id, enabled: !c.enabled }, c.enabled ? "Anúncio pausado" : "Anúncio ativado")} className={`px-2.5 py-1 rounded-full text-[11px] border ${c.enabled ? "bg-pink-600/20 border-pink-500/30 text-pink-300" : "border-white/10 text-zinc-400"}`}>
                {c.enabled ? "Ativo" : "Pausado"}
              </button>
              <button onClick={() => edit(c)} aria-label="Editar" className="w-8 h-8 rounded-full bg-white/5 flex items-center justify-center">
                <Pencil className="w-3.5 h-3.5" />
              </button>
              <button onClick={() => void call("POST", { action: "reset_stats", id: c.id }, "Métricas zeradas")} aria-label="Zerar métricas" className="w-8 h-8 rounded-full bg-white/5 flex items-center justify-center">
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={() => {
                  if (confirm(`Apagar o anúncio "${c.name}"?`)) void call("POST", { action: "delete", id: c.id }, "Anúncio apagado");
                }}
                aria-label="Apagar"
                className="w-8 h-8 rounded-full bg-white/5 text-rose-300 flex items-center justify-center"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
            <div className="grid grid-cols-4 sm:grid-cols-7 gap-2">
              <Stat l="Impressões" v={c.impressions} />
              <Stat l="Cliques" v={c.clicks} />
              <Stat l="CTR" v={`${c.ctr}%`} />
              <Stat l="Curtidas" v={c.likes} />
              <Stat l="Comentários" v={c.comments} />
              <Stat l="Compart." v={c.shares} />
              <Stat l="Salvos" v={c.saves} />
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
