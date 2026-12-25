import { NextResponse } from "next/server";
import { readAccessToken } from "../../../lib/server/session";
import {
  clearSearchHistoryServer,
  fetchArticleTitleSuggestServer,
  fetchHotSearchesServer,
  fetchSearchHistoryServer,
  hasServerSupabase,
  recordSearchServer,
} from "../../../lib/server/supabase";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/**
 * GET /api/search?q=&board=
 * - 有 q：联想 { titles: [{id,title}], terms: [{term,hits}] }
 * - 无 q：{ hot: [{term,hits}], history: string[] | null }（未登录 history 为 null，由前端用本地记录）
 */
export async function GET(request) {
  if (!hasServerSupabase()) {
    return NextResponse.json({ titles: [], terms: [], hot: [], history: null });
  }
  const { searchParams } = new URL(request.url);
  const q = (searchParams.get("q") || "").trim();
  const board = searchParams.get("board") || "";
  const accessToken = readAccessToken(request);
  if (q) {
    const [titles, terms] = await Promise.all([
      fetchArticleTitleSuggestServer({ q, board, accessToken }).catch(() => []),
      fetchHotSearchesServer({ prefix: q, limit: 6 }).catch(() => []),
    ]);
    return NextResponse.json({ titles, terms });
  }
  const [hot, history] = await Promise.all([
    fetchHotSearchesServer({ limit: 10 }).catch(() => []),
    accessToken
      ? fetchSearchHistoryServer(accessToken).catch(() => null)
      : Promise.resolve(null),
  ]);
  return NextResponse.json({ hot, history });
}

/** POST /api/search { term } 记一次搜索 */
export async function POST(request) {
  if (!hasServerSupabase()) return NextResponse.json({ ok: true });
  const body = await request.json().catch(() => ({}));
  try {
    await recordSearchServer(body?.term, readAccessToken(request));
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json(
      { error: e.message || "记录失败" },
      { status: 502 },
    );
  }
}

/** DELETE /api/search 清空当前用户的最近搜索 */
export async function DELETE(request) {
  const accessToken = readAccessToken(request);
  if (!hasServerSupabase() || !accessToken) {
    return NextResponse.json({ ok: true });
  }
  try {
    await clearSearchHistoryServer(accessToken);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json(
      { error: e.message || "清除失败" },
      { status: 502 },
    );
  }
}
