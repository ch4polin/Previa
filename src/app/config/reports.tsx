"use client";

import { useCallback, useEffect, useState } from "react";
import { REPORT_REASONS, type ReportReason } from "@/lib/report";

type Row = { media_id: string; total: number; reasons: string | null; hidden: number };

export default function ReportsPanel() {
  const [items, setItems] = useState<Row[] | null>(null);

  const load = useCallback(() => {
    fetch("/api/admin/reports", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => setItems(d.items || []))
      .catch(() => setItems([]));
  }, []);
  useEffect(load, [load]);

  async function act(media: string, action: "hide" | "restore" | "dismiss") {
    const r = await fetch("/api/admin/reports", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ media, action }) });
    if (r.ok) load();
  }

  const btn = "h-8 px-3 rounded-lg text-xs bg-white/10 hover:bg-white/20";
  return (
    <section className="space-y-2">
      {items && !items.length && <p className="text-sm text-zinc-500">Nenhuma denúncia.</p>}
      {items?.map((i) => (
        <div key={i.media_id} className="rounded-xl border border-white/10 bg-[#141414] p-3 space-y-2">
          <p className="text-sm break-all">{i.media_id}</p>
          <p className="text-[11px] text-zinc-400">
            {i.total} denúncia(s) · {(i.reasons || "").split(",").map((r) => REPORT_REASONS[r as ReportReason]).filter(Boolean).join(", ")}
            {i.hidden ? " · OCULTO" : ""}
          </p>
          <div className="flex gap-2">
            {i.hidden ? (
              <button className={btn} onClick={() => act(i.media_id, "restore")}>Restaurar</button>
            ) : (
              <>
                <button className={btn} onClick={() => act(i.media_id, "hide")}>Ocultar</button>
                <button className={btn} onClick={() => act(i.media_id, "dismiss")}>Descartar</button>
              </>
            )}
          </div>
        </div>
      ))}
    </section>
  );
}
