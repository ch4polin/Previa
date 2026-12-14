"use client";

import { useEffect, useRef, useState } from "react";
import { AtSign, Check, Copy, Download, Loader2, Shuffle, X } from "lucide-react";
import PasswordFields, { passwordError } from "@/components/auth/PasswordFields";
import { USERNAME_MAX, cleanUsername, suggestUsername, validateUsername } from "@/lib/username";

type Status = "idle" | "checking" | "ok" | "bad";

const GENDERS = [
  { id: "m", label: "Homem", path: "M10 9a5 5 0 1 0 0 10 5 5 0 0 0 0-10Zm3.5 1.5L20 4m-5 0h5v5" },
  { id: "f", label: "Mulher", path: "M12 3a5 5 0 1 0 0 10 5 5 0 0 0 0-10Zm0 10v8m-3-3h6" },
] as const;

function randPass(): string {
  // forte, 8–10 chars, letras + números (máx 10)
  const lower = "abcdefghjkmnpqrstuvwxyz";
  const upper = "ABCDEFGHJKMNPQRSTUVWXYZ";
  const digits = "23456789";
  const all = lower + upper + digits;
  const len = 8 + (crypto.getRandomValues(new Uint8Array(1))[0] % 3); // 8–10
  const r = crypto.getRandomValues(new Uint8Array(len));
  const chars = [
    lower[r[0] % lower.length],
    upper[r[1] % upper.length],
    digits[r[2] % digits.length],
  ];
  for (let i = 3; i < len; i++) chars.push(all[r[i] % all.length]);
  for (let i = chars.length - 1; i > 0; i--) {
    const j = r[i % r.length] % (i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
}

/** Campo de usuário com checagem em tempo real no banco (disponível / em uso / inválido). */
export default function UsernameForm({
  initial = "",
  submitLabel = "Continuar",
  autoFocus = true,
  avatar,
  onDone,
}: {
  initial?: string;
  submitLabel?: string;
  autoFocus?: boolean;
  avatar?: React.ReactNode;
  onDone: (name: string) => void;
}) {
  const [value, setValue] = useState(initial);
  const [status, setStatus] = useState<Status>("idle");
  const [msg, setMsg] = useState("");
  const [saving, setSaving] = useState(false);
  const [gender, setGender] = useState<"m" | "f" | null>(null);
  const [pass, setPass] = useState("");
  const [confirm, setConfirm] = useState("");
  const [genBusy, setGenBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const seq = useRef(0);
  const tokRef = useRef("");

  useEffect(() => {
    const name = cleanUsername(value);
    if (!name || name === initial) {
      setStatus("idle");
      setMsg("");
      return;
    }
    const local = validateUsername(name, tokRef.current);
    if (local) {
      setStatus("bad");
      setMsg(local);
      return;
    }
    setStatus("checking");
    setMsg("");
    const id = ++seq.current;
    const t = setTimeout(async () => {
      try {
        const r = await fetch(`/api/profile/username?u=${encodeURIComponent(name)}`, { cache: "no-store" });
        const d = await r.json().catch(() => ({}));
        if (id !== seq.current) return;
        if (d.available) {
          setStatus("ok");
          setMsg("Disponível");
        } else {
          setStatus("bad");
          setMsg(d.reason || d.error || "Indisponível");
        }
      } catch {
        if (id === seq.current) {
          setStatus("bad");
          setMsg("Não foi possível verificar agora");
        }
      }
    }, 380);
    return () => clearTimeout(t);
  }, [value, initial]);

  async function generateRandom() {
    if (genBusy) return;
    if (!gender) {
      setMsg("Escolha homem ou mulher primeiro");
      return;
    }
    setGenBusy(true);
    setMsg("");
    try {
      const pr = await fetch("/api/profile", { cache: "no-store" });
      const pj = await pr.json().catch(() => ({}));
      const tk = String(pj.token || "");
      if (tk) tokRef.current = tk;
      let candidate = "";
      for (let i = 0; i < 12; i++) {
        const name = suggestUsername(gender);
        const local = validateUsername(name, tokRef.current);
        if (local) continue;
        const r = await fetch(`/api/profile/username?u=${encodeURIComponent(name)}`, { cache: "no-store" });
        const d = await r.json().catch(() => ({}));
        if (d.available) {
          candidate = name;
          break;
        }
      }
      if (!candidate) {
        setMsg("Não foi possível gerar agora. Tente de novo.");
        return;
      }
      const p = randPass();
      setValue(candidate);
      setPass(p);
      setConfirm(p);
      setStatus("ok");
      setMsg("Disponível · dados gerados");
    } catch {
      setMsg("Não foi possível gerar agora. Tente de novo.");
    } finally {
      setGenBusy(false);
    }
  }

  function copyCreds() {
    const text = `login: ${cleanUsername(value)}\nsenha: ${pass}`;
    navigator.clipboard.writeText(text).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }).catch(() => {});
  }

  async function downloadJson() {
    let token = "";
    try { token = (await (await fetch("/api/profile", { cache: "no-store" })).json()).token || ""; } catch { /* sem token */ }
    const data = { login: cleanUsername(value), senha: pass, token };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `login-${data.login || "conta"}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const pe = passwordError(pass, confirm);
    if (status !== "ok" || saving || !gender) return;
    if (pe) {
      setStatus("bad");
      setMsg(pe);
      return;
    }
    setSaving(true);
    try {
      const r = await fetch("/api/profile", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: cleanUsername(value), password: pass, confirm, gender }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) {
        setStatus("bad");
        setMsg(d.error || "Erro ao salvar");
        return;
      }
      onDone(d.name || cleanUsername(value));
    } catch {
      setStatus("bad");
      setMsg("Erro de conexão");
    } finally {
      setSaving(false);
    }
  }

  const tone = status === "ok" ? "text-emerald-400" : status === "bad" ? "text-rose-400" : "text-zinc-500";
  const hasCreds = !!cleanUsername(value) && !!pass;

  return (
    <form onSubmit={submit} className="space-y-2.5">
      <div className="flex items-center gap-3">
        {avatar}
        <div className="flex-1 min-w-0 space-y-2">
          <div role="radiogroup" aria-label="Você é" className="grid grid-cols-2 gap-2">
            {GENDERS.map((g) => (
              <button key={g.id} type="button" role="radio" aria-checked={gender === g.id} onClick={() => setGender(g.id)} className={`h-10 rounded-full ring-1 flex items-center justify-center gap-1.5 text-[13px] font-medium transition ${gender === g.id ? "bg-pink-600/20 ring-pink-500 text-white" : "bg-white/5 ring-white/10 text-zinc-400"}`}>
                <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={g.path} /></svg>
                {g.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={generateRandom}
            disabled={genBusy}
            className="w-full h-9 rounded-full bg-white/5 ring-1 ring-white/10 hover:bg-white/10 text-[13px] font-medium flex items-center justify-center gap-1.5 disabled:opacity-50"
          >
            {genBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Shuffle className="w-3.5 h-3.5 text-pink-400" />}
            {genBusy ? "Gerando…" : "Preencher aleatório"}
          </button>
        </div>
      </div>

      <div
        className={`flex items-center gap-2 h-11 px-4 rounded-full bg-white/[0.04] ring-1 transition focus-within:bg-white/[0.06] ${
          status === "ok" ? "ring-emerald-400/50" : status === "bad" ? "ring-rose-400/50" : "ring-white/10 focus-within:ring-pink-500/50"
        }`}
      >
        <AtSign className="w-4 h-4 text-zinc-500 shrink-0" />
        <input
          value={value}
          onChange={(e) => setValue(e.target.value.replace(/\s/g, ""))}
          maxLength={USERNAME_MAX + 1}
          autoFocus={autoFocus}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          inputMode="text"
          placeholder="Crie seu usuário"
          aria-label="Nome de usuário"
          className="flex-1 min-w-0 bg-transparent outline-none text-[15px] placeholder:text-zinc-600"
        />
        {status === "checking" && <Loader2 className="w-4 h-4 text-zinc-400 animate-spin shrink-0" />}
        {status === "ok" && <Check className="w-4 h-4 text-emerald-400 shrink-0" />}
        {status === "bad" && <X className="w-4 h-4 text-rose-400 shrink-0" />}
      </div>
      <p className={`text-[11px] min-h-4 text-center ${tone}`} aria-live="polite">
        {msg || "Perfil fixo · 3 a 20 caracteres"}
      </p>
      <PasswordFields pass={pass} confirm={confirm} onPass={setPass} onConfirm={setConfirm} />

      <div className="flex gap-2">
        <button type="button" disabled={!hasCreds} onClick={copyCreds} className="flex-1 h-9 rounded-full bg-white/5 ring-1 ring-white/10 text-xs font-medium flex items-center justify-center gap-1.5 hover:bg-white/10 disabled:opacity-40 disabled:pointer-events-none">
          <Copy className="w-3.5 h-3.5" /> {copied ? "Copiado!" : "Copiar login"}
        </button>
        <button type="button" disabled={!hasCreds} onClick={downloadJson} className="flex-1 h-9 rounded-full bg-white/5 ring-1 ring-white/10 text-xs font-medium flex items-center justify-center gap-1.5 hover:bg-white/10 disabled:opacity-40 disabled:pointer-events-none">
          <Download className="w-3.5 h-3.5" /> Baixar JSON
        </button>
      </div>

      <button
        type="submit"
        disabled={!gender || status !== "ok" || saving || !!passwordError(pass, confirm)}
        className="btn-primary w-full h-12 text-[15px] font-semibold disabled:opacity-40 disabled:pointer-events-none flex items-center justify-center gap-2"
      >
        {saving && <Loader2 className="w-5 h-5 animate-spin" />}
        {saving ? "Verificando…" : submitLabel}
      </button>
    </form>
  );
}
