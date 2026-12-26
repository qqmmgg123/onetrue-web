"use client";

/** 浏览器只打本站 /api/* */

import { userFacingError } from "./user-facing-error";

export const LEGACY_SESSION_KEY = "tihu.supabase.session";
export const AUTH_EXPIRED_EVENT = "tihu:auth-expired";

function readClientSession() {
  if (typeof window === "undefined") return null;
  try {
    const raw = localStorage.getItem(LEGACY_SESSION_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw);
    if (!s?.access_token && !s?.refresh_token) return null;
    return s;
  } catch (_) {
    return null;
  }
}

function writeClientSession(tokens, user) {
  if (typeof window === "undefined") return;
  if (!tokens?.access_token) {
    localStorage.removeItem(LEGACY_SESSION_KEY);
    return;
  }
  const prev = readClientSession();
  localStorage.setItem(
    LEGACY_SESSION_KEY,
    JSON.stringify({
      access_token: tokens.access_token,
      refresh_token: tokens.refresh_token || prev?.refresh_token || "",
      expires_at: tokens.expires_at || 0,
      user: user || prev?.user || null,
    }),
  );
}

function clearClientSession() {
  if (typeof window === "undefined") return;
  localStorage.removeItem(LEGACY_SESSION_KEY);
}

function emitAuthExpired() {
  if (typeof window === "undefined") return;
  try {
    window.dispatchEvent(new CustomEvent(AUTH_EXPIRED_EVENT));
  } catch (_) {}
}

function isAuthFailure(status, msg) {
  if (status === 401) return true;
  const m = String(msg || "").toLowerCase();
  return (
    m.includes("jwt expired") ||
    m.includes("invalid jwt") ||
    m.includes("jwt") && m.includes("expired") ||
    m.includes("登录失效") ||
    m.includes("请先登录") ||
    m.includes("登录已过期")
  );
}

function friendlyErrorMessage(status, raw) {
  const msg = typeof raw === "string" ? raw : String(raw || "");
  if (isAuthFailure(status, msg)) return "登录已过期，请重新登录";
  return userFacingError(msg, `请求失败 (${status})`);
}

let refreshInFlight = null;

/** 用 refresh_token 换新 access；成功写回 localStorage + Cookie */
export async function apiRefreshSession() {
  if (refreshInFlight) return refreshInFlight;
  refreshInFlight = (async () => {
    const session = readClientSession();
    const res = await fetch("/api/auth/refresh", {
      method: "POST",
      credentials: "include",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify(
        session?.refresh_token
          ? { refresh_token: session.refresh_token }
          : {},
      ),
    });
    const text = await res.text();
    let data = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch (_) {
      data = null;
    }
    if (!res.ok || !data?.tokens?.access_token) {
      clearClientSession();
      emitAuthExpired();
      return null;
    }
    writeClientSession(data.tokens, data.user || session?.user);
    return data;
  })().finally(() => {
    refreshInFlight = null;
  });
  return refreshInFlight;
}

/** 接近过期时先刷新，避免把过期 JWT 打到业务 API */
export async function ensureFreshClientToken() {
  const session = readClientSession();
  if (!session?.refresh_token) return session;
  const exp = Number(session.expires_at) || 0;
  const now = Math.floor(Date.now() / 1000);
  if (exp && exp - now > 90) return session;
  const refreshed = await apiRefreshSession();
  return refreshed ? readClientSession() : null;
}

