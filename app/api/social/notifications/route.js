import { NextResponse } from "next/server";
import { readAccessToken } from "../../../../lib/server/session";
import {
  authGetUser,
  fetchProfileServer,
  hasServerSupabase,
} from "../../../../lib/server/supabase";
import { restDelete, restGet } from "../../../../lib/server/rest";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const PAGE = 30;

async function mapNotifications(rows, token) {
  const noteIds = [
    ...new Set((rows || []).map((r) => r.note_id).filter(Boolean)),
  ];
  const commentIds = [
    ...new Set((rows || []).map((r) => r.comment_id).filter(Boolean)),
  ];
  const titles = {};
  if (noteIds.length) {
    try {
      const notes = await restGet(
        `/notes?select=id,title&id=in.(${noteIds.join(",")})`,
        { accessToken: token },
      );
      for (const n of notes || []) {
        if (n?.id) titles[n.id] = n.title || "";
      }
    } catch (_) {}
  }
  const commentDeleted = {};
  if (commentIds.length) {
    try {
      const comments = await restGet(
        `/article_comments?select=id,deleted_at&id=in.(${commentIds.join(",")})`,
        { accessToken: token },
      );
      for (const c of comments || []) {
        if (c?.id) commentDeleted[c.id] = Boolean(c.deleted_at);
      }
    } catch (_) {}
  }
  const out = [];
  for (const r of rows || []) {
    let actor = null;
    try {
      actor = await fetchProfileServer(r.actor_id, token);
    } catch (_) {}
    const cid = r.comment_id || null;
    const deleted =
      cid &&
      (r.kind === "comment" ||
        r.kind === "reply" ||
        r.kind === "comment_recommend")
        ? Boolean(commentDeleted[cid])
        : false;
    out.push({
      id: r.id,
      kind: r.kind,
      noteId: r.note_id,
      commentId: cid,
      body: deleted ? "" : r.body || "",
      commentDeleted: deleted,
      noteTitle: titles[r.note_id] || "",
      createdAt: r.created_at,
      readAt: r.read_at,
      actor: actor || {
        id: r.actor_id,
        displayName: "有人",
        avatarUrl: "",
      },
    });
  }
  return out;
}

export async function GET(request) {
  if (!hasServerSupabase()) {
    return NextResponse.json(
      { notifications: [], hasMore: false, nextOffset: 0 },
      { status: 503 },
    );
  }
  const token = readAccessToken(request);
  if (!token) {
    return NextResponse.json({
      notifications: [],
      hasMore: false,
      nextOffset: 0,
    });
  }
  const user = await authGetUser(token);
  if (!user?.id) {
    return NextResponse.json({
      notifications: [],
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
  const rows = await restGet(
    `/social_notifications?select=id,user_id,actor_id,kind,note_id,comment_id,body,created_at,read_at&user_id=eq.${user.id}&order=created_at.desc&offset=${offset}&limit=${pageSize + 1}`,
    { accessToken: token },
  );
  const list = rows || [];
  const hasMore = list.length > pageSize;
  const page = list.slice(0, pageSize);
  const notifications = await mapNotifications(page, token);
  return NextResponse.json({
    notifications,
    hasMore,
    nextOffset: offset + pageSize,
    pageSize,
  });
}

/** DELETE /api/social/notifications?id= — 移除一条提醒（不删评点/文章） */
export async function DELETE(request) {
  if (!hasServerSupabase()) {
    return NextResponse.json({ error: "未配置" }, { status: 503 });
  }
  const token = readAccessToken(request);
  if (!token) return NextResponse.json({ error: "请先登录" }, { status: 401 });
  const user = await authGetUser(token);
  if (!user?.id) return NextResponse.json({ error: "登录失效" }, { status: 401 });
  const { searchParams } = new URL(request.url);
  let id = (searchParams.get("id") || "").trim();
  if (!id) {
    try {
      const body = await request.json();
      id = String(body?.id || "").trim();
    } catch (_) {}
  }
  if (!id) {
    return NextResponse.json({ error: "缺少 id" }, { status: 400 });
  }
  try {
    await restDelete(
      `/social_notifications?id=eq.${encodeURIComponent(id)}&user_id=eq.${user.id}`,
      { accessToken: token, prefer: "return=minimal" },
    );
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json(
      { error: e.message || "移除失败" },
      { status: 502 },
    );
  }
}
