import { NextResponse } from "next/server";
import { readAccessToken } from "../../../../lib/server/session";
import {
  authGetUser,
  fetchProfileServer,
  hasServerSupabase,
} from "../../../../lib/server/supabase";
import { restGet, restPost } from "../../../../lib/server/rest";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function mapComment(m, profiles, recommendedIds) {
  const deleted = Boolean(m.deleted_at);
  const ap = profiles[m.author_id];
  const rp = m.reply_to_user_id ? profiles[m.reply_to_user_id] : null;
  return {
    id: m.id,
    noteId: m.note_id,
    authorId: m.author_id,
    parentId: m.parent_id || null,
    replyToUserId: m.reply_to_user_id || null,
    body: deleted ? "" : m.body || "",
    createdAt: m.created_at,
    deleted,
    deletedBy: m.deleted_by || null,
    recommendCount: Number(m.recommend_count) || 0,
    recommended: recommendedIds.has(m.id),
    authorNickname: ap?.displayName || "",
    authorAvatarUrl: ap?.avatarUrl || "",
    replyToNickname: rp?.displayName || "",
  };
}

const COMMENT_SELECT =
  "id,note_id,author_id,parent_id,reply_to_user_id,body,created_at,deleted_at,deleted_by,recommend_count";
const ROOT_PAGE_SIZE = 20;

function parseTotal(contentRange) {
  // Content-Range: 0-19/123 或 */123
  const m = String(contentRange || "").match(/\/(\d+|\*)\s*$/);
  if (!m || m[1] === "*") return null;
  const n = Number(m[1]);
  return Number.isFinite(n) ? n : null;
}

async function enrichComments(rows, token) {
  const list = rows || [];
  const live = list.filter((m) => !m.deleted_at);
  const liveIds = new Set(live.map((m) => m.id));
  // 已删根留言若还有未删回复，保留占位；已删回复不进列表
  const keep = list.filter((m) => {
    if (!m.deleted_at) return true;
    if (m.parent_id) return false;
    return live.some((r) => r.parent_id === m.id);
  });

  const authorIds = new Set();
  for (const m of keep) {
    authorIds.add(m.author_id);
    if (m.reply_to_user_id) authorIds.add(m.reply_to_user_id);
  }
  const profiles = {};
  await Promise.all(
    [...authorIds].map(async (id) => {
      try {
        profiles[id] = await fetchProfileServer(id, token);
      } catch (_) {}
    }),
  );

  const recommendedIds = new Set();
  if (token && liveIds.size) {
    try {
      const user = await authGetUser(token);
      if (user?.id) {
        const recs = await restGet(
          `/article_comment_recommends?select=comment_id&user_id=eq.${user.id}&comment_id=in.(${[...liveIds].map(encodeURIComponent).join(",")})`,
          { accessToken: token },
        );
        for (const r of recs || []) {
          if (r?.comment_id) recommendedIds.add(r.comment_id);
        }
      }
    } catch (_) {}
  }

  return keep.map((m) => mapComment(m, profiles, recommendedIds));
}

