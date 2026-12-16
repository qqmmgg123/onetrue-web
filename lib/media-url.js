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

/** 去掉已有 imageView2 / imageMogr2（含错误的 `?v=1|imageView2/...`）。 */
export function stripImageProcess(url) {
  let raw = String(url || "").trim();
  if (!raw) return "";
  raw = raw.replace(/\|imageView2\/[^|&?#]*/g, "");
  raw = raw.replace(/\|imageMogr2\/[^|&?#]*/g, "");
  raw = raw.replace(/([?&])imageView2\/[^&|#]*/g, "$1");
  raw = raw.replace(/([?&])imageMogr2\/[^&|#]*/g, "$1");
  raw = raw.replace(/\?&/g, "?");
  raw = raw.replace(/&&+/g, "&");
  raw = raw.replace(/[?&]+$/g, "");
  return raw;
}

/**
 * 七牛图片处理。已有 query 时用 `&`
 *（`|` 会被吃进 v= 导致缩放完全失效）。
 */
export function imageViewUrl(url, style) {
  const played = rewriteLegacyMediaUrl(url);
  if (!played) return "";
  const styleNorm = String(style || "").replace(/^imageView2\//, "");
  if (!styleNorm) return mediaDisplayUrl(played);
  const raw = stripImageProcess(played);
  if (!raw) return "";
  const sep = raw.includes("?") ? "&" : "?";
  return mediaDisplayUrl(`${raw}${sep}imageView2/${styleNorm}`);
}

/** 列表封面：卡片约 220–360 CSS px，取 2× ≈ 480 */
export function coverListUrl(url) {
  return imageViewUrl(url, "2/w/480/q/75");
}

/** 详情/编辑封面：内容区约 720，取 2× = 1440 */
export function coverDisplayUrl(url) {
  return imageViewUrl(url, "2/w/1440/q/80");
}

/** 列表小头像：常见 28×28，取 2× = 56 */
export function avatarListUrl(url) {
  return imageViewUrl(url, "1/w/56/h/56/q/80");
}

/** 列表/卡片里的正文插图 */
export function bodyListUrl(url) {
  return imageViewUrl(url, "2/w/480/q/75");
}

/** 觉照卡片正文缩略方图（约 40 CSS px，取 2×） */
export function bodyThumbUrl(url) {
  return imageViewUrl(url, "1/w/96/h/96/q/75");
}

/** 阅读页正文插图：内容区约 720，取 2× = 1440 */
export function bodyDisplayUrl(url) {
  return imageViewUrl(url, "2/w/1440/q/80");
}
