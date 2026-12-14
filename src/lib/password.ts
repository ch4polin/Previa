// Senha do usuário: PBKDF2-SHA256 (Web Crypto, funciona no Worker). Nunca guarda a senha em texto.
export const PASS_MIN = 6;
export const PASS_MAX = 64;
const ITER = 100000;

const hex = (b: ArrayBuffer | Uint8Array) => Array.from(new Uint8Array(b as ArrayBuffer), (x) => x.toString(16).padStart(2, "0")).join("");

async function derive(pass: string, salt: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(pass), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: enc.encode(salt), iterations: ITER }, key, 256);
  return hex(bits);
}

export async function hashPassword(pass: string): Promise<{ hash: string; salt: string }> {
  const salt = hex(crypto.getRandomValues(new Uint8Array(16)));
  return { hash: await derive(pass, salt), salt };
}

export async function verifyPassword(pass: string, salt: string | null, hash: string | null): Promise<boolean> {
  if (!salt || !hash) return false;
  const h = await derive(pass, salt);
  if (h.length !== hash.length) return false;
  let diff = 0;
  for (let i = 0; i < h.length; i++) diff |= h.charCodeAt(i) ^ hash.charCodeAt(i);
  return diff === 0;
}

/** Mensagem de erro, ou "" quando a senha é aceitável. */
export function validatePassword(p: string): string {
  if (p.length < PASS_MIN) return `Use pelo menos ${PASS_MIN} caracteres`;
  if (p.length > PASS_MAX) return `Use no máximo ${PASS_MAX} caracteres`;
  if (!/[A-Za-z]/.test(p) || !/\d/.test(p)) return "Use letras e números";
  return "";
}

/** Força de 0 a 4 (só para o medidor visual). */
export function passwordStrength(p: string): number {
  let s = 0;
  if (p.length >= PASS_MIN) s++;
  if (p.length >= 10) s++;
  if (/[A-Z]/.test(p) && /[a-z]/.test(p)) s++;
  if (/\d/.test(p) && /[^A-Za-z0-9]/.test(p)) s++;
  return s;
}