export async function GET(request) {
  if (!hasServerSupabase()) {
    return NextResponse.json(
      { comments: [], hasMore: false, rootTotal: 0, nextOffset: 0 },
      { status: 503 },
    );
  }
  const { searchParams } = new URL(request.url);
  const noteId = (searchParams.get("noteId") || "").trim();
  if (!noteId) {
    return NextResponse.json({
      comments: [],
      hasMore: false,
      rootTotal: 0,
      nextOffset: 0,
    });
  }
  const token = readAccessToken(request);
  const pageSize = Math.min(
    50,
    Math.max(1, Number(searchParams.get("limit")) || ROOT_PAGE_SIZE),
  );
  const offset = Math.max(0, Number(searchParams.get("offset")) || 0);
  const highlightId = (searchParams.get("highlightId") || "").trim();
  const nid = encodeURIComponent(noteId);

  // 顶层留言分页（按红心近似热度，再按时间）；多取 1 条判断 hasMore
  const rootQuery =
    `/article_comments?select=${COMMENT_SELECT}` +
    `&note_id=eq.${nid}&parent_id=is.null&deleted_at=is.null` +
    `&order=recommend_count.desc,created_at.desc` +
    `&offset=${offset}&limit=${pageSize + 1}`;
  const rootRows = (await restGet(rootQuery, { accessToken: token })) || [];
  const hasMore = rootRows.length > pageSize;
  const pageRoots = rootRows.slice(0, pageSize);

  let rootTotal = offset + pageRoots.length + (hasMore ? 1 : 0);
  try {
    const counted = await restGet(
      `/article_comments?select=id&note_id=eq.${nid}&parent_id=is.null&deleted_at=is.null`,
      {
        accessToken: token,
        returnMeta: true,
        headers: {
          Prefer: "count=exact",
          Range: "0-0",
        },
      },
    );
    const total = parseTotal(counted?.contentRange);
    if (total != null) rootTotal = total;
  } catch (_) {}

  const rootIds = pageRoots.map((r) => r.id).filter(Boolean);
  let replyRows = [];
  if (rootIds.length) {
    replyRows =
      (await restGet(
        `/article_comments?select=${COMMENT_SELECT}` +
          `&note_id=eq.${nid}&parent_id=in.(${rootIds.map(encodeURIComponent).join(",")})` +
          `&order=created_at.asc&limit=800`,
        { accessToken: token },
      )) || [];
  }

  // 定位高亮：保证对应根留言+回复在本页结果里
  if (highlightId && offset === 0) {
    try {
      const hitRows =
        (await restGet(
          `/article_comments?select=${COMMENT_SELECT}&id=eq.${encodeURIComponent(highlightId)}&limit=1`,
          { accessToken: token },
        )) || [];
      const hit = hitRows[0];
      if (hit && String(hit.note_id) === noteId) {
        const rootId = hit.parent_id || hit.id;
        if (!rootIds.includes(rootId)) {
          const extraRoots =
            (await restGet(
              `/article_comments?select=${COMMENT_SELECT}&id=eq.${encodeURIComponent(rootId)}&limit=1`,
              { accessToken: token },
            )) || [];
          const extraReplies =
            (await restGet(
              `/article_comments?select=${COMMENT_SELECT}` +
                `&note_id=eq.${nid}&parent_id=eq.${encodeURIComponent(rootId)}` +
                `&order=created_at.asc&limit=200`,
              { accessToken: token },
            )) || [];
          pageRoots.push(...extraRoots);
          replyRows.push(...extraReplies);
        }
      }
    } catch (_) {}
  }

  const byId = new Map();
  for (const row of [...pageRoots, ...replyRows]) {
    if (row?.id) byId.set(row.id, row);
  }
  const comments = await enrichComments([...byId.values()], token);
  return NextResponse.json({
    comments,
    hasMore,
    rootTotal,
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
  const text = String(body.body || "").trim();
  let noteOwnerId = String(body.noteOwnerId || "").trim();
  let parentId = String(body.parentId || "").trim();
  const replyToUserId = String(body.replyToUserId || "").trim();
  if (!noteId || !text) {
    return NextResponse.json({ error: "评点不能为空" }, { status: 400 });
  }

  // 两级扁平：若 parent 本身是回复，提升到根留言
  if (parentId) {
    try {
      const parents = await restGet(
        `/article_comments?select=id,parent_id,deleted_at&id=eq.${encodeURIComponent(parentId)}&limit=1`,
        { accessToken: token },
      );
      const p = Array.isArray(parents) ? parents[0] : parents;
      if (!p || p.deleted_at) {
        return NextResponse.json({ error: "原留言不存在" }, { status: 404 });
      }
      if (p.parent_id) parentId = String(p.parent_id);
    } catch (_) {}
  }

  if (!noteOwnerId) {
    try {
      const notes = await restGet(
        `/notes?select=owner_id&id=eq.${encodeURIComponent(noteId)}&limit=1`,
        { accessToken: token },
      );
      noteOwnerId = String(
        (Array.isArray(notes) ? notes[0] : notes)?.owner_id || "",
      ).trim();
    } catch (_) {}
  }
  const payload = {
    note_id: noteId,
    author_id: user.id,
    body: text,
  };
  if (parentId) payload.parent_id = parentId;
  if (replyToUserId) payload.reply_to_user_id = replyToUserId;

  const rows = await restPost("/article_comments", payload, {
    accessToken: token,
  });
  const row = Array.isArray(rows) ? rows[0] : rows;
  // 留言数由数据库触发器维护，此处不再 bump

  let notifyUid = "";
  let kind = "";
  if (!parentId) {
    kind = "comment";
    notifyUid = noteOwnerId;
  } else if (replyToUserId) {
    kind = "reply";
    notifyUid = replyToUserId;
  }
  if (notifyUid && notifyUid !== user.id && kind) {
    try {
      const notif = {
        user_id: notifyUid,
        actor_id: user.id,
        kind,
        note_id: noteId,
        body: text.length > 80 ? `${text.slice(0, 80)}…` : text,
      };
      if (row?.id) notif.comment_id = row.id;
      await restPost("/social_notifications", notif, {
        accessToken: token,
        prefer: "return=minimal",
      });
    } catch (e) {
      console.error("social_notifications insert failed", e?.message || e);
    }
  }

  const me = await fetchProfileServer(user.id, token);
  let replyToNickname = "";
  if (replyToUserId) {
    try {
      const rp = await fetchProfileServer(replyToUserId, token);
      replyToNickname = rp?.displayName || "";
    } catch (_) {}
  }
  return NextResponse.json({
    comment: {
      id: row?.id,
      noteId,
      authorId: user.id,
      parentId: parentId || null,
      replyToUserId: replyToUserId || null,
      body: text,
      createdAt: row?.created_at || new Date().toISOString(),
      deleted: false,
      deletedBy: null,
      recommendCount: 0,
      recommended: false,
      authorNickname: me?.displayName || "",
      authorAvatarUrl: me?.avatarUrl || "",
      replyToNickname,
    },
  });
}

/** DELETE /api/social/comments?id= — 软删（发布者或文章作者） */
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
    const rows = await restPost(
      `/rpc/soft_delete_comment`,
      { p_id: id },
      { accessToken: token },
    );
    return NextResponse.json(rows || { deleted: true, id });
  } catch (e) {
    const msg = e?.message || "删除失败";
    const status =
      /forbidden/i.test(msg) ? 403 : /not found/i.test(msg) ? 404 : 502;
    return NextResponse.json({ error: msg }, { status });
  }
}
