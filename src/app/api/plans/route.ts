import { NextResponse } from "next/server";
import { listPlans } from "@/lib/plans-db";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    return NextResponse.json({ plans: await listPlans(true) });
  } catch {
    return NextResponse.json({ plans: [] });
  }
}
