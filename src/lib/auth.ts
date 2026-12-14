export const PANEL_COOKIE = "vf_panel";
export const PANEL_TTL = 60 * 60 * 24 * 7;

// Senha padrão do painel (fase de produção: segurança fica para depois). Pode ser trocada pela variável PANEL_PASSWORD.
const DEFAULT_PANEL_PASSWORD = "vQ9#rT7!mZ2@Kp8$Lx4^Nc6&Wa1*Hy5?vhdh";

export function getPanelPassword(): string {
  return process.env.PANEL_PASSWORD || DEFAULT_PANEL_PASSWORD;
}

async function sign(data: string): Promise<string> {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(getPanelPassword()), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const buf = await crypto.subtle.sign("HMAC", key, enc.encode("vipflix-panel:" + data));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Token assinado com validade. */
export async function panelToken(): Promise<string> {
  const exp = String(Date.now() + PANEL_TTL * 1000);
  return `${exp}.${await sign(exp)}`;
}

function readCookie(req: Request, name: string): string {
  const raw = req.headers.get("cookie") || "";
  for (const part of raw.split(";")) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return "";
}

export async function assertAdmin(req: Request): Promise<boolean> {
  if (!getPanelPassword()) return false;
  const [exp, mac] = readCookie(req, PANEL_COOKIE).split(".");
  return !!mac && Number(exp) > Date.now() && mac === (await sign(exp));
}
