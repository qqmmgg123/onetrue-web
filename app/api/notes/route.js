import { randomUUID } from "crypto";
import { NextResponse } from "next/server";
import { readAccessToken } from "../../../lib/server/session";
import { authGetUser, hasServerSupabase } from "../../../lib/server/supabase";
import { restGet, restPost } from "../../../lib/server/rest";
import { normalizeNoteKind } from "../../../lib/ai-plain";
import { resolveNoteTitleForSave } from "../../../lib/format";
import {
  NOTE_SELECT,
  mapNote,
  recurFieldsFromBody,
} from "../../../lib/server/note-map";
import {
  taxonomyFromBody,
  upsertArticleTags,
  validateNoteWrite,
} from "../../../lib/server/note-taxonomy";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request) {
  if (!hasServerSupabase()) {
    return NextResponse.json({ error: "未配置" }, { status: 503 });
  }
  const token = readAccessToken(request);
  if (!token) {
    return NextResponse.json({ error: "请先登录" }, { status: 401 });
  }
  const user = await authGetUser(token);
  if (!user?.id) {
    return NextResponse.json({ error: "登录失效" }, { status: 401 });
  }
  try {
    const url = new URL(request.url);
    // 用户曾删除的默认践行目录 id（软删 + default: 来源），供补种时跳过
    if (url.searchParams.get("dismissedDefaults") === "1") {
      const rows = await restGet(
        `/notes?select=source_note_uuids&owner_id=eq.${user.id}&kind=eq.practice&deleted_at=not.is.null&limit=200`,
        { accessToken: token },
      );
      const dismissedIds = [];
      const seen = new Set();
      for (const row of rows || []) {
        const sources = row?.source_note_uuids;
        const list = Array.isArray(sources) ? sources : [];
        for (const raw of list) {
          const s = String(raw || "").trim();
          if (!s.startsWith("default:")) continue;
          const id = s.slice("default:".length).trim();
          if (!id || seen.has(id)) continue;
          seen.add(id);
          dismissedIds.push(id);
        }
      }
      return NextResponse.json({ dismissedIds });
    }

    const limitRaw = Number(url.searchParams.get("limit") || 40);
    const offsetRaw = Number(url.searchParams.get("offset") || 0);
    const kindRaw = String(url.searchParams.get("kind") || "").trim();
    const kind = kindRaw ? normalizeNoteKind(kindRaw) || kindRaw : "";
    const pool = url.searchParams.get("pool") === "1";
    const parentUuid = String(url.searchParams.get("parentUuid") || "").trim();
    const limit = Math.min(100, Math.max(1, Number.isFinite(limitRaw) ? limitRaw : 40));
    const offset = Math.max(0, Number.isFinite(offsetRaw) ? offsetRaw : 0);
    const order =
      parentUuid || kind === "practice"
        ? "order=sort_order.asc,updated_at.asc"
        : "order=updated_at.desc";
    const params = [
      `select=${NOTE_SELECT}`,
      `owner_id=eq.${user.id}`,
      "deleted_at=is.null",
      order,
      `limit=${limit}`,
      `offset=${offset}`,
    ];
    if (pool) {
      params.push("or=(kind.eq.thought,in_pool.eq.true)");
    } else if (kind) {
      params.push(`kind=eq.${encodeURIComponent(kind)}`);
      if (kind === "practice" || kind === "insight") {
        params.push("in_pool=eq.false");
      }
    }
    if (parentUuid) {
      params.push(`parent_uuid=eq.${encodeURIComponent(parentUuid)}`);
    } else if (kind === "insight" && !pool) {
      // 顶层文章列表不含章节
      params.push("parent_uuid=is.null");
    }
    const rows = await restGet(`/notes?${params.join("&")}`, {
      accessToken: token,
    });
    const notes = (rows || []).map(mapNote);
    return NextResponse.json({
      notes,
      limit,
      offset,
      hasMore: notes.length >= limit,
    });
  } catch (e) {
    return NextResponse.json(
      { error: e.message, notes: [], hasMore: false },
      { status: 502 },
    );
  }
}

