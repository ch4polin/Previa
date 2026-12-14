"use client";

import { useState } from "react";
import Image from "next/image";
import { Loader2 } from "lucide-react";
import PasswordFields, { passwordError } from "@/components/auth/PasswordFields";

/** Após revogação de senha: força criação de nova senha (nome já existe). */
export default function SetPasswordGate({ name, onDone }: { name: string; onDone: () => void }) {
  const [pass, setPass] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const pe = passwordError(pass, confirm);
    if (pe || busy) {
      setErr(pe);
      return;
    }
    setBusy(true);
    setErr("");
    try {
      const r = await fetch("/api/profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, password: pass, confirm }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || "Erro ao salvar senha");
      onDone();
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : "Erro de conexão");
      setBusy(false);
    }
  }

  return (
    <div className="app-tech fixed inset-0 z-[90] flex items-center justify-center p-4" role="dialog" aria-modal="true">
      <div className="w-full max-w-[360px] rounded-[28px] bg-[color:var(--tech-surface)] ring-1 ring-white/10 shadow-2xl p-6 space-y-4">
        <Image src="/logo-vp.png" alt="VIPFlix" width={120} height={52} className="mx-auto object-contain" />
        <p className="text-center text-sm text-zinc-300">
          Conta <span className="font-semibold text-white">@{name}</span>
        </p>
        <p className="text-center text-xs text-zinc-500">Sua senha foi revogada. Crie uma nova senha para continuar.</p>
        <form onSubmit={submit} className="space-y-3">
          <PasswordFields pass={pass} confirm={confirm} onPass={setPass} onConfirm={setConfirm} />
          {err && <p className="text-xs text-center text-rose-400">{err}</p>}
          <button type="submit" disabled={busy || !!passwordError(pass, confirm)} className="btn-primary w-full h-14 text-base font-semibold disabled:opacity-40 flex items-center justify-center gap-2">
            {busy && <Loader2 className="w-5 h-5 animate-spin" />} Salvar senha
          </button>
        </form>
      </div>
    </div>
  );
}
