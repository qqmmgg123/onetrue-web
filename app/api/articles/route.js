import { NextResponse } from "next/server";
import { readAccessToken } from "../../../lib/server/session";
import {
  fetchListedArticlesServer,
  hasServerSupabase,
} from "../../../lib/server/supabase";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** GET /api/articles?city=&ownerId=&offset=&limit= */
export async function GET(request) {
  if (!hasServerSupabase()) {
    return NextResponse.json(
      { error: "服务端未配置 Supabase", articles: [], hasMore: false },
      { status: 503 },
    );
  }

  const { searchParams } = new URL(request.url);
  const city = searchParams.get("city") || "";
  const ownerId = searchParams.get("ownerId") || "";
  const board = searchParams.get("board") || "";
  const tag = searchParams.get("tag") || "";
  const q = searchParams.get("q") || "";
  const accessToken = readAccessToken(request);
  const hasOffset = searchParams.has("offset") || searchParams.has("limit");
  const offset = Number(searchParams.get("offset") || 0);
  const limit = Number(searchParams.get("limit") || 30);

  try {
    const result = await fetchListedArticlesServer({
      city,
      ownerId,
      board,
      tag,
      q,
      accessToken,
      offset,
      limit,
      paginate: hasOffset,
    });
    if (Array.isArray(result)) {
      return NextResponse.json({ articles: result, hasMore: false });
    }
    return NextResponse.json(result);
  } catch (e) {
    return NextResponse.json(
      {
        error: e.message || "拉取文章失败",
        articles: [],
        hasMore: false,
      },
      { status: 502 },
    );
  }
}
