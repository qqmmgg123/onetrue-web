import { plainTextFromBody } from "./format";

const HAN_RE = /[\u3400-\u9fff\uf900-\ufaff]/;

/** 是否汉字（抄写对字 / 笔画用） */
export function isHanChar(ch) {
  return typeof ch === "string" && ch.length > 0 && HAN_RE.test(ch[0]);
}

/**
 * 正文 → 抄写单元（优先按句读标点/换行；过长再切）。
 */
export function splitCopyUnits(plain, { maxLen = 24 } = {}) {
  const text = String(plain || "")
    .replace(/\r\n/g, "\n")
    .replace(/\u00a0/g, " ")
    .trim();
  if (!text) return [];

  const chunks = [];
  const parts = text.split(/(?<=[。！？；!\?\n])/);
  for (const raw of parts) {
    const s = raw.replace(/^\n+|\n+$/g, "").trim();
    if (!s) continue;
    if (s.length <= maxLen) {
      chunks.push(s);
      continue;
    }
    let buf = "";
    for (const ch of s) {
      buf += ch;
      if (buf.length >= maxLen && /[，、,；;：:\s]/.test(ch)) {
        chunks.push(buf.trim());
        buf = "";
      } else if (buf.length >= maxLen + 8) {
        chunks.push(buf.trim());
        buf = "";
      }
    }
    if (buf.trim()) chunks.push(buf.trim());
  }
  return chunks.filter(Boolean);
}

export function copyUnitsFromArticleBody(body, format) {
  return splitCopyUnits(plainTextFromBody(body, format));
}

/**
 * 逐字对照：返回与原文等长的状态数组 ok | bad | pending
 * 忽略原文中的空白差异时，以去空白后的序列比较，再映射回展示串。
 */
export function compareCopyInput(target, input) {
  const t = String(target || "");
  const typed = String(input || "");
  const status = [];
  let j = 0;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (/\s/.test(ch)) {
      status.push("skip");
      continue;
    }
    if (j >= typed.length) {
      status.push("pending");
      continue;
    }
    // 跳过用户多打的空白
    while (j < typed.length && /\s/.test(typed[j])) j += 1;
    if (j >= typed.length) {
      status.push("pending");
      continue;
    }
    status.push(typed[j] === ch ? "ok" : "bad");
    j += 1;
  }
  while (j < typed.length && /\s/.test(typed[j])) j += 1;
  const extra = j < typed.length;
  const done =
    !extra && status.every((s) => s === "ok" || s === "skip");
  return { status, done, extra };
}

/** 当前应写的汉字下标（跳过空白与已对完） */
export function nextHanIndex(target, input) {
  const { status } = compareCopyInput(target, input);
  const t = String(target || "");
  for (let i = 0; i < t.length; i++) {
    if (status[i] === "pending" && isHanChar(t[i])) return i;
    if (status[i] === "bad" && isHanChar(t[i])) return i;
  }
  for (let i = 0; i < t.length; i++) {
    if (isHanChar(t[i])) return i;
  }
  return -1;
}
