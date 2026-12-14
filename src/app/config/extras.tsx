"use client";

import { useEffect, useState } from "react";
import { Copy, ImageIcon, Link2, Loader2 } from "lucide-react";
import { Msg } from "./msg";

const box = "rounded-xl border border-white/10 bg-[#141414] p-4 space-y-2";

export function ShareLinkCard() {
  const [url, setUrl] = useState("");
  const [copied, setCopied] = useState(false);
  useEffect(() => setUrl(location.origin + "/"), []);

  return (
    <div className={box}>
      <p className="text-sm font-semibold flex items-center gap-2">
        <Link2 className="w-4 h-4 text-pink-400" /> Link de divulgação
      </p>
      <div className="flex gap-2">
        <input readOnly value={url} onFocus={(e) => e.currentTarget.select()} className="flex-1 min-w-0 h-10 px-3 rounded-lg bg-black/40 border border-white/10 text-sm" />
        <button
          onClick={() =>
            navigator.clipboard.writeText(url).then(() => {
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            })
          }
          className="btn-primary px-4 text-sm flex items-center gap-2"
        >
          <Copy className="w-4 h-4" /> {copied ? "Copiado" : "Copiar"}
        </button>
      </div>
    </div>
  );
}

type StampInfo = { id: string; label: string; folder: string; what: string };
type Probe = { bucket: string; ok: boolean; steps: { name: string; ok: boolean; note: string }[] };

/** Todos os carimbos (bucket = banco de mídias de cada tipo de arquivo), com teste real de gravar/ler/apagar. */
export function StampsCard() {
  const [info, setInfo] = useState<{ connected: boolean; stamps: StampInfo[]; current: Record<string, string> } | null>(null);
  const [res, setRes] = useState<Record<string, Probe>>({});
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");

  const load = async () => {
    const r = await fetch("/api/admin/stamps", { cache: "no-store" });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || "Falha ao carregar carimbos");
    setInfo(d);
  };
  useEffect(() => { load().catch((e) => setMsg("Erro: " + e.message)); }, []);

  async function test(stamp?: string) {
    setBusy(stamp ? "t-" + stamp : "t-all");
    try {
      const r = await fetch("/api/admin/stamps", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "test", stamp }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || "Falha no teste");
      setRes((cur) => ({ ...cur, ...d.results }));
      const bad = Object.values(d.results as Record<string, Probe>).filter((p) => !p.ok).length;
      setMsg(bad ? `Erro: ${bad} carimbo(s) com falha` : "Todos os carimbos testados estão funcionando");
    } catch (e) {
      setMsg("Erro: " + (e as Error).message);
    } finally {
      setBusy("");
    }
  }

  if (!info) return <div className={box}><Msg text={msg} /></div>;
  return (
    <div className={box}>
      <div className="flex items-center gap-2">
        <p className="text-sm font-semibold flex items-center gap-2 flex-1"><ImageIcon className="w-4 h-4 text-pink-400" /> Carimbos (bancos de mídia)</p>
        <button onClick={() => void test()} disabled={!!busy || !info.connected} className="px-3 py-1.5 rounded-lg text-xs bg-white/5 ring-1 ring-white/10 flex items-center gap-1.5 disabled:opacity-40">
          {busy === "t-all" && <Loader2 className="w-3.5 h-3.5 animate-spin" />} Testar todos
        </button>
      </div>
      <p className="text-[11px] text-zinc-500">O D1 guarda os dados e links; cada tipo de arquivo vai para o bucket nativo dele (fixo no código).</p>
      {!info.connected && <p className="text-xs text-amber-300">Conecte o Supabase para ativar os buckets.</p>}
      <div className="space-y-2">
        {info.stamps.map((s) => {
          const cur = info.current[s.id] || "";
          const p = res[s.id];
          return (
            <div key={s.id} className="rounded-xl border border-white/10 bg-white/[0.02] p-2.5 space-y-1.5">
              <div className="flex items-center gap-2">
                <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${p ? (p.ok ? "bg-emerald-400" : "bg-red-500") : cur ? "bg-sky-400" : "bg-zinc-600"}`} />
                <p className="text-sm font-semibold flex-1">{s.label} <span className="text-[10px] font-normal text-zinc-500">{s.folder}</span></p>
                <button onClick={() => void test(s.id)} disabled={!!busy || !cur} className="text-[11px] px-2 py-1 rounded-lg bg-white/5 disabled:opacity-40 flex items-center gap-1">
                  {busy === "t-" + s.id && <Loader2 className="w-3 h-3 animate-spin" />} Testar
                </button>
              </div>
              <p className="text-[10px] text-zinc-500">{s.what}</p>
              <p className="text-xs rounded-lg bg-black/40 border border-white/10 px-2 py-2">{cur} <span className="text-zinc-500">· nativo</span></p>
              {p && (
                <ul className="text-[10px] space-y-0.5">
                  {p.steps.map((st, i) => <li key={i} className={st.ok ? "text-emerald-300" : "text-red-300"}>{st.ok ? "✔" : "✘"} {st.name}{st.ok ? "" : ` — ${st.note}`}</li>)}
                </ul>
              )}
            </div>
          );
        })}
      </div>
      <Msg text={msg} className="text-[11px] text-pink-300" />
    </div>
  );
}
