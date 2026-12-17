/**
 * 壳层路由：英文 slug，与 AppShell 的 nav / mode / tab 对齐。
 * 编辑页（compose）本轮不给地址。
 */

export const EXPLORE_TAB_SLUGS = [
  "follow",
  "reads",
  "fav",
  "mine",
  "inbox",
];

export const NOW_TAB_SLUGS = [
  "today",
  "not_started",
  "expired",
  "completed",
  "calendar",
];

/** 可收录的公开路径前缀（robots / sitemap） */
export const INDEXABLE_PATHS = ["/", "/explore", "/about", "/a/", "/u/", "/download", "/legal/"];

/**
 * @returns {{
 *   nav: string,
 *   mode: string,
 *   nowTab?: string,
 *   exploreTab?: string,
 *   otherTab?: string,
 *   authMode?: string,
 *   articleId?: string,
 *   authorId?: string,
 * }}
 */
export function parseShellPath(pathname) {
  const raw = String(pathname || "/").replace(/\/+$/, "") || "/";
  const parts = raw.split("/").filter(Boolean);

  if (parts[0] === "a" && parts[1]) {
    return {
      nav: "explore",
      mode: "reader",
      exploreTab: "market",
      articleId: decodeURIComponent(parts[1]),
    };
  }
  if (parts[0] === "u" && parts[1]) {
    return {
      nav: "explore",
      mode: "author",
      exploreTab: "market",
      authorId: decodeURIComponent(parts[1]),
    };
  }
  if (parts[0] === "login") {
    return { nav: "explore", mode: "auth", authMode: "login" };
  }
  if (parts[0] === "register") {
    return { nav: "explore", mode: "auth", authMode: "register" };
  }
  if (parts[0] === "settings") {
    return { nav: "explore", mode: "settings" };
  }
  if (parts[0] === "about") {
    return { nav: "other", mode: "feed", otherTab: "about" };
  }
  if (parts[0] === "feedback") {
    return { nav: "other", mode: "feed", otherTab: "support" };
  }
  if (parts[0] === "report") {
    return { nav: "other", mode: "feed", otherTab: "report" };
  }
  if (parts[0] === "notes") {
    return { nav: "notes", mode: "feed" };
  }
  if (parts[0] === "now") {
    const tab = parts[1] && NOW_TAB_SLUGS.includes(parts[1]) ? parts[1] : "today";
    return { nav: "now", mode: "feed", nowTab: tab };
  }
  if (parts[0] === "explore") {
    const tab =
      parts[1] && EXPLORE_TAB_SLUGS.includes(parts[1]) ? parts[1] : "market";
    return { nav: "explore", mode: "feed", exploreTab: tab };
  }

  // `/`：访客默认觉照推荐；登录跳转由 AppShell 处理
  return { nav: "explore", mode: "feed", exploreTab: "market", isHome: true };
}

/**
 * 由壳层状态拼路径。compose 不改地址，返回 null。
 * @returns {string | null}
 */
export function buildShellPath({
  mode,
  nav,
  nowTab = "today",
  exploreTab = "market",
  otherTab = "support",
  authMode = "login",
  articleId = "",
  authorId = "",
} = {}) {
  if (mode === "compose") return null;
  if (mode === "reader" && articleId) {
    return `/a/${encodeURIComponent(articleId)}`;
  }
  if (mode === "author" && authorId) {
    return `/u/${encodeURIComponent(authorId)}`;
  }
  if (mode === "auth") {
    return authMode === "register" ? "/register" : "/login";
  }
  if (mode === "settings") return "/settings";
  if (nav === "notes") return "/notes";
  if (nav === "now") {
    if (!nowTab || nowTab === "today") return "/now";
    return `/now/${nowTab}`;
  }
  if (nav === "other") {
    if (otherTab === "about") return "/about";
    if (otherTab === "report") return "/report";
    return "/feedback";
  }
  if (nav === "explore") {
    if (!exploreTab || exploreTab === "market") return "/explore";
    return `/explore/${exploreTab}`;
  }
  return "/explore";
}

export function authorPath(userId) {
  return `/u/${encodeURIComponent(String(userId || "").trim())}`;
}