async function api(path, opts = {}) {
  const {
    method = "GET",
    body,
    headers,
    formData,
    _retried = false,
    skipAuthRefresh = false,
  } = opts;

  if (!skipAuthRefresh && !path.startsWith("/api/auth/")) {
    await ensureFreshClientToken().catch(() => {});
  }

  const init = {
    method,
    credentials: "include",
    headers: {
      Accept: "application/json",
      ...headers,
    },
  };
  const token = readClientSession()?.access_token || "";
  if (token && !init.headers.Authorization && !init.headers.authorization) {
    init.headers.Authorization = `Bearer ${token}`;
  }
  if (formData) {
    init.body = formData;
  } else if (body != null) {
    init.headers["Content-Type"] = "application/json";
    const han = await import("./han-script");
    if (han.isHant()) await han.ensureHanConverters();
    init.body = JSON.stringify(han.hansDeep(body));
  }
  const res = await fetch(path, init);
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch (_) {
    data = { raw: text };
  }
  if (!res.ok) {
    const rawMsg =
      data?.error || data?.message || data?.raw || `请求失败 (${res.status})`;
    const rawStr = typeof rawMsg === "string" ? rawMsg : JSON.stringify(rawMsg);

    const canRefresh =
      !skipAuthRefresh &&
      !_retried &&
      path !== "/api/auth/refresh" &&
      path !== "/api/auth/login" &&
      isAuthFailure(res.status, rawStr);

    if (canRefresh) {
      const refreshed = await apiRefreshSession();
      if (refreshed?.tokens?.access_token) {
        return api(path, { ...opts, _retried: true });
      }
      const err = new Error("登录已过期，请重新登录");
      err.status = 401;
      err.authExpired = true;
      err.data = data;
      throw err;
    }

    // 登录/注册等业务 401 不要统一改成「登录已过期」
    const authFormPath =
      path.startsWith("/api/auth/login") ||
      path.startsWith("/api/auth/signup") ||
      path.startsWith("/api/auth/verify-otp") ||
      path.startsWith("/api/auth/resend-otp") ||
      path.startsWith("/api/auth/forgot-password") ||
      path.startsWith("/api/auth/reset-password");
    const err = new Error(
      authFormPath
        ? userFacingError(rawStr, rawStr)
        : friendlyErrorMessage(res.status, rawStr),
    );
    err.status = res.status;
    err.data = data;
    err.code = data?.code || "";
    err.needsOtp = Boolean(data?.needsOtp);
    if (!authFormPath && isAuthFailure(res.status, rawStr)) {
      err.authExpired = true;
    }
    throw err;
  }
  return data;
}

export async function apiHealth() {
  return api("/api/health", { skipAuthRefresh: true });
}

export async function apiLogin({ email, password, nickname }) {
  const data = await api("/api/auth/login", {
    method: "POST",
    body: { email, password, nickname },
    skipAuthRefresh: true,
  });
  if (data?.tokens) writeClientSession(data.tokens, data.user);
  return data;
}

export async function apiSignup({ email, password, nickname }) {
  return api("/api/auth/signup", {
    method: "POST",
    body: { email, password, nickname },
    skipAuthRefresh: true,
  });
}

export async function apiVerifyOtp({
  email,
  phone,
  token,
  type,
  nickname,
} = {}) {
  const data = await api("/api/auth/verify-otp", {
    method: "POST",
    body: { email, phone, token, type, nickname },
    skipAuthRefresh: true,
  });
  if (data?.tokens) writeClientSession(data.tokens, data.user);
  return data;
}

export async function apiResendOtp({ email, phone, type } = {}) {
  return api("/api/auth/resend-otp", {
    method: "POST",
    body: { email, phone, type },
    skipAuthRefresh: true,
  });
}

export async function apiForgotPassword({ email } = {}) {
  return api("/api/auth/forgot-password", {
    method: "POST",
    body: { email },
    skipAuthRefresh: true,
  });
}

export async function apiResetPassword({ email, token, password } = {}) {
  const data = await api("/api/auth/reset-password", {
    method: "POST",
    body: { email, token, password },
    skipAuthRefresh: true,
  });
  if (data?.tokens) writeClientSession(data.tokens, data.user);
  return data;
}

export async function apiLogout() {
  try {
    return await api("/api/auth/logout", {
      method: "POST",
      skipAuthRefresh: true,
    });
  } finally {
    clearClientSession();
  }
}

export async function apiMe() {
  await ensureFreshClientToken().catch(() => {});
  return api("/api/auth/me");
}

export async function apiFetchArticles({
  city = "",
  ownerId = "",
  board = "",
  tag = "",
  keyword = "",
  offset,
  limit = 30,
} = {}) {
  const q = new URLSearchParams();
  if (city) q.set("city", city);
  if (ownerId) q.set("ownerId", ownerId);
  if (board) q.set("board", board);
  if (tag) q.set("tag", tag);
  if (keyword) {
    const han = await import("./han-script");
    if (han.isHant()) await han.ensureHanConverters();
    q.set("q", han.hansForSave(keyword));
  }
  const paginate = offset != null;
  if (paginate) {
    q.set("offset", String(offset));
    q.set("limit", String(limit));
  }
  const qs = q.toString();
  const data = await api(`/api/articles${qs ? `?${qs}` : ""}`);
  if (!paginate) return data?.articles || [];
  return {
    articles: data?.articles || [],
    hasMore: Boolean(data?.hasMore),
    nextOffset: Number(data?.nextOffset) || (offset || 0) + limit,
  };
}

