import { NextResponse } from "next/server";
import { readAccessToken } from "../../../../lib/server/session";
import {
  articleFromRow,
  ARTICLE_SELECT,
  authGetUser,
  hasServerSupabase,
} from "../../../../lib/server/supabase";
import { restGet } from "../../../../lib/server/rest";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const PAGE = 30;

export async function GET(request) {
  if (!hasServerSupabase()) {
    return NextResponse.json(
      { articles: [], hasMore: false, nextOffset: 0 },
      { status: 503 },
    );
  }
  const token = readAccessToken(request);
  if (!token) {
    return NextResponse.json({
      articles: [],
      hasMore: false,
      nextOffset: 0,
    });
  }
  const user = await authGetUser(token);
  if (!user?.id) {
    return NextResponse.json({
      articles: [],
      hasMore: false,
      nextOffset: 0,
    });
  }
  const { searchParams } = new URL(request.url);
  const pageSize = Math.min(
    50,
    Math.max(1, Number(searchParams.get("limit")) || PAGE),
  );
  const offset = Math.max(0, Number(searchParams.get("offset")) || 0);

  const follows = await restGet(
    `/follows?select=following_id&follower_id=eq.${user.id}&order=created_at.desc`,
    { accessToken: token },
  );
  const ids = (follows || []).map((r) => r.following_id).filter(Boolean);
  if (!ids.length) {
    return NextResponse.json({
      articles: [],
      hasMore: false,
      nextOffset: 0,
    });
  }
  const rows = await restGet(
    `/notes?select=${encodeURIComponent(ARTICLE_SELECT)}&deleted_at=is.null&kind=eq.insight&listing_status=eq.listed&in_pool=eq.false&parent_uuid=is.null&owner_id=in.(${ids.join(",")})&order=listed_at.desc.nullslast&offset=${offset}&limit=${pageSize + 1}`,
    { accessToken: token },
  );
  const list = rows || [];
  const hasMore = list.length > pageSize;
  const page = list.slice(0, pageSize);
  return NextResponse.json({
    articles: page.map(articleFromRow),
    hasMore,
    nextOffset: offset + pageSize,
    pageSize,
  });
}
