import { NextResponse } from "next/server";
import { assertAdmin } from "@/lib/auth";
import { REPO_ZIP_B64 } from "@/lib/repo-zip.generated";

export const dynamic = "force-dynamic";

// VIPFLIX.zip (cópia fiel do repositório): só para quem está logado no painel.
export async function GET(req: Request) {
  if (!(await assertAdmin(req))) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const bin = atob(REPO_ZIP_B64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return new Response(bytes, {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": 'attachment; filename="VIPFLIX.zip"',
      "Cache-Control": "no-store",
    },
  });
}