export async function apiFetchArticleTags({ board = "" } = {}) {
  const q = board ? `?board=${encodeURIComponent(board)}` : "";
  const data = await api(`/api/article-tags${q}`);
  return data?.tags || [];
}

export async function apiFetchArticleBoards() {
  const data = await api("/api/article-boards");
  return data?.boards || [];
}

/** 无 q：{ hot, history }（未登录 history 为 null）；有 q：{ titles, terms } */
export async function apiFetchSearchSuggest({ q = "", board = "" } = {}) {
  const params = new URLSearchParams();
  if (q) {
    const han = await import("./han-script");
    if (han.isHant()) await han.ensureHanConverters();
    params.set("q", han.hansForSave(q));
  }
  if (board) params.set("board", board);
  const qs = params.toString();
  return (await api(`/api/search${qs ? `?${qs}` : ""}`)) || {};
}

export async function apiRecordSearch(term) {
  await api("/api/search", { method: "POST", body: { term } });
}

export async function apiClearSearchHistory() {
  await api("/api/search", { method: "DELETE" });
}

export async function apiFetchArticle(id) {
  if (!id) return null;
  try {
    const data = await api(`/api/articles/${encodeURIComponent(id)}`);
    return data?.article || null;
  } catch (e) {
    // 404 携带 status: deleted | delisted，供阅读入口区分提示
    if (e?.status === 404 && e?.data?.error) {
      e.message = e.data.error;
    }
    throw e;
  }
}

export async function apiIncrementArticleView(id) {
  if (!id) return null;
  return api(`/api/articles/${encodeURIComponent(id)}/view`, {
    method: "POST",
  });
}

export async function apiFetchProfiles(ids) {
  const list = [...new Set((ids || []).filter(Boolean))];
  if (!list.length) return {};
  const data = await api(`/api/profile?ids=${encodeURIComponent(list.join(","))}`);
  return data?.profiles || {};
}

export async function apiUpdateProfile({
  nickname,
  avatarUrl,
  avatarThumbUrl,
} = {}) {
  const data = await api("/api/profile", {
    method: "PATCH",
    body: { nickname, avatarUrl, avatarThumbUrl },
  });
  return data?.profile;
}

async function putQiniu({ uploadHost, token, key, file, filename }) {
  const fd = new FormData();
  fd.append("token", token);
  fd.append("key", key);
  fd.append("file", file, filename || file.name || "image.jpg");
  const up = await fetch(uploadHost, { method: "POST", body: fd });
  if (!up.ok) {
    const t = await up.text().catch(() => "");
    throw new Error(t || `七牛上传失败 ${up.status}`);
  }
}

export async function apiUploadAvatar(file) {
  const { assertPickSize, AVATAR_PICK_MAX_BYTES } = await import(
    "./image-prepare"
  );
  assertPickSize(file, { maxBytes: AVATAR_PICK_MAX_BYTES, label: "头像" });
  // 优先：拿凭证后浏览器直传七牛；失败再走服务端代传
  try {
    const cred = await api("/api/profile/avatar-token", { method: "POST" });
    const original = cred.original || {
      key: cred.key,
      token: cred.token,
      publicUrl: cred.publicUrl,
    };
    await putQiniu({
      uploadHost: cred.uploadHost,
      token: original.token,
      key: original.key,
      file,
      filename: "avatar.jpg",
    });
    const profile = await apiUpdateProfile({
      avatarUrl: original.publicUrl,
      avatarThumbUrl: "",
    });
    return {
      avatarUrl: original.publicUrl,
      avatarThumbUrl: "",
      profile,
    };
  } catch (e) {
    const fd = new FormData();
    fd.append("file", file);
    return api("/api/profile/avatar", { method: "POST", formData: fd });
  }
}

