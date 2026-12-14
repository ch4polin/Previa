"use client";

import { useState } from "react";
import { Camera, Loader2 } from "lucide-react";
import Avatar from "./Avatar";
import ImageAdjust from "./ImageAdjust";

export default function AvatarPicker({
  src,
  onChange,
  className = "w-14 h-14",
}: {
  src?: string | null;
  onChange: (url: string) => void;
  className?: string;
}) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const [file, setFile] = useState<File | null>(null);

  function pick(e: React.ChangeEvent<HTMLInputElement>) {
    setFile(e.target.files?.[0] || null);
    e.target.value = "";
  }

  async function send(body: Blob | null) {
    setFile(null);
    if (!body) return;
    setBusy(true);
    setErr("");
    try {
      const r = await fetch("/api/profile/avatar", { method: "POST", body });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error);
      onChange(d.avatar_url);
    } catch (x) {
      setErr((x as Error)?.message || "Não foi possível usar essa foto");
    } finally {
      setBusy(false);
    }
  }

  return (
    <span className="flex flex-col items-center gap-1 shrink-0">
      <label className="relative cursor-pointer" aria-label="Trocar foto de perfil">
        <Avatar src={src} className={className} />
        <span className="absolute -bottom-0.5 -right-0.5 w-6 h-6 rounded-full bg-pink-600 ring-2 ring-zinc-900 flex items-center justify-center">
          {busy ? <Loader2 className="w-3 h-3 animate-spin" /> : <Camera className="w-3 h-3" />}
        </span>
        <input type="file" accept="image/*" className="sr-only" onChange={pick} disabled={busy} />
      </label>
      {file && <ImageAdjust file={file} width={512} height={512} round onDone={send} />}
      {err && <span className="text-[10px] text-rose-400 max-w-24 text-center">{err}</span>}
    </span>
  );
}
