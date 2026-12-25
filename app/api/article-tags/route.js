import { NextResponse } from "next/server";
import {
  fetchArticleTagStatsServer,
  hasServerSupabase,
} from "../../../lib/server/supabase";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** GET /api/article-tags?board= */
export async function GET(request) {
  if (!hasServerSupabase()) {
    return NextResponse.json({ tags: [] });
  }
  const { searchParams } = new URL(request.url);
  const board = searchParams.get("board") || "";
  try {
    const tags = await fetchArticleTagStatsServer({ board });
    return NextResponse.json({ tags });
  } catch (e) {
    return NextResponse.json(
      { error: e.message || "拉取标签失败", tags: [] },
      { status: 502 },
    );
  }
}
