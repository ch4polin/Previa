"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import MediaViewer, { type ViewerItem } from "@/components/player/MediaViewer";

type Data = { item: ViewerItem; likes: number; views: number };

export default function SharedVideoPage() {
  const { token } = useParams<{ token: string }>();
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!token) return;
    fetch(`/api/share/${encodeURIComponent(token)}`, { cache: "no-store" })
      .then(async (r) => {
        const d = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(d.error || "Vídeo indisponível");
        setData(d);
      })
      .catch((e) => setError(e instanceof Error ? e.message : "Vídeo indisponível"));
  }, [token]);

  if (error) {
    return (
      <div className="min-h-dvh bg-black text-white flex flex-col items-center justify-center gap-4 p-6 text-center">
        <p className="text-sm text-zinc-300">{error}</p>
        <a href="/" className="btn-primary px-5 py-2.5 text-sm">Ir para o VIPFlix</a>
      </div>
    );
  }
  if (!data) {
    return (
      <div className="min-h-dvh bg-black flex items-center justify-center">
        <div className="w-8 h-8 rounded-full border-2 border-pink-500 border-t-transparent animate-spin" />
      </div>
    );
  }
  return <MediaViewer items={[data.item]} index={0} standalone stats={{ likes: data.likes, views: data.views }} />;
}
