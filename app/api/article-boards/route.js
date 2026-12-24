import { NextResponse } from "next/server";
import { hasServerSupabase } from "../../../lib/server/supabase";
import { restGet } from "../../../lib/server/rest";
import { ARTICLE_BOARDS_FALLBACK } from "../../../lib/note-limits";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  if (!hasServerSupabase()) {
    return NextResponse.json({ boards: ARTICLE_BOARDS_FALLBACK });
  }
  try {
    const rows = await restGet(
      "/article_boards?select=id,name,sort_order&order=sort_order.asc,name.asc",
    );
    const boards = (rows || [])
      .map((r) => ({
        id: String(r.id || "").trim(),
        name: String(r.name || "").trim(),
        sortOrder: Number(r.sort_order) || 0,
      }))
      .filter((b) => b.id && b.name);
    return NextResponse.json({
      boards: boards.length ? boards : ARTICLE_BOARDS_FALLBACK,
    });
  } catch (_) {
    return NextResponse.json({ boards: ARTICLE_BOARDS_FALLBACK });
  }
}
