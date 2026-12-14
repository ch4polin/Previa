// Token de sessão salvo no aparelho: gerado uma única vez e reutilizado em todo acesso.
const KEY = "vf_token";

export function getStoredToken(): string {
  try {
    const v = localStorage.getItem(KEY) || "";
    return /^[0-9a-f-]{20,64}$/i.test(v) ? v : "";
  } catch {
    return "";
  }
}

export function setStoredToken(token: string): void {
  try {
    if (token) localStorage.setItem(KEY, token);
  } catch {
    /* sem storage (modo privado): o cookie do servidor continua valendo */
  }
}

export function clearStoredToken(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignora */
  }
}

// Perfil fixo: o usuário criado fica salvo junto do token para restaurar o acesso.
const USER_KEY = "vf_user";

export function getStoredUser(): string {
  try {
    return localStorage.getItem(USER_KEY) || "";
  } catch {
    return "";
  }
}

export function setStoredUser(name: string): void {
  try {
    if (name) localStorage.setItem(USER_KEY, name);
  } catch {
    /* sem storage */
  }
}

export function clearStoredUser(): void {
  try {
    localStorage.removeItem(USER_KEY);
  } catch {
    /* ignora */
  }
}
