import { plainTextFromBody } from "./quill-body";

export const NOTE_TITLE_MAX_CHARS = 40;
export const INSIGHT_BODY_MAX_CHARS = 5000;
export const PRACTICE_BODY_MAX_CHARS = 2000;
export const THOUGHT_BODY_MAX_CHARS = 5000;
export const BOARD_TAG_MAX_COUNT = 10;
export const TAG_MAX_CHARS = 16;

export const ARTICLE_BOARDS_FALLBACK = [
  { id: "classic", name: "经典", sortOrder: 1 },
  { id: "insight", name: "感悟", sortOrder: 2 },
];

export function noteBodyMaxChars(kind) {
  if (kind === "practice") return PRACTICE_BODY_MAX_CHARS;
  if (kind === "insight") return INSIGHT_BODY_MAX_CHARS;
  return THOUGHT_BODY_MAX_CHARS;
}

export function normalizeNoteTitle(raw) {
  return String(raw || "").trim();
}

export function plainBodyLength(body, format) {
  return String(plainTextFromBody(body, format) || "").length;
}

export function normalizeTagName(raw) {
  const s = String(raw || "").trim();
  if (!s) return "";
  if (/\s/.test(s)) return "";
  if (s.length > TAG_MAX_CHARS) return "";
  return s;
}

export function tagNameError(raw) {
  const s = String(raw || "").trim();
  if (!s) return "请填写标签名";
  if (/\s/.test(s)) return "标签名不能包含空格";
  if (s.length > TAG_MAX_CHARS) return `标签名最多 ${TAG_MAX_CHARS} 个字`;
  return "";
}

export function parseNoteTags(raw) {
  let list = raw;
  if (typeof raw === "string") {
    const s = raw.trim();
    if (!s || s === "null") return [];
    try {
      list = JSON.parse(s);
    } catch (_) {
      return [];
    }
  }
  if (!Array.isArray(list)) return [];
  const out = [];
  const seen = new Set();
  for (const item of list) {
    const name = normalizeTagName(item);
    if (!name) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(name);
  }
  return out;
}

export function boardTagUsedCount(board, tags) {
  const n = parseNoteTags(tags).length;
  return String(board || "").trim() ? n + 1 : n;
}

export function validateTitleForSave({ kind, title, publishing }) {
  const t = normalizeNoteTitle(title);
  if (t.length > NOTE_TITLE_MAX_CHARS) {
    return `标题最多 ${NOTE_TITLE_MAX_CHARS} 个字`;
  }
  if (publishing && kind === "insight" && !t) return "请填写标题";
  return "";
}

export function validateBodyLength({ kind, body, format }) {
  const max = noteBodyMaxChars(kind);
  const n = plainBodyLength(body, format);
  if (n > max) return `正文最多 ${max} 字`;
  return "";
}

export function validateBoardTags({ board, tags, publishing }) {
  if (publishing && !String(board || "").trim()) return "请选择发布版面";
  if (boardTagUsedCount(board, tags) > BOARD_TAG_MAX_COUNT) {
    return `版面和标签合计最多 ${BOARD_TAG_MAX_COUNT} 个`;
  }
  for (const t of parseNoteTags(tags)) {
    const err = tagNameError(t);
    if (err) return err;
  }
  return "";
}