/** 文章封面 / 正文插图直传七牛；超限拒绝，不压缩。kind: covers | note-images */
export async function apiUploadNoteImage(file, { kind = "note-images" } = {}) {
  if (!file) throw new Error("缺少图片");
  const { assertPickSize, COVER_PICK_MAX_BYTES, NOTE_IMAGE_PICK_MAX_BYTES } =
    await import("./image-prepare");
  assertPickSize(file, {
    maxBytes:
      kind === "covers" ? COVER_PICK_MAX_BYTES : NOTE_IMAGE_PICK_MAX_BYTES,
    label: kind === "covers" ? "封面" : "图片",
  });
  const cred = await api("/api/media/upload-token", {
    method: "POST",
    body: { kind },
  });
  await putQiniu({
    uploadHost: cred.uploadHost,
    token: cred.token,
    key: cred.key,
    file,
    filename: file.name || "image.jpg",
  });
  return { url: cred.publicUrl, key: cred.key };
}

export async function apiFetchNotes({
  limit = 40,
  offset = 0,
  kind = "",
  parentUuid = "",
  pool = false,
} = {}) {
  const q = new URLSearchParams();
  q.set("limit", String(limit));
  q.set("offset", String(offset));
  if (kind) q.set("kind", kind);
  if (parentUuid) q.set("parentUuid", parentUuid);
  if (pool) q.set("pool", "1");
  const data = await api(`/api/notes?${q.toString()}`);
  return {
    notes: data?.notes || [],
    hasMore: Boolean(data?.hasMore),
    limit: data?.limit ?? limit,
    offset: data?.offset ?? offset,
  };
}

/** 用户曾删除的默认践行目录 id（软删 + default: 来源） */
export async function apiFetchDismissedDefaultPracticeIds() {
  const data = await api("/api/notes?dismissedDefaults=1");
  const list = Array.isArray(data?.dismissedIds) ? data.dismissedIds : [];
  return list.map((id) => String(id || "").trim()).filter(Boolean);
}

/** 某文章下的章节（登录作者用 notes API；读者用文章详情里的 chapters） */
export async function apiFetchChapters(parentUuid) {
  if (!parentUuid) return [];
  const data = await apiFetchNotes({
    kind: "insight",
    parentUuid,
    limit: 200,
    offset: 0,
  });
  return (data.notes || []).map((n) => ({
    id: n.id,
    title: String(n.title || "").trim() || "未命名章节",
    sortOrder: n.sortOrder ?? 0,
    updatedAt: n.updatedAt || null,
  }));
}

export async function apiFetchAdmonitions() {
  return [];
}

export async function apiFetchDailyOps(day) {
  const q = day ? `?day=${encodeURIComponent(day)}` : "";
  return api(`/api/daily-ops${q}`);
}

export async function apiSaveDailyOps(payload) {
  return api("/api/daily-ops", { method: "PUT", body: payload || {} });
}

export async function apiCreateNote(payload) {
  const data = await api("/api/notes", { method: "POST", body: payload });
  return data?.note;
}

export async function apiUpdateNote(id, payload) {
  if (!id) throw new Error("缺少笔记 id");
  const data = await api(`/api/notes/${encodeURIComponent(id)}`, {
    method: "PATCH",
    body: payload,
  });
  return data?.note;
}

export async function apiDeleteNote(id) {
  if (!id) throw new Error("缺少笔记 id");
  return api(`/api/notes/${encodeURIComponent(id)}`, { method: "DELETE" });
}

export async function apiFetchNote(id) {
  if (!id) return null;
  const data = await api(`/api/notes/${encodeURIComponent(id)}`);
  return data?.note || null;
}

export async function apiFollowingFeed({ offset = 0, limit = 30 } = {}) {
  const q = new URLSearchParams();
  q.set("offset", String(offset));
  q.set("limit", String(limit));
  const data = await api(`/api/social/following-feed?${q}`);
  return {
    articles: data?.articles || [],
    hasMore: Boolean(data?.hasMore),
    nextOffset: Number(data?.nextOffset) || offset + limit,
  };
}

export async function apiFavorites({ offset = 0, limit = 30 } = {}) {
  const q = new URLSearchParams();
  q.set("offset", String(offset));
  q.set("limit", String(limit));
  const data = await api(`/api/social/favorite?${q}`);
  return {
    articles: data?.articles || [],
    hasMore: Boolean(data?.hasMore),
    nextOffset: Number(data?.nextOffset) || offset + limit,
  };
}

export async function apiNotifications({ offset = 0, limit = 30 } = {}) {
  const q = new URLSearchParams();
  q.set("offset", String(offset));
  q.set("limit", String(limit));
  const data = await api(`/api/social/notifications?${q}`);
  return {
    notifications: data?.notifications || [],
    hasMore: Boolean(data?.hasMore),
    nextOffset: Number(data?.nextOffset) || offset + limit,
  };
}

