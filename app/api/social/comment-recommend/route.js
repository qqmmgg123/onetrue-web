import { NextResponse } from "next/server";
import { readAccessToken } from "../../../../lib/server/session";
import {
  authGetUser,
  hasServerSupabase,
} from "../../../../lib/server/supabase";
import { restPost } from "../../../../lib/server/rest";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** POST { commentId } → { recommended, count } */
export async function POST(request) {
  if (!hasServerSupabase()) {
    return NextResponse.json({ error: "未配置" }, { status: 503 });
  }
  const token = readAccessToken(request);
  if (!token) return NextResponse.json({ error: "请先登录" }, { status: 401 });
  const user = await authGetUser(token);
  if (!user?.id) return NextResponse.json({ error: "登录失效" }, { status: 401 });
  const body = await request.json().catch(() => ({}));
  const commentId = String(body.commentId || "").trim();
  if (!commentId) {
    return NextResponse.json({ error: "无效留言" }, { status: 400 });
  }
  try {
    const rows = await restPost(
      "/rpc/toggle_comment_recommend",
      { p_comment_id: commentId },
      { accessToken: token },
    );
    const r = rows && typeof rows === "object" ? rows : {};
    return NextResponse.json({
      recommended: Boolean(r.recommended),
      count: Number(r.count) || 0,
    });
  } catch (e) {
    const msg = e?.message || "推荐失败";
    const status = /own comment/i.test(msg)
      ? 400
      : /not found/i.test(msg)
        ? 404
        : 502;
    return NextResponse.json({ error: msg }, { status });
  }
}
