import { NextResponse } from "next/server";
import { readAccessToken } from "../../../../lib/server/session";
import { authGetUser, hasServerSupabase } from "../../../../lib/server/supabase";
import { restGet, restPatch, restPost } from "../../../../lib/server/rest";
import { normalizeNoteKind } from "../../../../lib/ai-plain";
import { resolveNoteTitleForSave } from "../../../../lib/format";
import {
  NOTE_SELECT,
  mapNote,
  recurFieldsFromBody,
} from "../../../../lib/server/note-map";
import {
  taxonomyFromBody,
  upsertArticleTags,
  validateNoteWrite,
} from "../../../../lib/server/note-taxonomy";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

async function requireUser(request) {
  if (!hasServerSupabase()) {
    return { error: NextResponse.json({ error: "未配置" }, { status: 503 }) };
  }
  const token = readAccessToken(request);
  if (!token) {
    return { error: NextResponse.json({ error: "请先登录" }, { status: 401 }) };
  }
  const user = await authGetUser(token);
  if (!user?.id) {
    return { error: NextResponse.json({ error: "登录失效" }, { status: 401 }) };
  }
  return { token, user };
}

/** 更新已有笔记（与 App saveNote 对齐的核心字段） */
export async function PATCH(request, { params }) {
  const auth = await requireUser(request);
  if (auth.error) return auth.error;
  const { token, user } = auth;
  const id = String(params?.id || "").trim();
  if (!id) {
    return NextResponse.json({ error: "缺少 id" }, { status: 400 });
  }

  let body;
  try {
    body = await request.json();
  } catch (_) {
    return NextResponse.json({ error: "无效 JSON" }, { status: 400 });
  }

  try {
    const existing = await restGet(
      `/notes?select=${NOTE_SELECT}&id=eq.${encodeURIComponent(id)}&owner_id=eq.${user.id}&deleted_at=is.null&limit=1`,
      { accessToken: token },
    );
    const cur = Array.isArray(existing) ? existing[0] : null;
    if (!cur) {
      return NextResponse.json({ error: "笔记不存在" }, { status: 404 });
    }

    const now = new Date().toISOString();
    const patch = { updated_at: now };

    if (body.body != null) patch.body = String(body.body);
    if (body.format != null) patch.format = String(body.format);
    if (body.kind != null) {
      const nk =
        normalizeNoteKind(body.kind, { fallbackThought: true }) || cur.kind;
      patch.kind = nk;
    }
    if (body.city != null) patch.city = String(body.city).trim();
    if (body.coverUrl != null || body.cover_url != null) {
      patch.cover_url = String(body.coverUrl ?? body.cover_url ?? "").trim();
    }
    if (body.coverThumbUrl != null || body.cover_thumb_url != null) {
      patch.cover_thumb_url = String(
        body.coverThumbUrl ?? body.cover_thumb_url ?? "",
      ).trim();
    }
    if (body.styleColor != null || body.style_color != null) {
      patch.style_color = String(
        body.styleColor ?? body.style_color ?? "",
      ).trim();
    }
    if (body.sortOrder != null || body.sort_order != null) {
      const so = Number(body.sortOrder ?? body.sort_order);
      if (Number.isFinite(so)) patch.sort_order = Math.trunc(so);
    }
    if (body.parentUuid !== undefined || body.parent_uuid !== undefined) {
      const raw = body.parentUuid ?? body.parent_uuid;
      patch.parent_uuid = raw ? String(raw).trim() || null : null;
    }
    if (body.pinnedAt !== undefined || body.pinned_at !== undefined) {
      const raw = body.pinnedAt ?? body.pinned_at;
      if (raw === null || raw === "") patch.pinned_at = null;
      else {
        const d = new Date(raw);
        patch.pinned_at = Number.isNaN(d.getTime()) ? null : d.toISOString();
      }
    }
    if (body.completedAt !== undefined || body.completed_at !== undefined) {
      const raw = body.completedAt ?? body.completed_at;
      if (raw === null || raw === "") patch.completed_at = null;
      else {
        const d = new Date(raw);
        patch.completed_at = Number.isNaN(d.getTime()) ? null : d.toISOString();
      }
    }
    if (
      body.completedOccurrences !== undefined ||
      body.completed_occurrences !== undefined
    ) {
      const raw = body.completedOccurrences ?? body.completed_occurrences;
      if (raw == null) patch.completed_occurrences = [];
      else if (Array.isArray(raw)) patch.completed_occurrences = raw;
      else if (typeof raw === "string") {
        try {
          const d = JSON.parse(raw);
          patch.completed_occurrences = Array.isArray(d) ? d : [];
        } catch (_) {
          patch.completed_occurrences = [];
        }
      } else {
        patch.completed_occurrences = [];
      }
    }

    let nextKind =
      normalizeNoteKind(patch.kind || cur.kind, { fallbackThought: true }) ||
      "thought";
    patch.kind = nextKind;
    const nextBody = patch.body != null ? patch.body : cur.body;
    const nextFormat = patch.format || cur.format || "quill";
    // 与 App 一致：笔记/备忘空标题用正文截取
    if (body.title != null || body.body != null || body.kind != null) {
      const rawTitle =
        body.title != null ? body.title : cur.title || "";
      if (nextKind === "insight" && !String(rawTitle || "").trim()) {
        const pooling = Boolean(body.inPool ?? body.in_pool);
        if (!pooling) {
          return NextResponse.json({ error: "请填写标题" }, { status: 400 });
        }
      }
      patch.title = resolveNoteTitleForSave({
        kind: nextKind,
        title: rawTitle,
        body: nextBody,
        format: nextFormat,
      });
    }

    if (body.scheduleAt !== undefined) {
      patch.schedule_at = body.scheduleAt
        ? new Date(body.scheduleAt).toISOString()
        : null;
    }
    if (
      body.scheduleEndAt !== undefined ||
      body.schedule_end_at !== undefined
    ) {
      const raw = body.scheduleEndAt ?? body.schedule_end_at;
      patch.schedule_end_at = raw ? new Date(raw).toISOString() : null;
    }
    if (body.allDay !== undefined || body.all_day !== undefined) {
      patch.all_day = Boolean(body.allDay ?? body.all_day);
    }
    if (
      body.recurExceptions !== undefined ||
      body.recur_exceptions !== undefined
    ) {
      const raw = body.recurExceptions ?? body.recur_exceptions;
      if (raw == null) patch.recur_exceptions = { exdates: [], overrides: [] };
      else if (typeof raw === "object" && !Array.isArray(raw)) {
        patch.recur_exceptions = raw;
      } else {
        patch.recur_exceptions = { exdates: [], overrides: [] };
      }
    }
    if (body.remindAt !== undefined) {
      patch.remind_at = body.remindAt
        ? new Date(body.remindAt).toISOString()
        : null;
    }
    if (
      body.sourceNoteUuids !== undefined ||
      body.source_note_uuids !== undefined
    ) {
      const raw = body.sourceNoteUuids ?? body.source_note_uuids;
      if (raw == null) patch.source_note_uuids = [];
      else if (Array.isArray(raw)) {
        patch.source_note_uuids = raw.map((x) => String(x)).filter(Boolean);
      } else {
        patch.source_note_uuids = [];
      }
    }
    if (
      body.defaultCatalogSnap !== undefined ||
      body.default_catalog_snap !== undefined
    ) {
      const raw = body.defaultCatalogSnap ?? body.default_catalog_snap;
      if (raw == null) patch.default_catalog_snap = null;
      else if (typeof raw === "object" && !Array.isArray(raw)) {
        patch.default_catalog_snap = raw;
      } else {
        patch.default_catalog_snap = null;
      }
    }

    const recurTouched =
      body.recurFreq != null ||
      body.recur_freq != null ||
      body.recurByday != null ||
      body.recurUntil != null ||
      body.recurCount != null ||
      body.remindOffsetMin != null ||
      body.remind_offset_min != null ||
      body.kind != null;

    if (recurTouched || nextKind !== "practice") {
      const recur = recurFieldsFromBody(
        {
          ...body,
          recurFreq: body.recurFreq ?? body.recur_freq ?? cur.recur_freq,
          recurInterval:
            body.recurInterval ?? body.recur_interval ?? cur.recur_interval,
          recurByday: body.recurByday ?? body.recur_byday ?? cur.recur_byday,
          recurUntil: body.recurUntil ?? body.recur_until ?? cur.recur_until,
          recurCount: body.recurCount ?? body.recur_count ?? cur.recur_count,
          remindOffsetMin:
            body.remindOffsetMin ??
            body.remind_offset_min ??
            cur.remind_offset_min,
        },
        { kind: nextKind },
      );
      Object.assign(patch, recur);
    }

    if (nextKind === "practice") {
      const scheduleAt =
        patch.schedule_at !== undefined
          ? patch.schedule_at
          : cur.schedule_at;
      if (scheduleAt) {
        const offset =
          patch.remind_offset_min != null
            ? patch.remind_offset_min
            : cur.remind_offset_min ?? 0;
        const sched = scheduleAt;
        if (offset < 0) {
          patch.remind_at = null;
        } else if (body.remindAt === undefined) {
          patch.remind_at = new Date(
            new Date(sched).getTime() - offset * 60000,
          ).toISOString();
        }
      } else {
        // 清空排期的践行 → 念头
        nextKind = "thought";
        patch.kind = "thought";
        patch.schedule_at = null;
        patch.remind_at = null;
        Object.assign(
          patch,
          recurFieldsFromBody({}, { kind: "thought" }),
        );
      }
    } else {
      patch.schedule_at = null;
      patch.remind_at = null;
    }

    let listingStatus = cur.listing_status || "draft";
    if (body.listingStatus === "listed" || body.list === true) {
      listingStatus = "listed";
    } else if (body.listingStatus === "draft" || body.list === false) {
      listingStatus = "draft";
    }
    const taxTouched =
      body.board != null ||
      body.tags != null ||
      body.inPool != null ||
      body.in_pool != null;
    const tax = taxonomyFromBody({
      board: body.board != null ? body.board : cur.board,
      tags: body.tags != null ? body.tags : cur.tags,
      inPool: body.inPool ?? body.in_pool ?? cur.in_pool,
    });
    if (taxTouched || body.listingStatus != null || body.list != null) {
      patch.board = nextKind === "insight" ? tax.board : "";
      patch.tags = nextKind === "insight" ? tax.tags : [];
      patch.in_pool = tax.inPool;
      if (tax.inPool) listingStatus = "draft";
    }
    const nextParent =
      patch.parent_uuid !== undefined ? patch.parent_uuid : cur.parent_uuid;
    const isChapter = Boolean(nextParent);
    if (nextKind === "thought") {
      listingStatus = "draft";
      patch.cover_url = "";
      patch.cover_thumb_url = "";
      patch.parent_uuid = null;
    } else if (nextKind === "practice") {
      // 践行可有封面；非文章不上架
      listingStatus = "draft";
      patch.parent_uuid = null;
      if (isChapter) {
        patch.cover_url = "";
        patch.cover_thumb_url = "";
      }
    } else if (isChapter) {
      // 章节无封面
      patch.cover_url = "";
      patch.cover_thumb_url = "";
    }
    patch.listing_status = listingStatus;
    if (listingStatus === "listed" && !cur.listed_at) {
      patch.listed_at = now;
    } else if (listingStatus !== "listed") {
      patch.listed_at = null;
    }

    if (
      (patch.title != null && !patch.title) ||
      (patch.title === undefined && !(cur.title || "").trim())
    ) {
      const kind = nextKind;
      patch.title =
        kind === "insight"
          ? "无标题文章"
          : kind === "practice"
            ? "践行"
            : "念头";
    }

    const text = patch.body != null ? patch.body : cur.body || "";
    const title = patch.title != null ? patch.title : cur.title || "";
    const publishingInsight =
      nextKind === "insight" && listingStatus === "listed" && !tax.inPool;
    const writeErr = validateNoteWrite({
      kind: nextKind,
      title,
      body: text,
      format: nextFormat,
      board: tax.board,
      tags: tax.tags,
      publishing: publishingInsight,
    });
    if (writeErr) {
      return NextResponse.json({ error: writeErr }, { status: 400 });
    }
    const plainProbe = String(text).trim();
    const looksEmpty =
      !plainProbe ||
      plainProbe === '[{"insert":"\\n"}]' ||
      plainProbe === '[{"insert":"\n"}]';
    if (looksEmpty && !String(title).trim()) {
      return NextResponse.json({ error: "请填写标题或正文" }, { status: 400 });
    }

    let rows;
    try {
      rows = await restPatch(
        `/notes?id=eq.${encodeURIComponent(id)}&owner_id=eq.${user.id}`,
        patch,
        { accessToken: token },
      );
    } catch (e) {
      const msg = String(e?.message || e || "");
      let retry = patch;
      if (
        retry.cover_thumb_url != null &&
        (/cover_thumb_url/i.test(msg) ||
          e?.code === "42703" ||
          e?.code === "PGRST204")
      ) {
        const { cover_thumb_url: _t, ...rest } = retry;
        retry = rest;
      }
      if (
        retry.style_color != null &&
        (/style_color/i.test(msg) ||
          e?.code === "42703" ||
          e?.code === "PGRST204")
      ) {
        const { style_color: _s, ...rest } = retry;
        retry = rest;
      }
      if (retry !== patch) {
        rows = await restPatch(
          `/notes?id=eq.${encodeURIComponent(id)}&owner_id=eq.${user.id}`,
          retry,
          { accessToken: token },
        );
      } else {
        throw e;
      }
    }
    const saved = Array.isArray(rows) ? rows[0] : rows;
    if (nextKind === "insight" && tax.tags.length) {
      await upsertArticleTags(tax.tags, token);
    }

    if (listingStatus === "listed") {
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

    return NextResponse.json({ note: mapNote(saved || { ...cur, ...patch }) });
  } catch (e) {
    return NextResponse.json({ error: e.message }, { status: 502 });
  }
}

export async function GET(request, { params }) {
  const auth = await requireUser(request);
  if (auth.error) return auth.error;
  const { token, user } = auth;
  const id = String(params?.id || "").trim();
  if (!id) {
    return NextResponse.json({ error: "缺少 id" }, { status: 400 });
  }
  try {
    const rows = await restGet(
      `/notes?select=${NOTE_SELECT}&id=eq.${encodeURIComponent(id)}&owner_id=eq.${user.id}&deleted_at=is.null&limit=1`,
      { accessToken: token },
    );
    const row = Array.isArray(rows) ? rows[0] : null;
    if (!row) {
      return NextResponse.json({ error: "笔记不存在" }, { status: 404 });
    }
    return NextResponse.json({ note: mapNote(row) });
  } catch (e) {
    return NextResponse.json({ error: e.message }, { status: 502 });
  }
}

/** 软删除 */
export async function DELETE(request, { params }) {
  const auth = await requireUser(request);
  if (auth.error) return auth.error;
  const { token, user } = auth;
  const id = String(params?.id || "").trim();
  if (!id) {
    return NextResponse.json({ error: "缺少 id" }, { status: 400 });
  }
  try {
    const now = new Date().toISOString();
    const rows = await restPatch(
      `/notes?id=eq.${encodeURIComponent(id)}&owner_id=eq.${user.id}&deleted_at=is.null`,
      { deleted_at: now, updated_at: now },
      { accessToken: token },
    );
    const saved = Array.isArray(rows) ? rows[0] : rows;
    if (!saved) {
      return NextResponse.json({ error: "笔记不存在" }, { status: 404 });
    }
    // 删父篇时级联软删子章
    if (!saved.parent_uuid && saved.kind === "insight") {
      try {
        await restPatch(
          `/notes?parent_uuid=eq.${encodeURIComponent(id)}&owner_id=eq.${user.id}&deleted_at=is.null`,
          { deleted_at: now, updated_at: now },
          { accessToken: token },
        );
      } catch (_) {}
    }
    return NextResponse.json({ ok: true, note: mapNote(saved) });
  } catch (e) {
    return NextResponse.json({ error: e.message }, { status: 502 });
  }
}
