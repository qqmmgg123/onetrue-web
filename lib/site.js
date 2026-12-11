export function siteOrigin() {
  const explicit = (process.env.NEXT_PUBLIC_SITE_URL || "").replace(/\/+$/, "");
  if (explicit) return explicit;
  if (process.env.NEXT_PUBLIC_SHARE_WEB_BASE) {
    return String(process.env.NEXT_PUBLIC_SHARE_WEB_BASE).replace(/\/+$/, "");
  }
  if (process.env.EDGEONE_SITE_URL) {
    return String(process.env.EDGEONE_SITE_URL).replace(/\/+$/, "");
  }
  if (process.env.VERCEL_URL) return `https://${process.env.VERCEL_URL}`;
  return "";
}

/** 未配置环境变量时的兜底 APK（与七牛覆盖发布路径一致） */
export const DEFAULT_APP_DOWNLOAD_URL =
  "https://storage.tihu.life/app/rent_agent.apk";

/** 历史 storage.otrue.top / 明文 http → 现行七牛域名 */
export function rewriteAppMediaUrl(url) {
  let raw = String(url || "").trim();
  if (!raw) return "";
  raw = raw.replace(/https?:\/\/storage\.otrue\.top/gi, "https://storage.tihu.life");
  raw = raw.replace(/https?:\/\/(?:www\.)?otrue\.top/gi, "https://tihu.life");
  raw = raw.replace(/^http:\/\/storage\.tihu\.life/i, "https://storage.tihu.life");
  return raw;
}

export function appDownloadUrl() {
  const raw =
    (process.env.NEXT_PUBLIC_APP_DOWNLOAD_URL || "").trim() ||
    DEFAULT_APP_DOWNLOAD_URL;
  return rewriteAppMediaUrl(raw) || DEFAULT_APP_DOWNLOAD_URL;
}

const DEFAULT_APP_DOWNLOAD_HINT = "下载醍醐 App（Android）";

/** 环境变量若因编码损坏成乱码，回退默认文案。 */
export function appDownloadHint() {
  const raw = String(process.env.NEXT_PUBLIC_APP_DOWNLOAD_HINT || "").trim();
  if (!raw) return DEFAULT_APP_DOWNLOAD_HINT;
  // 正常文案应含「下载」；乱码常见为「涓」「锛」等
  if (!raw.includes("下载") || /[涓姍锛圓]/.test(raw)) {
    return DEFAULT_APP_DOWNLOAD_HINT;
  }
  return raw;
}

/** 与 APK 同目录的 version.json */
export function appUpdateManifestUrl(apkUrl = appDownloadUrl()) {
  const raw = (apkUrl || "").trim();
  if (!raw) return "";
  try {
    const u = new URL(raw);
    u.pathname = u.pathname.replace(/[^/]+$/, "version.json");
    u.search = "";
    u.hash = "";
    return u.toString();
  } catch (_) {
    return "";
  }
}

export function articleSharePath(id) {
  return `/a/${encodeURIComponent(id)}`;
}
