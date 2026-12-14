/** Envio de foto/vídeo do feed e dos stories: foto é reduzida no aparelho; vídeo vai direto ao bucket. */
export type Uploaded = { url: string; type: "image" | "video" };

async function squeeze(file: File): Promise<Blob> {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * k);
  c.height = Math.round(bmp.height * k);
  c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
  return await new Promise((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("imagem inválida"))), "image/jpeg", 0.85));
}

export async function uploadSocialMedia(file: File): Promise<Uploaded> {
  if (file.type.startsWith("video/")) {
    const s = await fetch("/api/social/upload", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "sign", filename: file.name, size: file.size }) });
    const sd = await s.json().catch(() => ({}));
    if (!s.ok) throw new Error(sd.error || "Falha ao iniciar o envio");
    const fd = new FormData();
    fd.append("cacheControl", "31536000");
    fd.append("", file);
    const up = await fetch(sd.uploadUrl, { method: "PUT", body: fd });
    if (!up.ok) throw new Error("Falha no envio do vídeo");
    return { url: sd.url, type: "video" };
  }
  if (!file.type.startsWith("image/")) throw new Error("Envie uma foto ou um vídeo");
  const fd = new FormData();
  fd.append("file", new File([await squeeze(file)], "foto.jpg", { type: "image/jpeg" }));
  const r = await fetch("/api/social/upload", { method: "POST", body: fd });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || "Falha no envio");
  return { url: d.url, type: "image" };
}
