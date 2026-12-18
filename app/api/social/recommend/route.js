import { NextResponse } from "next/server";
import { readAccessToken } from "../../../../lib/server/session";
import {
  authGetUser,
  hasServerSupabase,
} from "../../../../lib/server/supabase";
import { restPost } from "../../../../lib/server/rest";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** POST { noteId } → { recommended, count }；计数由数据库触发器维护 */
export async function POST(request) {
  if (!hasServerSupabase()) {
    return NextResponse.json(
      {
        error:
          "未配置 Supabase。本机请在 share-web/.env.local 设置 SUPABASE_DIRECT_URL=https://xxxx.supabase.co",
      },
      { status: 503 },
    );
  }
  const token = readAccessToken(request);
  if (!token) return NextResponse.json({ error: "请先登录" }, { status: 401 });
  const user = await authGetUser(token);
  if (!user?.id) {
    return NextResponse.json({ error: "登录失效" }, { status: 401 });
  }
  const body = await request.json().catch(() => ({}));
  const noteId = String(body.noteId || "").trim();
  if (!noteId) {
    return NextResponse.json({ error: "无效文章" }, { status: 400 });
  }

  try {
    const rows = await restPost(
      "/rpc/toggle_article_recommend",
      { p_note_id: noteId },
      { accessToken: token },
    );
    const r = rows && typeof rows === "object" ? rows : {};
    return NextResponse.json({
      recommended: Boolean(r.recommended),
      count: Number(r.count) || 0,
    });
  } catch (e) {
    const msg = e?.message || "推荐失败";
    console.error("[recommend]", msg, e?.code || "", e?.data || "");
    const status = /own article/i.test(msg)
      ? 400
      : /not found/i.test(msg)
        ? 404
        : e?.status && e.status < 600
          ? e.status
          : 502;
    return NextResponse.json({ error: msg, code: e?.code || "" }, { status });
  }
}
