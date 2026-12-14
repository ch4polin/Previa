// Molduras em imagem: regras de liberação (compartilhado entre API e telas).
import { roleOf } from "./roles";

const nums = Array.from({ length: 20 }, (_, i) => String(i + 1).padStart(2, "0"));
/** Ordem das molduras (alterna masculina/feminina). A posição define a liberação. */
export const FRAME_IDS: string[] = nums.flatMap((n) => [`img:moldura_masculina_${n}`, `img:moldura_feminina_${n}`]);

/** As primeiras molduras são exclusivas de VIP; da seguinte em diante, cada uma é um nível (1, 2, 3...). */
export const VIP_FRAMES = 11;

/** Posição da moldura (1 a 40), ou 0 se o id não for de uma moldura em imagem. */
export const frameIndex = (id?: string | null): number => (id ? FRAME_IDS.indexOf(id) + 1 : 0);

/** ADM libera todas; VIP libera as primeiras; as demais pedem o nível da moldura. */
export function frameUnlocked(id: string, role?: string | null, level = 1): boolean {
  const i = frameIndex(id);
  if (!i) return false;
  const r = roleOf(role);
  if (r === "admin") return true;
  if (i <= VIP_FRAMES) return r === "vip";
  return level >= i - VIP_FRAMES;
}

/** Texto do requisito para mostrar na moldura bloqueada. */
export const frameRequirement = (id: string): string => {
  const i = frameIndex(id);
  return i <= VIP_FRAMES ? "VIP" : `Nível ${i - VIP_FRAMES}`;
};
