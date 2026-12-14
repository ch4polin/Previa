import { NextResponse } from "next/server";
import { assertAdmin } from "@/lib/auth";
import { getStampBucket } from "@/lib/stamps";
import { getSbConfig, publicUrl, uploadObject } from "@/lib/supabase";

const ALLOWED = /^(video|image)\//;
const SB_MAX = 45 * 1024 * 1024; // limite prático de envio pelo servidor ao Supabase
const MAX_BYTES = 95 * 1024 * 1024; // limite de corpo da requisição no Workers (100 MB)

export async function POST(req: Request) {
  if (!(await assertAdmin(req))) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  try {
    console.log("[upload] início");
    const form = await req.formData();
    const file = form.get("file");
    if (!file || typeof file === "string") {
      return NextResponse.json({ error: "Arquivo não enviado" }, { status: 400 });
    }
    const f = file as File;
    if (!ALLOWED.test(f.type)) {
      return NextResponse.json({ error: "Envie apenas vídeo ou imagem" }, { status: 400 });
    }
    if (f.size > MAX_BYTES) {
      return NextResponse.json(
        { error: "Arquivo acima de 95 MB. Use um link externo (URL) para arquivos maiores." },
        { status: 413 }
      );
    }
    const ext = (f.name.split(".").pop() || "bin").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 5) || "bin";
    const key = `${Date.now()}-${crypto.randomUUID()}.${ext}`;
    // Cada tipo de arquivo vai para o bucket carimbado do Supabase Storage.
    const target = ["ads", "landing", "checklist"].includes(String(form.get("target"))) ? (String(form.get("target")) as "ads" | "landing" | "checklist") : "media";
    const sbCfg = await getSbConfig();
    // Mídias do site (sem alvo) vão para o bucket ativo do dashboard; ads/landing/checklist para o carimbo deles.
    const stampName = target === "media" ? sbCfg?.bucket || "" : await getStampBucket(target);
    if (target === "checklist" && !sbCfg) {
      return NextResponse.json({ error: "Conecte o Supabase para enviar mídia do checklist." }, { status: 400 });
    }
    if (stampName && sbCfg) {
      if (f.size > SB_MAX) {
        return NextResponse.json({ error: `Arquivo acima de ${SB_MAX / 1048576} MB: envie pela pasta do bucket (Mídias e categorias → Supabase) e cole o link.` }, { status: 413 });
      }
      const path = target === "media" ? key : `${target}/${key}`;
      await uploadObject(sbCfg, stampName, path, await f.arrayBuffer(), f.type);
      return NextResponse.json({ url: publicUrl(sbCfg, stampName, path), type: f.type.startsWith("image/") ? "photo" : "video" });
    }
    return NextResponse.json({ error: "Supabase Storage não configurado para este tipo de arquivo." }, { status: 503 });
  } catch (e) {
    console.error("[upload] erro", e);
    return NextResponse.json({ error: e instanceof Error ? e.message : "Falha no upload" }, { status: 500 });
  }
}
