"use client";

import { useState } from "react";
import { Eye, EyeOff, Lock } from "lucide-react";
import { passwordStrength, validatePassword } from "@/lib/password";

const LEVEL = ["Muito fraca", "Fraca", "Média", "Forte", "Excelente"];
const BAR = ["bg-rose-500", "bg-rose-400", "bg-amber-400", "bg-emerald-400", "bg-emerald-300"];

/** Erro da dupla de campos ("" = ok). */
export function passwordError(pass: string, confirm: string): string {
  return validatePassword(pass) || (pass !== confirm ? "As senhas não conferem" : "");
}

const field = "flex items-center gap-2 h-11 px-4 rounded-full bg-white/[0.04] ring-1 ring-white/10 transition focus-within:bg-white/[0.06] focus-within:ring-pink-500/50";

/** Criar senha + confirmar senha, com medidor de força e botão de mostrar/ocultar. */
export default function PasswordFields({ pass, confirm, onPass, onConfirm }: { pass: string; confirm: string; onPass: (v: string) => void; onConfirm: (v: string) => void }) {
  const [show, setShow] = useState(false);
  const s = passwordStrength(pass);
  const mismatch = confirm.length > 0 && pass !== confirm;
  const type = show ? "text" : "password";
  return (
    <div className="space-y-2">
      <div className={field}>
        <Lock className="w-4 h-4 text-zinc-500 shrink-0" />
        <input type={type} value={pass} onChange={(e) => onPass(e.target.value)} maxLength={64} autoComplete="new-password" placeholder="Crie sua senha" aria-label="Criar senha" className="flex-1 min-w-0 bg-transparent outline-none text-[15px] placeholder:text-zinc-600" />
        <button type="button" onClick={() => setShow((v) => !v)} aria-label={show ? "Ocultar senha" : "Mostrar senha"} className="text-zinc-500 hover:text-zinc-300">
          {show ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
        </button>
      </div>
      <div className={`${field} ${mismatch ? "!ring-rose-400/50" : confirm && !mismatch ? "!ring-emerald-400/50" : ""}`}>
        <Lock className="w-4 h-4 text-zinc-500 shrink-0" />
        <input type={type} value={confirm} onChange={(e) => onConfirm(e.target.value)} maxLength={64} autoComplete="new-password" placeholder="Confirme a senha" aria-label="Confirmar senha" className="flex-1 min-w-0 bg-transparent outline-none text-[15px] placeholder:text-zinc-600" />
      </div>
      <div className="flex items-center justify-center gap-2 min-h-4 text-[11px]" aria-live="polite">
        {mismatch ? (
          <span className="text-rose-400">As senhas não conferem</span>
        ) : pass ? (
          <>
            <span className="flex gap-1 w-16">
              {[0, 1, 2, 3].map((i) => (
                <span key={i} className={`h-1 flex-1 rounded-full ${i < s ? BAR[s] : "bg-white/10"}`} />
              ))}
            </span>
            <span className="text-zinc-500">Força: {LEVEL[s]}</span>
          </>
        ) : (
          <span className="text-zinc-500">Mínimo 6 caracteres, com letras e números</span>
        )}
      </div>
    </div>
  );
}
