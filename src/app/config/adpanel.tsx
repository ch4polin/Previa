"use client";

import { Msg } from "./msg";
import { useEffect, useState } from "react";
import { Save, Upload } from "lucide-react";
import { DEFAULT_PLAYER_CFG, type PlayerCfg } from "@/lib/player-shared";

const box = "rounded-xl border border-white/10 bg-[#141414] p-4 space-y-3";
const inp = "w-full px-3 py-2 rounded-lg bg-black/40 border border-white/10 text-sm";
const H = { "Content-Type": "application/json" };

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

export function PlayerPanel() {
  const [c, setC] = useState<PlayerCfg>(DEFAULT_PLAYER_CFG);
  const [loaded, setLoaded] = useState(false);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [up, setUp] = useState(false);

  useEffect(() => {
    fetch("/api/admin/player", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        if (!d.error) setC(d);
        setLoaded(true);
      })
      .catch(() => setLoaded(true));
  }, []);

  const ad = (p: Partial<PlayerCfg["ad"]>) => setC((x) => ({ ...x, ad: { ...x.ad, ...p } }));

  async function save() {
    setBusy(true);
    setMsg("");
    try {
      const r = await fetch("/api/admin/player", { method: "PUT", headers: H, body: JSON.stringify(c) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
      setC(j);
      setMsg("Configurações do player salvas");
    } catch (e) {
      setMsg("Erro: " + (e instanceof Error ? e.message : "falha ao salvar"));
    } finally {
      setBusy(false);
    }
  }

  async function upload(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0];
    e.target.value = "";
    if (!f) return;
    setUp(true);
    setMsg("");
    try {
      const fd = new FormData();
      fd.append("file", f);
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
      ad({ url: j.url, kind: j.type === "photo" ? "image" : "video" });
      setMsg("Anúncio enviado. Clique em Salvar para aplicar.");
    } catch (err) {
      setMsg("Erro no envio: " + (err instanceof Error ? err.message : "falha"));
    } finally {
      setUp(false);
    }
  }

  if (!loaded) return <div className={`${box} text-xs text-zinc-500`}>Carregando...</div>;

  return (
    <section className="space-y-4">
      <Msg text={msg} />

      <div className={box}>
        <h2 className="text-sm font-semibold">Anúncio antes dos vídeos</h2>
        <Toggle label="Ativar anúncio" hint="Toca antes de cada vídeo (fotos não têm anúncio)" value={c.ad.enabled} onChange={(v) => ad({ enabled: v })} />
        <div className="flex gap-2">
          {(["video", "image"] as const).map((k) => (
            <button key={k} onClick={() => ad({ kind: k })} className={`px-3 py-1.5 rounded-lg text-xs border ${c.ad.kind === k ? "bg-pink-600/20 border-pink-500/30 text-pink-300" : "border-white/10 text-zinc-400"}`}>
              {k === "video" ? "Vídeo" : "Imagem"}
            </button>
          ))}
        </div>
        <div className="flex gap-2">
          <input className={`${inp} flex-1 min-w-0`} placeholder="Link do anúncio (https://...) ou envie ao lado" value={c.ad.url} onChange={(e) => ad({ url: e.target.value })} />
          <label className="shrink-0 px-3 py-2 rounded-lg bg-white/5 hover:bg-white/10 text-sm cursor-pointer flex items-center gap-1.5">
            <Upload className="w-4 h-4" /> {up ? "Enviando..." : "Enviar"}
            <input type="file" accept="video/*,image/*" className="hidden" disabled={up} onChange={upload} />
          </label>
        </div>
        <input className={inp} placeholder="Link ao tocar no anúncio (opcional)" value={c.ad.click_url} onChange={(e) => ad({ click_url: e.target.value })} />
        <input className={inp} placeholder="Texto do selo (ex.: Anúncio)" maxLength={40} value={c.ad.label} onChange={(e) => ad({ label: e.target.value })} />
        <Toggle label="Permitir pular" value={c.ad.skippable} onChange={(v) => ad({ skippable: v })} />
        <div className="grid grid-cols-2 gap-2">
          <label className="text-[11px] text-zinc-500 space-y-1">
            Liberar “Pular” após (segundos)
            <input type="number" min={0} max={60} className={inp} value={c.ad.skip_after} onChange={(e) => ad({ skip_after: Number(e.target.value) })} />
          </label>
          <label className="text-[11px] text-zinc-500 space-y-1">
            Duração se for imagem (segundos)
            <input type="number" min={1} max={60} className={inp} value={c.ad.image_seconds} onChange={(e) => ad({ image_seconds: Number(e.target.value) })} />
          </label>
        </div>
        <div className="flex gap-2">
          {([["every", "Em todo vídeo"], ["session", "1 vez por visita"]] as const).map(([k, l]) => (
            <button key={k} onClick={() => ad({ frequency: k })} className={`px-3 py-1.5 rounded-lg text-xs border ${c.ad.frequency === k ? "bg-pink-600/20 border-pink-500/30 text-pink-300" : "border-white/10 text-zinc-400"}`}>
              {l}
            </button>
          ))}
        </div>
        <label className="text-[11px] text-zinc-500 space-y-1 block">
          Chance de aparecer antes do vídeo: <span className="text-pink-300 font-semibold">{c.ad.chance}%</span> (chance real com engajamento: {c.ad.chance_eff}%)
          <input type="range" min={0} max={100} value={c.ad.chance} onChange={(e) => ad({ chance: Number(e.target.value) })} className="w-full accent-pink-500" />
        </label>
        <p className="text-[11px] text-zinc-500">0% nunca aparece e 100% aparece sempre. Cliques e anúncios assistidos até o fim aumentam a chance real (até 2,5x, máximo 100%). Métricas no menu Anúncios.</p>
      </div>


      <div className={box}>
        <h2 className="text-sm font-semibold">Compartilhamento e proteção</h2>
        <Toggle label="Link público de compartilhar vídeo" hint="Gera um link /v/... que abre o vídeo sem precisar de acesso" value={c.share.enabled} onChange={(v) => setC({ ...c, share: { enabled: v } })} />
        <Toggle label="Bloquear download" hint="Remove o botão baixar e o menu de segurar/clicar com o botão direito" value={c.protection.anti_download} onChange={(v) => setC({ ...c, protection: { ...c.protection, anti_download: v } })} />
        <Toggle label="Anti-print" hint="Pausa e esconde o vídeo ao sair da tela, usar Print Screen ou imprimir" value={c.protection.anti_print} onChange={(v) => setC({ ...c, protection: { ...c.protection, anti_print: v } })} />
        <Toggle label="Marca d'água do visitante" hint="Logo quase transparente em movimento (com o código do usuário bem discreto), ajuda a identificar vazamentos" value={c.protection.watermark} onChange={(v) => setC({ ...c, protection: { ...c.protection, watermark: v } })} />
        <p className="text-[11px] text-zinc-500">Navegadores não conseguem impedir 100% gravação de tela ou captura externa; estas proteções dificultam e a marca d&apos;água identifica a origem.</p>
      </div>

      <button onClick={save} disabled={busy} className="btn-primary px-5 py-2.5 text-sm rounded-lg flex items-center gap-2 disabled:opacity-40">
        <Save className="w-4 h-4" /> {busy ? "Salvando..." : "Salvar configurações"}
      </button>
    </section>
  );
}
