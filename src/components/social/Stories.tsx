"use client";

import { useCallback, useEffect, useState } from "react";
import { Plus, Trash2, X } from "lucide-react";
import { timeAgo } from "./types";
import Avatar from "./Avatar";
import { STATUS, type Status } from "@/lib/roles";

type Item = { id: string; media_url: string; media_type: string; caption: string | null; created_at: string };
export type StoryGroup = { name: string; avatar_url: string | null; verified: number; mine: boolean; status?: Status; items: Item[] };

/** Faixa de stories (24 h) no topo do feed, como no Facebook: "+" cria, cada círculo é um usuário com story e a bolinha mostra a disponibilidade. */
export default function Stories({ canPost, reloadKey = 0, onCreate }: { canPost: boolean; reloadKey?: number; onCreate?: () => void }) {
  const [groups, setGroups] = useState<StoryGroup[]>([]);
  const [open, setOpen] = useState<number | null>(null);
  const [canDelete, setCanDelete] = useState(false);

  const load = useCallback(async () => {
    try {
      const d = await (await fetch("/api/social/stories", { cache: "no-store" })).json();
      setGroups(d.groups || []);
      setCanDelete(!!d.can_delete);
    } catch { /* próximo ciclo */ }
  }, []);
  useEffect(() => {
    void load();
    const t = setInterval(() => { if (!document.hidden) void load(); }, 30000);
    return () => clearInterval(t);
  }, [load, reloadKey]);

  if (!canPost && !groups.length) return null;
  return (
    <div>
      <div className="flex gap-3 overflow-x-auto scrollbar-none -mx-1 px-1 pb-1">
        {canPost && (
          <button type="button" onClick={onCreate} aria-label="Criar story ou post" className="shrink-0 w-[68px] text-center active:scale-95 transition">
            <span className="relative block w-[62px] h-[62px] mx-auto rounded-full bg-white/[0.05] ring-1 ring-white/15 flex items-center justify-center">
              <Plus className="w-6 h-6 text-[color:var(--tech-accent)]" />
            </span>
            <span className="block mt-1 text-[10px] text-zinc-400 truncate">Criar</span>
          </button>
        )}
        {groups.map((g, i) => {
          const st = STATUS[g.status || "offline"];
          return (
            <button key={g.name + i} type="button" onClick={() => setOpen(i)} className="shrink-0 w-[68px] text-center active:scale-95 transition">
              <span className="relative block w-[62px] h-[62px] mx-auto">
                <span className="block w-full h-full rounded-full p-[2.5px] bg-gradient-to-tr from-[color:var(--tech-accent)] via-pink-500 to-orange-400">
                  <span className="block w-full h-full rounded-full bg-[#111214] p-[2px]">
                    <span className="block w-full h-full rounded-full bg-zinc-800 overflow-hidden">
                      <Avatar src={g.avatar_url} className="w-full h-full" />
                    </span>
                  </span>
                </span>
                <span role="img" aria-label={st.label} title={st.label} className={`absolute bottom-0 right-0 w-4 h-4 rounded-full ${st.dot} ring-2 ring-[#111214]`} />
              </span>
              <span className="block mt-1 text-[10px] text-zinc-300 truncate">{g.mine ? "Você" : g.name}</span>
            </button>
          );
        })}
      </div>
      {open !== null && groups[open] && (
        <StoryViewer
          group={groups[open]}
          canDelete={canDelete}
          onClose={() => setOpen(null)}
          onNextGroup={() => (open + 1 < groups.length ? setOpen(open + 1) : setOpen(null))}
          onPrevGroup={() => setOpen(open > 0 ? open - 1 : null)}
          onChanged={() => void load()}
        />
      )}
    </div>
  );
}

function StoryViewer({ group, canDelete, onClose, onNextGroup, onPrevGroup, onChanged }: { group: StoryGroup; canDelete: boolean; onClose: () => void; onNextGroup: () => void; onPrevGroup: () => void; onChanged: () => void }) {
  const [idx, setIdx] = useState(0);
  const [pct, setPct] = useState(0);
  const item = group.items[idx];
  const isVideo = item?.media_type === "video";

  const next = useCallback(() => (idx + 1 < group.items.length ? setIdx(idx + 1) : onNextGroup()), [idx, group.items.length, onNextGroup]);
  const prev = useCallback(() => (idx > 0 ? setIdx(idx - 1) : onPrevGroup()), [idx, onPrevGroup]);

  useEffect(() => { setIdx(0); }, [group]);
  useEffect(() => {
    setPct(0);
    if (!item || isVideo) return;
    const start = Date.now();
    const t = setInterval(() => {
      const p = ((Date.now() - start) / 5000) * 100;
      if (p >= 100) { clearInterval(t); next(); } else setPct(p);
    }, 60);
    return () => clearInterval(t);
  }, [item, isVideo, next]);

  async function remove() {
    if (!item || !confirm("Apagar este story?")) return;
    await fetch("/api/social/stories", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: item.id }) });
    onChanged();
    onClose();
  }
  if (!item) return null;
  return (
    <div className="fixed inset-0 z-[95] bg-black flex flex-col" role="dialog" aria-modal="true" aria-label="Story">
      <div className="absolute top-0 inset-x-0 z-10 px-3 pt-[calc(0.5rem+env(safe-area-inset-top))] space-y-2 bg-gradient-to-b from-black/70 to-transparent pb-6">
        <div className="flex gap-1">
          {group.items.map((it, i) => (
            <span key={it.id} className="h-[3px] flex-1 rounded-full bg-white/30 overflow-hidden">
              <span className="block h-full bg-white" style={{ width: i < idx ? "100%" : i === idx ? `${isVideo ? 100 : pct}%` : "0%" }} />
            </span>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <span className="w-8 h-8 rounded-full bg-zinc-800 overflow-hidden">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {group.avatar_url ? <img src={group.avatar_url} alt="" className="w-full h-full object-cover" /> : null}
          </span>
          <p className="text-sm font-semibold flex-1 truncate">@{group.name} <span className="text-[11px] font-normal text-zinc-300">{timeAgo(item.created_at)}</span></p>
          {(group.mine || canDelete) && <button onClick={() => void remove()} aria-label="Apagar" className="w-9 h-9 rounded-full bg-white/10 flex items-center justify-center"><Trash2 className="w-4 h-4" /></button>}
          <button onClick={onClose} aria-label="Fechar" className="w-9 h-9 rounded-full bg-white/10 flex items-center justify-center"><X className="w-5 h-5" /></button>
        </div>
      </div>
      <div className="flex-1 min-h-0 flex items-center justify-center">
        {isVideo ? (
          <video key={item.id} src={item.media_url} autoPlay playsInline onEnded={next} className="max-h-full max-w-full" />
        ) : (
          // eslint-disable-next-line @next/next/no-img-element
          <img key={item.id} src={item.media_url} alt="" className="max-h-full max-w-full object-contain" />
        )}
      </div>
      {item.caption && <p className="absolute bottom-[calc(1.5rem+env(safe-area-inset-bottom))] inset-x-4 text-center text-sm text-white drop-shadow">{item.caption}</p>}
      <button aria-label="Anterior" onClick={prev} className="absolute left-0 top-20 bottom-16 w-1/3" />
      <button aria-label="Próximo" onClick={next} className="absolute right-0 top-20 bottom-16 w-2/3" />
    </div>
  );
}
