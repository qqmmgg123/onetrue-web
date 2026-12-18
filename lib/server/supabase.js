import {
  hasServerSupabase,
  supabaseAnonKey,
  supabaseServiceKey,
  supabaseUrl,
} from "./env";

export { hasServerSupabase };

function baseHeaders(token) {
  const key = supabaseAnonKey();
  return {
    apikey: key,
    Authorization: `Bearer ${token || key}`,
    Accept: "application/json",
  };
}

export async function authPasswordGrant(email, password) {
  const res = await fetch(
    `${supabaseUrl()}/auth/v1/token?grant_type=password`,
    {
      method: "POST",
      headers: {
        ...baseHeaders(),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ email, password }),
    },
  );
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(
      data.error_description || data.msg || data.error || "登录失败",
    );
    err.status = res.status;
    throw err;
  }
  return data;
}

/** 邮箱+密码注册；若开启邮箱确认则无 session，需再 verify OTP */
export async function authSignUp({ email, password, nickname = "" }) {
  const body = {
    email: String(email || "").trim(),
    password: String(password || ""),
  };
  const nick = String(nickname || "").trim();
  if (nick) {
    body.data = { display_name: nick, full_name: nick };
  }
  const res = await fetch(`${supabaseUrl()}/auth/v1/signup`, {
    method: "POST",
    headers: {
      ...baseHeaders(),
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(
      data.error_description || data.msg || data.error || "注册失败",
    );
    err.status = res.status;
    throw err;
  }
  return data;
}

/**
 * 校验邮箱/短信 OTP。
 * type: signup | email | sms | phone_change …
 */
export async function authVerifyOtp({
  email = "",
  phone = "",
  token,
  type = "signup",
}) {
  const payload = {
    type: String(type || "signup"),
    token: String(token || "").trim(),
  };
  const e = String(email || "").trim();
  const p = String(phone || "").trim();
  if (e) payload.email = e;
  if (p) payload.phone = p;
  const res = await fetch(`${supabaseUrl()}/auth/v1/verify`, {
    method: "POST",
    headers: {
      ...baseHeaders(),
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(
      data.error_description || data.msg || data.error || "验证码错误",
    );
    err.status = res.status;
    throw err;
  }
  return data;
}

/** 忘记密码：发送恢复邮件（模板需含 {{ .Token }} 才是验证码） */
export async function authRecoverPassword(email) {
  const e = String(email || "").trim();
  const res = await fetch(`${supabaseUrl()}/auth/v1/recover`, {
    method: "POST",
    headers: {
      ...baseHeaders(),
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ email: e }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(
      data.error_description || data.msg || data.error || "发送失败",
    );
    err.status = res.status;
    throw err;
  }
  return data;
}

/** 已登录会话下更新密码 */
export async function authUpdatePassword(accessToken, password) {
  const res = await fetch(`${supabaseUrl()}/auth/v1/user`, {
    method: "PUT",
    headers: {
      ...baseHeaders(accessToken),
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ password: String(password || "") }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(
      data.error_description || data.msg || data.error || "更新密码失败",
    );
    err.status = res.status;
    throw err;
  }
  return data;
}

/** 重发注册/登录验证码（邮箱或手机） */
export async function authResendOtp({
  email = "",
  phone = "",
  type = "signup",
}) {
  const payload = { type: String(type || "signup") };
  const e = String(email || "").trim();
  const p = String(phone || "").trim();
  if (e) payload.email = e;
  if (p) payload.phone = p;
  const res = await fetch(`${supabaseUrl()}/auth/v1/resend`, {
    method: "POST",
    headers: {
      ...baseHeaders(),
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(
      data.error_description || data.msg || data.error || "发送失败",
    );
    err.status = res.status;
    throw err;
  }
  return data;
}

/** 手机号 OTP（登录/注册一体，需在 Supabase 配置国内短信通道） */
export async function authPhoneOtp(phone, { createUser = true } = {}) {
  const res = await fetch(`${supabaseUrl()}/auth/v1/otp`, {
    method: "POST",
    headers: {
      ...baseHeaders(),
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      phone: String(phone || "").trim(),
      create_user: createUser,
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(
      data.error_description || data.msg || data.error || "发送验证码失败",
    );
    err.status = res.status;
    throw err;
  }
  return data;
}

/** 用 refresh_token 换新的 access_token（与 App Supabase Auth 相同） */
export async function authRefreshGrant(refreshToken) {
  const rt = String(refreshToken || "").trim();
  if (!rt) {
    const err = new Error("缺少 refresh_token");
    err.status = 401;
    throw err;
  }
  const res = await fetch(
    `${supabaseUrl()}/auth/v1/token?grant_type=refresh_token`,
    {
      method: "POST",
      headers: {
        ...baseHeaders(),
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ refresh_token: rt }),
    },
  );
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(
      data.error_description || data.msg || data.error || "刷新登录失败",
    );
    err.status = res.status;
    throw err;
  }
  return data;
}

export async function authGetUser(accessToken) {
  if (!accessToken) return null;
  const res = await fetch(`${supabaseUrl()}/auth/v1/user`, {
    headers: baseHeaders(accessToken),
  });
  if (!res.ok) return null;
  return res.json();
}

export async function authSignOut(accessToken) {
  if (!accessToken) return;
  await fetch(`${supabaseUrl()}/auth/v1/logout`, {
    method: "POST",
    headers: baseHeaders(accessToken),
  }).catch(() => {});
}

/**
 * PostgREST GET
 * @param {string} path 如 /notes?select=...
 * @param {{ accessToken?: string, service?: boolean }} opts
 */
export async function restGet(path, opts = {}) {
  const key = opts.service && supabaseServiceKey()
    ? supabaseServiceKey()
    : supabaseAnonKey();
  const token = opts.accessToken || key;
  const res = await fetch(`${supabaseUrl()}/rest/v1${path}`, {
    headers: {
      apikey: key,
      Authorization: `Bearer ${token}`,
      Accept: "application/json",
    },
    cache: "no-store",
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    const err = new Error(text || `REST ${res.status}`);
    err.status = res.status;
    throw err;
  }
  return res.json();
}

export async function restPost(path, body, opts = {}) {
  const key = opts.service && supabaseServiceKey()
    ? supabaseServiceKey()
    : supabaseAnonKey();
  const token = opts.accessToken || key;
  const res = await fetch(`${supabaseUrl()}/rest/v1${path}`, {
    method: "POST",
    headers: {
      apikey: key,
      Authorization: `Bearer ${token}`,
      Accept: "application/json",
      "Content-Type": "application/json",
      Prefer: opts.prefer || "return=representation",
    },
    body: JSON.stringify(body ?? {}),
    cache: "no-store",
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    const err = new Error(text || `REST POST ${res.status}`);
    err.status = res.status;
    throw err;
  }
  const text = await res.text().catch(() => "");
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch (_) {
    return text;
  }
}

export async function restUpsert(table, row, opts = {}) {
  const key = opts.service && supabaseServiceKey()
    ? supabaseServiceKey()
    : supabaseAnonKey();
  const token = opts.accessToken || key;
  const select = opts.select ? `?select=${encodeURIComponent(opts.select)}` : "";
  const res = await fetch(`${supabaseUrl()}/rest/v1/${table}${select}`, {
    method: "POST",
    headers: {
      apikey: key,
      Authorization: `Bearer ${token}`,
      Accept: "application/json",
      "Content-Type": "application/json",
      Prefer: "resolution=merge-duplicates,return=representation",
    },
    body: JSON.stringify(row),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    const err = new Error(text || `UPSERT ${res.status}`);
    err.status = res.status;
    throw err;
  }
  const data = await res.json().catch(() => null);
  return Array.isArray(data) ? data[0] : data;
}

export function asInt(v) {
  return typeof v === "number" ? v : parseInt(String(v ?? "0"), 10) || 0;
}

function rewriteMediaHost(url) {
  const raw = String(url || "").trim();
  if (!raw) return "";
  try {
    const u = new URL(raw);
    if (u.hostname.toLowerCase() === "storage.otrue.top") {
      u.protocol = "https:";
      u.host = "storage.tihu.life";
      return u.toString();
    }
    if (u.protocol === "http:" && u.hostname.toLowerCase() === "storage.tihu.life") {
      u.protocol = "https:";
      return u.toString();
    }
  } catch (_) {}
  return raw;
}

export function articleFromRow(row) {
  const map = row || {};
  let listedAt = null;
  if (map.listed_at) {
    listedAt =
      map.listed_at instanceof Date
        ? map.listed_at.toISOString()
        : String(map.listed_at);
  }
  let viewCount = 0;
  let recommendCount = 0;
  let commentCount = 0;
  const stats = map.note_stats;
  const statsMap = Array.isArray(stats) ? stats[0] : stats;
  if (statsMap && typeof statsMap === "object") {
    viewCount = asInt(statsMap.view_count);
    recommendCount = asInt(statsMap.recommend_count);
    commentCount = asInt(statsMap.comment_count);
  }
  return {
    id: String(map.id || ""),
    title: String(map.title || ""),
    body: String(map.body || ""),
    format: String(map.format || "plain"),
    city: String(map.city || ""),
    coverUrl: rewriteMediaHost(map.cover_url || ""),
    coverThumbUrl: rewriteMediaHost(map.cover_thumb_url || ""),
    listedAt,
    ownerId: String(map.owner_id || ""),
    parentUuid: map.parent_uuid ? String(map.parent_uuid) : null,
    sortOrder: map.sort_order == null ? 0 : asInt(map.sort_order),
    viewCount,
    recommendCount,
    commentCount,
    chapterCount: asInt(map.chapter_count),
  };
}

/** HN 式热度：互动 / (年龄小时 + 2)^1.5，新文不易被旧阅读量压死 */
export function hotScore(article) {
  const listedAt = article.listedAt ? new Date(article.listedAt) : null;
  const ageHours = listedAt
    ? Math.max(0, (Date.now() - listedAt.getTime()) / 3600000)
    : 24 * 30;
  const points =
    (article.recommendCount || 0) * 5 +
    (article.commentCount || 0) * 3 +
    (article.viewCount || 0) +
    1;
  return points / Math.pow(ageHours + 2, 1.5);
}

export const ARTICLE_SELECT =
  "id,title,body,format,city,cover_url,cover_thumb_url,listed_at,owner_id,parent_uuid,sort_order,note_stats(view_count,recommend_count,comment_count)";

/** 旧库/Schema cache 未刷新时回退（无 cover_thumb_url） */
export const ARTICLE_SELECT_LEGACY =
  "id,title,body,format,city,cover_url,listed_at,owner_id,parent_uuid,sort_order,note_stats(view_count,recommend_count,comment_count)";

const CHAPTER_META_SELECT = "id,title,sort_order,updated_at,parent_uuid";

export async function fetchListedArticlesServer({
  city = "",
  ownerId = "",
  accessToken = "",
  offset = 0,
  limit = 30,
  paginate = false,
} = {}) {
  const pageSize = Math.min(50, Math.max(1, Number(limit) || 30));
  const off = Math.max(0, Number(offset) || 0);
  const isMine = Boolean(ownerId.trim());
  // 分页按上架时间；推荐流在客户端用 hotScore 重排已加载集合
  const buildParams = (select) => {
    const params = [
      `select=${encodeURIComponent(select)}`,
      "deleted_at=is.null",
      "kind=eq.insight",
      // 市集/我的：只出顶层感悟，章节不单独进流
      "parent_uuid=is.null",
      "order=listed_at.desc.nullslast,updated_at.desc",
    ];
    if (paginate) {
      params.push(`offset=${off}`);
      params.push(`limit=${pageSize + 1}`);
    } else {
      params.push("limit=200");
    }
    if (ownerId.trim()) {
      params.push(`owner_id=eq.${ownerId.trim()}`);
    }
    if (city.trim()) {
      params.push(`or=(city.eq.${city.trim()},city.eq.)`);
    }
    return params;
  };
  let rows;
  try {
    rows = await restGet(`/notes?${buildParams(ARTICLE_SELECT).join("&")}`, {
      accessToken,
    });
  } catch (e) {
    const msg = String(e?.message || e || "");
    if (/cover_thumb_url/i.test(msg) || e?.code === "42703") {
      rows = await restGet(
        `/notes?${buildParams(ARTICLE_SELECT_LEGACY).join("&")}`,
        { accessToken },
      );
    } else {
      throw e;
    }
  }
  const raw = rows || [];
  const hasMore = paginate && raw.length > pageSize;
  const pageRows = paginate ? raw.slice(0, pageSize) : raw;
  let list = pageRows.map(articleFromRow);
  list = await attachChapterCounts(list, accessToken);
  // 推荐流再按热度公式排本页；我的/作者保持 listed_at
  if (!isMine) {
    list.sort((a, b) => hotScore(b) - hotScore(a));
  }
  if (paginate) {
    return {
      articles: list,
      hasMore,
      nextOffset: off + pageSize,
      pageSize,
    };
  }
  return list;
}

/** 批量给顶层感悟挂上章节数 */
async function attachChapterCounts(list, accessToken = "") {
  const ids = (list || [])
    .map((a) => String(a?.id || "").trim())
    .filter(Boolean);
  if (!ids.length) return list || [];
  try {
    const params = [
      "select=parent_uuid",
      `parent_uuid=in.(${ids.map(encodeURIComponent).join(",")})`,
      "deleted_at=is.null",
      "kind=eq.insight",
      "limit=5000",
    ];
    const rows = await restGet(`/notes?${params.join("&")}`, { accessToken });
    const counts = Object.create(null);
    for (const r of rows || []) {
      const p = String(r?.parent_uuid || "").trim();
      if (!p) continue;
      counts[p] = (counts[p] || 0) + 1;
    }
    return list.map((a) => ({
      ...a,
      chapterCount: counts[a.id] || a.chapterCount || 0,
    }));
  } catch (_) {
    return list;
  }
}

/** 某感悟下的章节目录（按 sort_order） */
export async function fetchChaptersServer(parentId, accessToken = "") {
  const pid = String(parentId || "").trim();
  if (!pid) return [];
  const params = [
    `select=${encodeURIComponent(CHAPTER_META_SELECT)}`,
    `parent_uuid=eq.${encodeURIComponent(pid)}`,
    "deleted_at=is.null",
    "kind=eq.insight",
    "order=sort_order.asc,updated_at.asc",
    "limit=200",
  ];
  const rows = await restGet(`/notes?${params.join("&")}`, { accessToken });
  return (rows || []).map((r) => ({
    id: String(r.id || ""),
    title: String(r.title || "").trim() || "未命名章节",
    sortOrder: r.sort_order == null ? 0 : asInt(r.sort_order),
    updatedAt: r.updated_at || null,
  }));
}

export async function fetchArticleByIdServer(id, accessToken = "") {
  if (!id) return null;
  const build = (select) =>
    [
      `select=${encodeURIComponent(select)}`,
      `id=eq.${id}`,
      "deleted_at=is.null",
      "kind=eq.insight",
      "limit=1",
    ].join("&");
  let rows;
  try {
    rows = await restGet(`/notes?${build(ARTICLE_SELECT)}`, { accessToken });
  } catch (e) {
    const msg = String(e?.message || e || "");
    if (/cover_thumb_url/i.test(msg) || e?.code === "42703") {
      rows = await restGet(`/notes?${build(ARTICLE_SELECT_LEGACY)}`, {
        accessToken,
      });
    } else {
      throw e;
    }
  }
  const row = Array.isArray(rows) ? rows[0] : rows;
  if (!row) return null;
  const article = articleFromRow(row);
  const rootId = article.parentUuid || article.id;
  const chapters = await fetchChaptersServer(rootId, accessToken);
  article.chapters = chapters;
  if (article.parentUuid) {
    const idx = chapters.findIndex((c) => c.id === article.id);
    article.chapterIndex = idx >= 0 ? idx + 1 : null;
    article.chapterTotal = chapters.length;
    article.prevChapterId = idx > 0 ? chapters[idx - 1].id : null;
    article.nextChapterId =
      idx >= 0 && idx < chapters.length - 1 ? chapters[idx + 1].id : null;
    article.rootId = rootId;
  } else {
    article.chapterIndex = null;
    article.chapterTotal = chapters.length;
    article.prevChapterId = null;
    article.nextChapterId = chapters.length ? chapters[0].id : null;
    article.rootId = article.id;
  }
  return article;
}

/** ok | deleted | delisted | missing — 优先 RPC，其次 service role 探测 */
export async function articleAvailabilityServer(id, accessToken = "") {
  const noteId = String(id || "").trim();
  if (!noteId) return "missing";
  try {
    const raw = await restPost(
      "/rpc/article_availability",
      { p_id: noteId },
      { accessToken, prefer: "return=representation" },
    );
    const s = String(Array.isArray(raw) ? raw[0] : raw || "")
      .trim()
      .toLowerCase();
    if (s === "ok" || s === "deleted" || s === "delisted" || s === "missing") {
      return s;
    }
  } catch (_) {
    /* RPC 未部署 */
  }
  try {
    const rows = await restGet(
      `/notes?select=id,kind,deleted_at&id=eq.${encodeURIComponent(noteId)}&limit=1`,
      { service: true },
    );
    const row = Array.isArray(rows) ? rows[0] : rows;
    if (!row) return "missing";
    if (row.deleted_at) return "deleted";
    const rowKind = String(row.kind || "");
    if (rowKind !== "insight" && rowKind !== "article") return "delisted";
    return "ok";
  } catch (_) {}
  try {
    const rows = await restGet(
      `/notes?select=id,kind,deleted_at&id=eq.${encodeURIComponent(noteId)}&limit=1`,
      { accessToken },
    );
    const row = Array.isArray(rows) ? rows[0] : rows;
    if (!row) return "delisted";
    if (row.deleted_at) return "deleted";
    const rowKind = String(row.kind || "");
    if (rowKind !== "insight" && rowKind !== "article") return "delisted";
    return "ok";
  } catch (_) {
    return "delisted";
  }
}

export function articleUnavailableMessage(status) {
  if (status === "deleted") return "文章已删除";
  return "该文章已下架";
}

export async function fetchProfileServer(userId, accessToken = "") {
  if (!userId) return null;
  const rows = await restGet(
    `/profiles?select=id,nickname,avatar_url,avatar_thumb_url,is_admin&id=eq.${userId}&limit=1`,
    { accessToken },
  );
  const row = Array.isArray(rows) ? rows[0] : rows;
  if (!row) return null;
  return {
    id: row.id,
    nickname: row.nickname || "",
    avatarUrl: row.avatar_url || "",
    avatarThumbUrl: row.avatar_thumb_url || "",
    isAdmin: Boolean(row.is_admin),
    displayName:
      (row.nickname || "").trim() || `用户${String(row.id).slice(0, 4)}`,
  };
}

export async function ensureProfileServer(accessToken, user, nickname = "") {
  const uid = user?.id;
  if (!uid || !accessToken) return null;
  const existing = await fetchProfileServer(uid, accessToken);
  if (existing && existing.nickname.trim()) return existing;
  const nick =
    nickname.trim() ||
    existing?.nickname?.trim() ||
    `用户${uid.slice(0, 4)}`;
  const row = await restUpsert(
    "profiles",
    {
      id: uid,
      nickname: nick,
      updated_at: new Date().toISOString(),
    },
    {
      accessToken,
      select: "id,nickname,avatar_url,avatar_thumb_url",
    },
  );
  if (!row) {
    return {
      id: uid,
      nickname: nick,
      avatarUrl: "",
      avatarThumbUrl: "",
      displayName: nick,
    };
  }
  return {
    id: row.id,
    nickname: row.nickname || nick,
    avatarUrl: row.avatar_url || "",
    avatarThumbUrl: row.avatar_thumb_url || "",
    displayName: (row.nickname || nick).trim(),
  };
}
