import { NextResponse } from "next/server";
import { assertAdmin } from "@/lib/auth";
import { getLandingBucket } from "@/lib/avatar";

export const dynamic = "force-dynamic";

// Bucket nativo (fixo no código): somente leitura.
export async function GET(req: Request) {
  if (!(await assertAdmin(req))) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  return NextResponse.json({ bucket: await getLandingBucket() });
}