/** 从留言与回复移除一条提醒（不删评点/文章） */
export async function apiDeleteNotification(id) {
  const nid = encodeURIComponent(String(id || "").trim());
  return api(`/api/social/notifications?id=${nid}`, { method: "DELETE" });
}

export async function apiSocialStatus({ noteId, ownerId }) {
  const q = new URLSearchParams();
  if (noteId) q.set("noteId", noteId);
  if (ownerId) q.set("ownerId", ownerId);
  return api(`/api/social/status?${q}`);
}

export async function apiToggleFollow(userId) {
  return api("/api/social/follow", { method: "POST", body: { userId } });
}

export async function apiToggleRecommend({ noteId, ownerId }) {
  return api("/api/social/recommend", {
    method: "POST",
    body: { noteId, ownerId },
  });
}

export async function apiToggleFavorite(noteId) {
  return api("/api/social/favorite", { method: "POST", body: { noteId } });
}

export async function apiListComments(
  noteId,
  { offset = 0, limit = 20, highlightId = "" } = {},
) {
  const q = new URLSearchParams();
  q.set("noteId", noteId);
  q.set("offset", String(offset));
  q.set("limit", String(limit));
  if (highlightId) q.set("highlightId", highlightId);
  const data = await api(`/api/social/comments?${q}`);
  return {
    comments: data?.comments || [],
    hasMore: Boolean(data?.hasMore),
    rootTotal: Number(data?.rootTotal) || 0,
    nextOffset: Number(data?.nextOffset) || offset + limit,
  };
}

export async function apiAddComment(payload) {
  const data = await api("/api/social/comments", {
    method: "POST",
    body: payload,
  });
  return data?.comment;
}

export async function apiDeleteComment(id) {
  const nid = encodeURIComponent(String(id || "").trim());
  return api(`/api/social/comments?id=${nid}`, { method: "DELETE" });
}

export async function apiToggleCommentRecommend(commentId) {
  return api("/api/social/comment-recommend", {
    method: "POST",
    body: { commentId },
  });
}

export async function apiChat(messages) {
  const data = await api("/api/ai/chat", {
    method: "POST",
    body: { messages },
  });
  return {
    reply: data?.reply || data?.content || "",
    pending: data?.pending || null,
  };
}

export async function apiConfirmAi(pending) {
  return api("/api/ai/confirm", {
    method: "POST",
    body: { pending },
  });
}

export async function apiNoteDraftAi(payload) {
  return api("/api/ai/note-draft", {
    method: "POST",
    body: payload,
  });
}

export async function apiFetchFeedback() {
  const data = await api("/api/feedback");
  return data?.items || [];
}

export async function apiSubmitFeedback({ body, contact } = {}) {
  const data = await api("/api/feedback", {
    method: "POST",
    body: { body, contact },
  });
  return data?.item;
}

/** 登录用户云端近期阅读（游客勿调） */
export async function apiFetchReads({ offset = 0, limit = 30 } = {}) {
  const q = new URLSearchParams();
  q.set("offset", String(offset));
  q.set("limit", String(limit));
  const data = await api(`/api/reads?${q}`);
  return {
    items: data?.items || [],
    hasMore: Boolean(data?.hasMore),
    nextOffset: Number(data?.nextOffset) || offset + limit,
  };
}

export async function apiUpsertRead(article) {
  const data = await api("/api/reads", {
    method: "POST",
    body: {
      id: article?.id,
      title: article?.title,
      body: article?.body,
      format: article?.format,
      city: article?.city,
      coverUrl: article?.coverUrl,
      ownerId: article?.ownerId,
    },
  });
  return data?.item;
}

/** 从近期阅读移除（不删文章） */
export async function apiDeleteRead(noteId) {
  const id = encodeURIComponent(String(noteId || "").trim());
  return api(`/api/reads?noteId=${id}`, { method: "DELETE" });
}

/** 识图：multipart file + prompt */
export async function apiVisionUnderstand({ file, prompt } = {}) {
  if (!file) throw new Error("缺少图片");
  const fd = new FormData();
  fd.append("file", file, file.name || "image.jpg");
  if (prompt) fd.append("prompt", prompt);
  const data = await api("/api/ai/vision", { method: "POST", formData: fd });
  return {
    text: String(data?.text || "").trim(),
    source: data?.source || "vision",
  };
}
