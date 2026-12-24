/** notes 行 ↔ Web API 对象 */

import { normalizeNoteKind } from "../ai-plain";
import { parseNoteTags } from "../note-limits";

function rewriteNoteMediaUrl(url) {
  const raw = String(url || "").trim();
  if (!raw) return "";
  try {
    const u = new URL(raw);
    if (u.hostname.toLowerCase() === "storage.otrue.top") {
      u.protocol = "https:";
      u.host = "storage.tihu.life";
      return u.toString();
    }
    if (
      u.protocol === "http:" &&
      u.hostname.toLowerCase() === "storage.tihu.life"
    ) {
      u.protocol = "https:";
      return u.toString();
    }
  } catch (_) {}
  return raw;
}

/** 与 supabase/schema.sql 的 notes 列对齐 */
export const NOTE_SELECT =
  "id,title,body,format,kind,listing_status,city,cover_url,cover_thumb_url,style_color,board,tags,in_pool,created_at,updated_at,listed_at,remind_at,schedule_at,schedule_end_at,all_day,owner_id,parent_uuid,recur_freq,recur_interval,recur_byday,recur_until,recur_count,remind_offset_min,recur_exceptions,sort_order,pinned_at,completed_at,completed_occurrences,source_note_uuids,default_catalog_snap,deleted_at";

function mapDefaultCatalogSnap(raw) {
  if (raw == null) return null;
  if (typeof raw === "object" && !Array.isArray(raw)) return raw;
  if (typeof raw === "string") {
    const s = raw.trim();
    if (!s || s === "null") return null;
    try {
      const d = JSON.parse(s);
      return d && typeof d === "object" && !Array.isArray(d) ? d : null;
    } catch (_) {
      return null;
    }
  }
  return null;
}

function mapCompletedOccurrences(raw) {
  if (raw == null) return [];
  if (Array.isArray(raw)) return raw;
  if (typeof raw === "string") {
    try {
      const d = JSON.parse(raw);
      return Array.isArray(d) ? d : [];
    } catch (_) {
      return [];
    }
  }
  return [];
}

export function mapNote(r) {
  if (!r) return null;
  return {
    id: r.id,
    title: r.title || "",
    body: r.body || "",
    format: r.format || "plain",
    kind: normalizeNoteKind(r.kind, { fallbackThought: true }) || "thought",
    listingStatus: r.listing_status || "draft",
    city: r.city || "",
    coverUrl: rewriteNoteMediaUrl(r.cover_url),
    coverThumbUrl: rewriteNoteMediaUrl(r.cover_thumb_url),
    styleColor: String(r.style_color || "").trim(),
    board: String(r.board || "").trim(),
    tags: parseNoteTags(r.tags),
    inPool: Boolean(r.in_pool),
    updatedAt: r.updated_at,
    createdAt: r.created_at || r.updated_at || null,
    listedAt: r.listed_at,
    remindAt: r.remind_at,
    scheduleAt: r.schedule_at,
    scheduleEndAt: r.schedule_end_at || null,
    allDay: Boolean(r.all_day),
    recurExceptions: (() => {
      const raw = r.recur_exceptions;
      if (raw == null) return { exdates: [], overrides: [] };
      if (typeof raw === "object" && !Array.isArray(raw)) {
        return {
          exdates: Array.isArray(raw.exdates) ? raw.exdates : [],
          overrides: Array.isArray(raw.overrides) ? raw.overrides : [],
        };
      }
      if (typeof raw === "string") {
        try {
          const d = JSON.parse(raw);
          if (d && typeof d === "object") {
            return {
              exdates: Array.isArray(d.exdates) ? d.exdates : [],
              overrides: Array.isArray(d.overrides) ? d.overrides : [],
            };
          }
        } catch (_) {}
      }
      return { exdates: [], overrides: [] };
    })(),
    ownerId: r.owner_id,
    parentUuid: r.parent_uuid || null,
    recurFreq: r.recur_freq || "",
    recurInterval: r.recur_interval ?? 1,
    recurByday: r.recur_byday || null,
    recurUntil: r.recur_until || null,
    recurCount: r.recur_count ?? null,
    remindOffsetMin:
      r.remind_offset_min == null ? 0 : Number(r.remind_offset_min),
    sortOrder: r.sort_order == null ? 0 : Number(r.sort_order) || 0,
    pinnedAt: r.pinned_at || null,
    completedAt: r.completed_at || null,
    completedOccurrences: mapCompletedOccurrences(r.completed_occurrences),
    sourceNoteUuids: (() => {
      const raw = r.source_note_uuids;
      if (Array.isArray(raw)) return raw.map((x) => String(x));
      if (typeof raw === "string") {
        try {
          const d = JSON.parse(raw);
          return Array.isArray(d) ? d.map((x) => String(x)) : [];
        } catch (_) {
          return [];
        }
      }
      return [];
    })(),
    defaultCatalogSnap: mapDefaultCatalogSnap(r.default_catalog_snap),
  };
}

/** 目录用轻量章节项 */
export function mapChapterMeta(r) {
  if (!r) return null;
  return {
    id: String(r.id || ""),
    title: String(r.title || "").trim() || "未命名章节",
    sortOrder: r.sort_order == null ? 0 : Number(r.sort_order) || 0,
    updatedAt: r.updated_at || null,
  };
}


/** 从请求体解析重复/提醒字段（写入 DB 列名） */
export function recurFieldsFromBody(body, { kind } = {}) {
  const k = normalizeNoteKind(kind || body.kind, { fallbackThought: true }) || "thought";
  if (k !== "practice") {
    return {
      recur_freq: "",
      recur_interval: 1,
      recur_byday: null,
      recur_until: null,
      recur_count: null,
      remind_offset_min: 0,
    };
  }

  let freq = String(body.recurFreq ?? body.recur_freq ?? "")
    .trim()
    .toLowerCase();
  if (!["daily", "weekly", "monthly", "yearly"].includes(freq)) freq = "";

  const interval = Math.max(
    1,
    Number(body.recurInterval ?? body.recur_interval ?? 1) || 1,
  );
  let byday = body.recurByday ?? body.recur_byday ?? null;
  if (byday != null) {
    byday = String(byday).trim().toUpperCase() || null;
  }
  if (freq !== "weekly") byday = freq ? byday : null;

  let until = null;
  const untilRaw = body.recurUntil ?? body.recur_until;
  if (untilRaw) {
    const d = new Date(untilRaw);
    if (!Number.isNaN(d.getTime())) until = d.toISOString();
  }

  let count = body.recurCount ?? body.recur_count;
  if (count != null && count !== "") {
    count = parseInt(String(count), 10);
    if (!Number.isFinite(count) || count <= 0) count = null;
  } else {
    count = null;
  }
  // until / count 互斥：优先 until
  if (until) count = null;
  if (!freq) {
    until = null;
    count = null;
    byday = null;
  }

  let offset = body.remindOffsetMin ?? body.remind_offset_min;
  if (offset == null || offset === "") offset = 0;
  offset = parseInt(String(offset), 10);
  if (!Number.isFinite(offset)) offset = 0;
  // <0 = 不提醒

  return {
    recur_freq: freq,
    recur_interval: interval,
    recur_byday: byday,
    recur_until: until,
    recur_count: count,
    remind_offset_min: offset,
  };
}
