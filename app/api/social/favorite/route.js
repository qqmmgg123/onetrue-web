import { NextResponse } from "next/server";
import { readAccessToken } from "../../../../lib/server/session";
import {
  articleFromRow,
  ARTICLE_SELECT,
  authGetUser,
  hasServerSupabase,
} from "../../../../lib/server/supabase";
import { restDelete, restGet, restPost } from "../../../../lib/server/rest";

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
  const favs = await restGet(
    `/article_favorites?select=note_id,created_at&user_id=eq.${user.id}&order=created_at.desc&offset=${offset}&limit=${pageSize + 1}`,
    { accessToken: token },
  );
  const favList = favs || [];
  const hasMore = favList.length > pageSize;
  const pageFavs = favList.slice(0, pageSize);
  const ids = pageFavs.map((r) => r.note_id).filter(Boolean);
  if (!ids.length) {
    return NextResponse.json({
      articles: [],
      hasMore: false,
      nextOffset: offset + pageSize,
    });
  }
  // 删文/改类型后收藏记录仍保留；点开再提示已删除或已下架。
  const favSelect = `${ARTICLE_SELECT},kind,in_pool`;
  const rows = await restGet(
    `/notes?select=${encodeURIComponent(favSelect)}&id=in.(${ids.join(",")})&deleted_at=is.null`,
    { accessToken: token },
  );
  const byId = {};
  for (const r of rows || []) {
    const id = String(r?.id || "");
    if (!id) continue;
    const rk = String(r.kind || "");
    if ((rk !== "insight" && rk !== "article") || r.in_pool) {
      byId[id] = {
        id,
        title: String(r.title || "").trim() || "已下架的文章",
        body: "",
        format: "plain",
        city: "",
        listedAt: null,
        ownerId: String(r.owner_id || ""),
        viewCount: 0,
        recommendCount: 0,
        commentCount: 0,
        delisted: true,
      };
      continue;
    }
    const a = articleFromRow(r);
    if (a.id) byId[a.id] = a;
  }
  return NextResponse.json({
    articles: ids.map((id) => {
      if (byId[id]) return byId[id];
      return {
        id,
        title: "已删除的文章",
        body: "",
        format: "plain",
        city: "",
        listedAt: null,
        ownerId: "",
        viewCount: 0,
        recommendCount: 0,
        commentCount: 0,
        deleted: true,
      };
    }),
    hasMore,
    nextOffset: offset + pageSize,
    pageSize,
  });
}

export async function POST(request) {
  if (!hasServerSupabase()) {
    return NextResponse.json({ error: "未配置" }, { status: 503 });
  }
  const token = readAccessToken(request);
  if (!token) return NextResponse.json({ error: "请先登录" }, { status: 401 });
  const user = await authGetUser(token);
  if (!user?.id) return NextResponse.json({ error: "登录失效" }, { status: 401 });
  const body = await request.json().catch(() => ({}));
  const noteId = String(body.noteId || "").trim();
  if (!noteId) return NextResponse.json({ error: "无效文章" }, { status: 400 });
  const existed = await restGet(
    `/article_favorites?select=note_id&note_id=eq.${noteId}&user_id=eq.${user.id}&limit=1`,
    { accessToken: token },
  );
  if (Array.isArray(existed) && existed.length) {
    await restDelete(
      `/article_favorites?note_id=eq.${noteId}&user_id=eq.${user.id}`,
      { accessToken: token },
    );
    return NextResponse.json({ favorited: false });
  }
  await restPost(
    "/article_favorites",
    { note_id: noteId, user_id: user.id },
    { accessToken: token, prefer: "return=minimal" },
  );
  return NextResponse.json({ favorited: true });
}
