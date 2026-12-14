// Regras do nome de usuário (compartilhadas entre API e telas).
export const USERNAME_MIN = 3;
export const USERNAME_MAX = 20;

const RESERVED = new Set([
  "admin", "administrador", "adm", "root", "system", "sistema", "suporte", "support", "vipflix",
  "moderador", "mod", "staff", "oficial", "official", "null", "undefined", "api", "config", "dashboard",
]);

/** Remove @ e espaços nas pontas. */
export function cleanUsername(raw: unknown): string {
  return String(raw ?? "").trim().replace(/^@+/, "").slice(0, 60);
}

/** Chave única (minúscula) usada na checagem do banco. */
export function usernameKey(name: string): string {
  return name.toLowerCase();
}

/** ID do usuário = 5 primeiros caracteres do token (fixo, não muda quando o nome é trocado). */
export const userId = (token: string): string => token.slice(0, 5).toLowerCase();
/** Nome padrão da conta nova: VpUser#<id>. */
export const defaultUsername = (token: string): string => `VpUser#${userId(token)}`;

/** Retorna a mensagem de erro, ou "" quando o formato é válido. O "#" só vale no nome padrão do próprio token. */
export function validateUsername(name: string, token?: string): string {
  if (name.toLowerCase().startsWith("vpuser#")) {
    return token && name.length >= USERNAME_MIN && name.toLowerCase() === defaultUsername(token).toLowerCase() ? "" : "Este nome é reservado";
  }
  if (name.length < USERNAME_MIN) return `Use pelo menos ${USERNAME_MIN} caracteres`;
  if (name.length > USERNAME_MAX) return `Use no máximo ${USERNAME_MAX} caracteres`;
  if (!/^[A-Za-z0-9_.]+$/.test(name)) return "Somente letras, números, ponto e _";
  if (/^[._]|[._]$/.test(name)) return "Não pode começar ou terminar com ponto/_";
  if (/[._]{2,}/.test(name)) return "Sem símbolos repetidos em sequência";
  if (RESERVED.has(name.toLowerCase())) return "Este nome é reservado";
  return "";
}


import { createNameGenerator, type Gender } from "./name-gen";
import { SYSTEM_POOL } from "./names-system";
import { USER_POOL } from "./names-user";

export type { Gender };

/** Nomes das contas System (lista e gerador próprios, mesma estrutura dos usuários). */
export const niceName = createNameGenerator(SYSTEM_POOL, validateUsername, { numbers: false, stretch: true });

/** Nomes sugeridos no cadastro dos usuários (lista e gerador próprios). */
export const suggestUsername = createNameGenerator(USER_POOL, validateUsername);
