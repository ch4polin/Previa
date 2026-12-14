import { NextResponse } from "next/server";
import { queryAll } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const cards = await queryAll(
      "SELECT id, title, text, media_url, media_type, link_url FROM checklist_cards WHERE is_active = 1 ORDER BY position ASC, created_at ASC"
    );
    return NextResponse.json({ cards });
  } catch {
    return NextResponse.json({ cards: [] });
  }
}