/** 新建笔记；kind=thought|practice|insight；可 listingStatus=listed 上架 */
export async function POST(request) {
  if (!hasServerSupabase()) {
    return NextResponse.json({ error: "未配置" }, { status: 503 });
  }
  const token = readAccessToken(request);
  if (!token) {
    return NextResponse.json({ error: "请先登录" }, { status: 401 });
  }
  const user = await authGetUser(token);
  if (!user?.id) {
    return NextResponse.json({ error: "登录失效" }, { status: 401 });
  }
  let body;
  try {
    body = await request.json();
  } catch (_) {
    return NextResponse.json({ error: "无效 JSON" }, { status: 400 });
  }

  let kind =
    normalizeNoteKind(body.kind, { fallbackThought: true }) || "thought";
  const text = String(body.body || "");
  const format = String(body.format || "quill");
  const listingStatus =
    body.listingStatus === "listed" || body.list === true ? "listed" : "draft";
  const city = String(body.city || "").trim();
  const now = new Date().toISOString();
  const id = body.id || randomUUID();
  let scheduleAt = body.scheduleAt
    ? new Date(body.scheduleAt).toISOString()
    : null;
  let scheduleEndAt = body.scheduleEndAt || body.schedule_end_at
    ? new Date(body.scheduleEndAt ?? body.schedule_end_at).toISOString()
    : null;
  const allDay = Boolean(body.allDay ?? body.all_day);
  let remindAt = body.remindAt ? new Date(body.remindAt).toISOString() : null;
  const recurExceptionsRaw =
    body.recurExceptions ?? body.recur_exceptions ?? null;
  const recurExceptions =
    recurExceptionsRaw &&
    typeof recurExceptionsRaw === "object" &&
    !Array.isArray(recurExceptionsRaw)
      ? recurExceptionsRaw
      : { exdates: [], overrides: [] };

  // 践行必须排期；无 scheduleAt 的「践行」降为念头（进念池）。
  if (kind === "practice" && !scheduleAt) {
    kind = "thought";
  }
  const title = resolveNoteTitleForSave({
    kind,
    title: body.title,
    body: text,
    format,
  });

  if (!text.trim() && !title) {
    return NextResponse.json({ error: "请填写标题或正文" }, { status: 400 });
  }
  const tax = taxonomyFromBody(body);
  const publishingInsight =
    kind === "insight" && listingStatus === "listed" && !tax.inPool;
  const writeErr = validateNoteWrite({
    kind,
    title: body.title,
    body: text,
    format,
    board: tax.board,
    tags: tax.tags,
    publishing: publishingInsight,
  });
  if (writeErr) {
    return NextResponse.json({ error: writeErr }, { status: 400 });
  }

  const recur = recurFieldsFromBody(body, { kind });
  if (kind === "practice" && scheduleAt) {
    if (recur.remind_offset_min < 0) {
      remindAt = null;
    } else if (body.remindAt == null || body.remindAt === "") {
      const ms =
        new Date(scheduleAt).getTime() - recur.remind_offset_min * 60000;
      remindAt = new Date(ms).toISOString();
    }
  } else {
    scheduleAt = null;
    scheduleEndAt = null;
    remindAt = null;
    Object.assign(recur, recurFieldsFromBody({}, { kind: "thought" }));
  }

  const sortOrderRaw = body.sortOrder ?? body.sort_order;
  // Postgres int4：钳制，避免 -Date.now() 溢出导致 502
  let sortOrder = Number.isFinite(Number(sortOrderRaw))
    ? Math.trunc(Number(sortOrderRaw))
    : 0;
  if (sortOrder > 2147483647) sortOrder = 2147483647;
  if (sortOrder < -2147483648) sortOrder = -2147483648;

  const parentUuidRaw = body.parentUuid ?? body.parent_uuid ?? null;
  const parentUuid = parentUuidRaw
    ? String(parentUuidRaw).trim() || null
    : null;
  const isChapter = Boolean(parentUuid);

  if (isChapter) {
    if (kind !== "insight") {
      return NextResponse.json(
        { error: "章节必须是文章类型" },
        { status: 400 },
      );
    }
    const parents = await restGet(
      `/notes?select=id,owner_id,kind,deleted_at&id=eq.${encodeURIComponent(parentUuid)}&owner_id=eq.${user.id}&deleted_at=is.null&limit=1`,
      { accessToken: token },
    );
    const parent = Array.isArray(parents) ? parents[0] : null;
    if (!parent || parent.kind !== "insight") {
      return NextResponse.json({ error: "父文章不存在" }, { status: 400 });
    }
    // 追加章节：若未指定 sort_order，接到末尾
    if (sortOrderRaw == null || sortOrderRaw === "") {
      try {
        const sibs = await restGet(
          `/notes?select=sort_order&parent_uuid=eq.${encodeURIComponent(parentUuid)}&deleted_at=is.null&order=sort_order.desc&limit=1`,
          { accessToken: token },
        );
        const top = Array.isArray(sibs) ? sibs[0] : null;
        const max = top?.sort_order == null ? 0 : Number(top.sort_order) || 0;
        sortOrder = max + 1;
      } catch (_) {
        sortOrder = 1;
      }
    }
  }

  // 文章 / 践行可有封面；章节与念头无封面
  const coverAllowed =
    (kind === "insight" || kind === "practice") && !isChapter;
  const coverUrl = coverAllowed
    ? String(body.coverUrl ?? body.cover_url ?? "").trim()
    : "";
  const coverThumbUrl = coverAllowed
    ? String(body.coverThumbUrl ?? body.cover_thumb_url ?? "").trim()
    : "";
  const styleColor =
    kind === "practice"
      ? String(body.styleColor ?? body.style_color ?? "").trim()
      : "";

  const sourceRaw = body.sourceNoteUuids ?? body.source_note_uuids;
  const sourceNoteUuids = Array.isArray(sourceRaw)
    ? sourceRaw.map((x) => String(x)).filter(Boolean)
    : [];

  const snapRaw = body.defaultCatalogSnap ?? body.default_catalog_snap;
  let defaultCatalogSnap = null;
  if (snapRaw != null && typeof snapRaw === "object" && !Array.isArray(snapRaw)) {
    defaultCatalogSnap = snapRaw;
  }

  const row = {
    id,
    owner_id: user.id,
    kind,
    title,
    body: text,
    format,
    listing_status:
      kind === "insight" && !tax.inPool ? listingStatus : "draft",
    city: isChapter ? "" : city,
    board: kind === "insight" && !isChapter ? tax.board : "",
    tags: kind === "insight" && !isChapter ? tax.tags : [],
    in_pool: Boolean(tax.inPool),
    cover_url: coverUrl,
    cover_thumb_url: coverThumbUrl,
    style_color: styleColor,
    parent_uuid: parentUuid,
    created_at: now,
    updated_at: now,
    listed_at:
      kind === "insight" && listingStatus === "listed" && !tax.inPool
        ? now
        : null,
    schedule_at: scheduleAt,
    schedule_end_at: scheduleEndAt,
    all_day: allDay,
    remind_at: remindAt,
    recur_exceptions: recurExceptions,
    sort_order: sortOrder,
    source_note_uuids: sourceNoteUuids,
    default_catalog_snap: defaultCatalogSnap,
    ...recur,
    deleted_at: null,
  };

  try {
    let rows;
    try {
      rows = await restPost("/notes", row, { accessToken: token });
    } catch (e) {
      const msg = String(e?.message || e || "");
      let retry = row;
      if (
        retry.cover_thumb_url != null &&
        (/cover_thumb_url/i.test(msg) || e?.code === "42703" || e?.code === "PGRST204")
      ) {
        const { cover_thumb_url: _t, ...rest } = retry;
        retry = rest;
      }
      if (
        retry.style_color != null &&
        (/style_color/i.test(msg) || e?.code === "42703" || e?.code === "PGRST204")
      ) {
        const { style_color: _s, ...rest } = retry;
        retry = rest;
      }
      if (retry !== row) {
        rows = await restPost("/notes", retry, { accessToken: token });
      } else {
        throw e;
      }
    }
    const saved = Array.isArray(rows) ? rows[0] : rows;
    if (kind === "insight" && tax.tags.length) {
      await upsertArticleTags(tax.tags, token);
    }
    if (row.listing_status === "listed") {
      try {
        await restPost(
          "/note_stats?on_conflict=note_id",
          {
            note_id: id,
            view_count: 0,
            recommend_count: 0,
            comment_count: 0,
          },
          {
            accessToken: token,
            prefer: "resolution=merge-duplicates,return=minimal",
          },
        );
      } catch (_) {}
    }
    return NextResponse.json({ note: mapNote(saved || row) });
  } catch (e) {
    return NextResponse.json({ error: e.message }, { status: 502 });
  }
}
