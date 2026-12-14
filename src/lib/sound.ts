let ctx: AudioContext | null = null;

/** Som curto de notificação (gerado no navegador, sem arquivo). Falha em silêncio se o navegador bloquear. */
export function playPing(): void {
  try {
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    ctx = ctx || new AC();
    if (ctx.state === "suspended") void ctx.resume();
    const t = ctx.currentTime;
    [880, 1318].forEach((f, i) => {
      const o = ctx!.createOscillator();
      const g = ctx!.createGain();
      o.type = "sine";
      o.frequency.value = f;
      g.gain.setValueAtTime(0.0001, t + i * 0.12);
      g.gain.exponentialRampToValueAtTime(0.25, t + i * 0.12 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.12 + 0.3);
      o.connect(g).connect(ctx!.destination);
      o.start(t + i * 0.12);
      o.stop(t + i * 0.12 + 0.32);
    });
  } catch {
    /* sem áudio */
  }
}

// Navegadores só liberam áudio após um toque: destrava no primeiro gesto.
if (typeof window !== "undefined") {
  const unlock = () => {
    try {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AC) {
        ctx = ctx || new AC();
        if (ctx.state === "suspended") void ctx.resume();
      }
    } catch {
      /* sem áudio */
    }
    window.removeEventListener("pointerdown", unlock);
    window.removeEventListener("keydown", unlock);
  };
  window.addEventListener("pointerdown", unlock);
  window.addEventListener("keydown", unlock);
}

let openChats = 0;
/** Conversa privada aberta: ela mesma toca o som, então os avisos globais ficam quietos. */
export function setChatOpen(open: boolean): void {
  openChats = Math.max(0, openChats + (open ? 1 : -1));
}
export const chatIsOpen = () => openChats > 0;
