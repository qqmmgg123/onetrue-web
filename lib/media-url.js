"use client";

const LEGACY_MEDIA_HOST = "storage.otrue.top";
const NEW_MEDIA_BASE =
  (typeof process !== "undefined" &&
    (process.env.NEXT_PUBLIC_QINIU_PUBLIC_BASE ||
      process.env.QINIU_PUBLIC_BASE)) ||
  "https://storage.tihu.life";

/** 历史域名迁到 storage.tihu.life（同 path） */
export function rewriteLegacyMediaUrl(url) {
  const raw = String(url || "").trim();
  if (!raw) return "";
  try {
    const u = new URL(raw, "https://dummy.local");
    if (u.hostname.toLowerCase() !== LEGACY_MEDIA_HOST) return raw;
    const base = String(NEW_MEDIA_BASE || "https://storage.tihu.life")
      .trim()
      .replace(/\/+$/, "");
    const b = new URL(base.includes("://") ? base : `https://${base}`);
    u.protocol = b.protocol;
    u.host = b.host;
    return u.toString();
  } catch (_) {
    return raw;
  }
}

/**
 * HTTPS 站点加载七牛测试域 http 图会被浏览器拦截（混合内容）。
 * 统一走同源代理展示；并改写已废弃的 storage.otrue.top。
 */
export function mediaDisplayUrl(url) {
  const raw = rewriteLegacyMediaUrl(url);
  if (!raw) return "";
  if (typeof window === "undefined") return raw;
  try {
    const u = new URL(raw, window.location.origin);
    const pageHttps = window.location.protocol === "https:";
    if (pageHttps && u.protocol === "http:") {
      return `/api/media/proxy?u=${encodeURIComponent(u.toString())}`;
    }
    return u.toString();
  } catch (_) {
    return raw;
  }
}
