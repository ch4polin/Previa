"use client";

import { useState } from "react";
import Image from "next/image";
import { AtSign, KeyRound, Loader2, Lock } from "lucide-react";
import AvatarPicker from "./AvatarPicker";
import UsernameForm from "./UsernameForm";
import ChatLauncher from "@/components/access/ChatLauncher";

type Mode = "create" | "login";

/** Modal centralizado: criar conta (usuário + senha) ou entrar em outro aparelho. Chat sempre disponível. */
export default function UsernameGate({ onDone }: { onDone: (name: string) => void }) {
  const [mode, setMode] = useState<Mode>("create");
  const [photo, setPhoto] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [pass, setPass] = useState("");
  const [token, setToken] = useState("");
  const [useToken, setUseToken] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  async function login(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setErr("");
    try {
      let body: Record<string, string>;
      if (useToken || (token.trim() && !name.trim())) {
        const t = (token.trim() || name.trim()).replace(/\s/g, "");
        if (!t) throw new Error("Informe o token");
        body = { token: t };
        if (pass) body.password = pass;
      } else {
        if (!name.trim() || !pass) throw new Error("Informe usuário e senha");
        body = { name: name.trim(), password: pass };
      }
      const r = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || "Não foi possível entrar");
      if (d.sessionId) localStorage.setItem("vf_token", d.sessionId);
      location.replace("/dashboard");
    } catch (e2) {
      setErr(e2 instanceof Error ? e2.message : "Erro de conexão");
      setBusy(false);
    }
  }

  const tab = (m: Mode, label: string) => (
    <button type="button" onClick={() => { setMode(m); setErr(""); }} aria-pressed={mode === m} className={`flex-1 h-9 rounded-full text-[13px] font-medium transition ${mode === m ? "bg-white text-black" : "text-zinc-400 hover:text-white"}`}>
      {label}
    </button>
  );
  const field = "flex items-center gap-2 h-11 px-4 rounded-full bg-white/[0.04] ring-1 ring-white/10 focus-within:ring-pink-500/50";

  return (
    <div className="app-tech fixed inset-0 z-[90] flex items-center justify-center p-3" role="dialog" aria-modal="true" aria-label="Entrar no VIPFlix">
      <div className="feed-in w-full max-w-[360px] rounded-[28px] bg-[color:var(--tech-surface)] ring-1 ring-white/10 shadow-2xl shadow-black/70 px-5 py-5 flex flex-col items-center gap-3.5">
        <Image src="/logo-vp.png" alt="VIPFlix" width={104} height={46} priority className="object-contain" />
        <div className="w-full flex p-1 rounded-full bg-white/[0.04] ring-1 ring-white/10">
          {tab("create", "Criar conta")}
          {tab("login", "Já tenho conta")}
        </div>

        {mode === "create" ? (
          <div className="w-full">
            <UsernameForm submitLabel="Entrar" onDone={onDone} avatar={<AvatarPicker src={photo} onChange={setPhoto} className="w-20 h-20" />} />
          </div>
        ) : (
          <form onSubmit={login} className="w-full space-y-2.5">
            <div className="flex p-0.5 rounded-full bg-white/[0.04] ring-1 ring-white/10 text-[12px]">
              <button type="button" onClick={() => setUseToken(false)} className={`flex-1 h-8 rounded-full ${!useToken ? "bg-white text-black font-medium" : "text-zinc-400"}`}>Usuário</button>
              <button type="button" onClick={() => setUseToken(true)} className={`flex-1 h-8 rounded-full ${useToken ? "bg-white text-black font-medium" : "text-zinc-400"}`}>Token</button>
            </div>
            {useToken ? (
              <div className={field}>
                <KeyRound className="w-4 h-4 text-zinc-500 shrink-0" />
                <input value={token} onChange={(e) => setToken(e.target.value.trim())} autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder="Cole seu token" aria-label="Token" className="flex-1 min-w-0 bg-transparent outline-none text-[15px] placeholder:text-zinc-600 font-mono text-sm" />
              </div>
            ) : (
              <div className={field}>
                <AtSign className="w-4 h-4 text-zinc-500 shrink-0" />
                <input value={name} onChange={(e) => setName(e.target.value.replace(/\s/g, ""))} autoCapitalize="none" autoCorrect="off" spellCheck={false} autoComplete="username" placeholder="Seu usuário" aria-label="Usuário" className="flex-1 min-w-0 bg-transparent outline-none text-[15px] placeholder:text-zinc-600" />
              </div>
            )}
            <div className={field}>
              <Lock className="w-4 h-4 text-zinc-500 shrink-0" />
              <input type="password" value={pass} onChange={(e) => setPass(e.target.value)} maxLength={64} autoComplete="current-password" placeholder={useToken ? "Senha (se tiver)" : "Sua senha"} aria-label="Senha" className="flex-1 min-w-0 bg-transparent outline-none text-[15px] placeholder:text-zinc-600" />
            </div>
            <p className="text-[11px] min-h-4 text-center text-rose-400" aria-live="polite">{err}</p>
            <button type="submit" disabled={busy || (useToken ? !token.trim() : !name || !pass)} className="btn-primary w-full h-12 text-[15px] font-semibold disabled:opacity-40 disabled:pointer-events-none flex items-center justify-center gap-2">
              {busy && <Loader2 className="w-5 h-5 animate-spin" />} Entrar
            </button>
            <p className="text-[11px] text-zinc-500 text-center">Esqueceu a senha? Use o token ou toque no chat e peça ao suporte para redefinir.</p>
          </form>
        )}
      </div>
      <ChatLauncher supportOnly />
    </div>
  );
}
