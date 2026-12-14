import { NextResponse } from "next/server";
import { getPlayerCfg } from "@/lib/player-config";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json(await getPlayerCfg());
}
