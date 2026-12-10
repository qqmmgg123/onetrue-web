"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  createNote,
  deleteNote,
  fetchArticleById,
  fetchDismissedDefaultPracticeIds,
  fetchListedArticles,
  fetchFollowingArticles,
  fetchMyFavorites,
  fetchMyNotes,
  fetchMyReads,
  fetchMyNote,
  fetchNotifications,
  fetchProfiles,
  removeMyRead,
  removeNotification,
  toggleFavorite,
  updateNote,
} from "../lib/api";
import { ensureDefaultPractices } from "../lib/default-practices";
import {
  displayTitle,
  excerpt,
  formatWhen,
  snippet,
  suggestNoteTitle,
} from "../lib/format";
import {
  listArticleReads,
  readsToArticle,
  removeArticleReadLocal,
  replaceUserArticleReadsCache,
} from "../lib/recent-reads";
import { articleSharePath } from "../lib/site";
import AboutPanel from "./AboutPanel";
import AppHeader from "./AppHeader";
import ArticleFeed from "./ArticleFeed";
import ArticleReader from "./ArticleReader";
import AuthPanel from "./AuthPanel";
import AuthorProfileHead from "./AuthorProfileHead";
import { useAuth } from "./AuthProvider";
import CalendarPanel, {
  dateOnly as calDateOnly,
} from "./CalendarPanel";
import {
  IconBook,
  IconCalendar,
  IconMore,
  IconNotes,
  IconPlus,
} from "./icons";
import MemoPanel from "./MemoPanel";
import NoteEditor, { kindActionLabel, kindNoun } from "./NoteEditor";
import PracticeDetailModal from "./PracticeDetailModal";
import SettingsPanel from "./SettingsPanel";
import SupportPanel from "./SupportPanel";
import ThoughtPanel from "./ThoughtPanel";
import UserAvatar from "./UserAvatar";

/** 备案审核期间隐藏「觉照 / 记持」；过审后改回 false 即可。 */
const HIDE_FOR_ICP_REVIEW = false;

const NAV_ALL = [
  { id: "now", label: "当下", Icon: IconCalendar },
  { id: "explore", label: "觉照", Icon: IconBook },
  { id: "create", label: "记持", Icon: IconPlus, create: true },
  { id: "notes", label: "念池", Icon: IconNotes },
  { id: "other", label: "其他", Icon: IconMore },
];

const NAV = HIDE_FOR_ICP_REVIEW
  ? NAV_ALL.filter((n) => n.id !== "explore" && n.id !== "create")
  : NAV_ALL;

const NOW_TABS = [
  { id: "today", label: "今日" },
  { id: "not_started", label: "未开始" },
  { id: "expired", label: "已过期" },
  { id: "completed", label: "已办结" },
  { id: "calendar", label: "日历" },
];

const EXPLORE_TABS = [
  { id: "market", label: "推荐的感悟" },
  { id: "follow", label: "留意的感悟" },
  { id: "reads", label: "近期阅读" },
  { id: "fav", label: "收藏的感悟" },
  { id: "mine", label: "我的感悟" },
  { id: "inbox", label: "留言与回复" },
  { id: "publish", label: "分享感悟" },
];

function isScheduledPractice(n) {
  return n?.kind === "practice" && Boolean(n.scheduleAt);
}

export default function AppShell({
  initialArticleId = "",
  initialArticle = null,
}) {
  const {
    isLoggedIn,
    loading: authLoading,
    user,
    profile,
    authExpiredTick,
  } = useAuth();
  const [nav, setNav] = useState(
    HIDE_FOR_ICP_REVIEW ? "now" : "explore",
  );
  const [nowTab, setNowTab] = useState("today");
  const [exploreTab, setExploreTab] = useState("market");
  const [otherTab, setOtherTab] = useState("settings");
  const [query] = useState("");
  const [articles, setArticles] = useState([]);
  const [mineArticles, setMineArticles] = useState([]);
  const [followArticles, setFollowArticles] = useState([]);
  const [favorites, setFavorites] = useState([]);
  // 当下：践行；念池：念头（分开拉取，避免全 kind 分页把念头挤没）
  const [notes, setNotes] = useState([]);
  const [notesLoading, setNotesLoading] = useState(false);
  const [thoughtNotes, setThoughtNotes] = useState([]);
  const [thoughtsHasMore, setThoughtsHasMore] = useState(false);
  const [thoughtsLoading, setThoughtsLoading] = useState(false);
  const [thoughtsLoadingMore, setThoughtsLoadingMore] = useState(false);
  const thoughtsOffsetRef = useRef(0);
  const thoughtsBusyRef = useRef(false);
  const thoughtsHasMoreRef = useRef(false);
  const [hubLoading, setHubLoading] = useState(false);
  const [exploreLoading, setExploreLoading] = useState(false);
  const [notices, setNotices] = useState([]);
  const [profiles, setProfiles] = useState({});
  const [selected, setSelected] = useState(
    initialArticle?.id ? initialArticle : null,
  );
  const [mode, setMode] = useState(
    initialArticleId || initialArticle?.id ? "reader" : "feed",
  );
  // feed | reader | auth | author | compose | settings
  const [authorId, setAuthorId] = useState("");
  const [authorArticles, setAuthorArticles] = useState([]);
  const [loading, setLoading] = useState(!(initialArticle?.id));
  const [toast, setToast] = useState("");
  const [composeScheduleAt, setComposeScheduleAt] = useState(null);
  const [composeRemindAt, setComposeRemindAt] = useState(null);
  const [composeKind, setComposeKind] = useState(null);
  const [composeParentUuid, setComposeParentUuid] = useState(null);
  const [composeNote, setComposeNote] = useState(null);
  /** 编辑页来源栈：返回/保存后回到入口（阅读器 / 上一篇编辑 / 列表等） */
  const [composeStack, setComposeStack] = useState([]);
  const [recentReads, setRecentReads] = useState([]);
  const [highlightCommentId, setHighlightCommentId] = useState("");
  const [narrow, setNarrow] = useState(false);
  const [sideOpen, setSideOpen] = useState(false);
  const [calSelected, setCalSelected] = useState(() => calDateOnly(new Date()));
  const [practiceDetail, setPracticeDetail] = useState(null); // { note, occurrenceAt? }
  const [leaveDlg, setLeaveDlg] = useState(null);
  const [leaveBusy, setLeaveBusy] = useState(false);
  const [createMenuOpen, setCreateMenuOpen] = useState(false);
  const composeGuardRef = useRef(null);
  const wasGuestRef = useRef(null);
  const skipDefaultNavRef = useRef(Boolean(initialArticleId));

  useEffect(() => {
    if (typeof window === "undefined") return undefined;
    const mq = window.matchMedia("(max-width: 860px)");
    const apply = () => setNarrow(mq.matches);
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, []);

  useEffect(() => {
    if (!narrow) setSideOpen(false);
  }, [narrow]);

  useEffect(() => {
    if (mode !== "compose") return undefined;
    const onBeforeUnload = (e) => {
      if (composeGuardRef.current?.isDirty?.()) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [mode]);

  const showToast = useCallback((msg) => {
    setToast(msg);
    window.clearTimeout(showToast._t);
    showToast._t = window.setTimeout(() => setToast(""), 2600);
  }, []);

  const refreshReads = useCallback(async () => {
    const uid = isLoggedIn ? user?.id || "" : "";
    if (!uid) {
      setRecentReads([]);
      return;
    }
    try {
      const cloud = await fetchMyReads();
      replaceUserArticleReadsCache(uid, cloud);
    } catch (_) {
      /* 离线时用本机用户缓存 */
    }
    const list = listArticleReads({ userId: uid });
    setRecentReads(list);
    const ids = list.map((r) => r.ownerId).filter(Boolean);
    if (ids.length) {
      fetchProfiles(ids)
        .then((map) => setProfiles((prev) => ({ ...prev, ...map })))
        .catch(() => {});
    }
  }, [isLoggedIn, user?.id]);

  const loadProfilesFor = useCallback(async (list) => {
    const ids = list.map((a) => a.ownerId).filter(Boolean);
    if (!ids.length) return;
    try {
      const map = await fetchProfiles(ids);
      setProfiles((prev) => ({ ...prev, ...map }));
    } catch (_) {}
  }, []);

  const refreshExplore = useCallback(async () => {
    setExploreLoading(true);
    try {
      const list = await fetchListedArticles();
      setArticles(list);
      await loadProfilesFor(list);
    } finally {
      setExploreLoading(false);
    }
  }, [loadProfilesFor]);

  const refreshMine = useCallback(async () => {
    if (!user?.id) {
      setMineArticles([]);
      return;
    }
    const list = await fetchListedArticles({ ownerId: user.id });
    setMineArticles(list);
    await loadProfilesFor(list);
  }, [user?.id, loadProfilesFor]);

  const refreshFollow = useCallback(async () => {
    if (!isLoggedIn) {
      setFollowArticles([]);
      return;
    }
    const list = await fetchFollowingArticles();
    setFollowArticles(list);
    await loadProfilesFor(list);
  }, [isLoggedIn, loadProfilesFor]);

  const loadPracticeNotes = useCallback(async () => {
    if (!isLoggedIn) {
      setNotes([]);
      return;
    }
    setNotesLoading(true);
    try {
      const page = await fetchMyNotes({
        kind: "practice",
        limit: 100,
        offset: 0,
      });
      let batch = page?.notes || (Array.isArray(page) ? page : []);
      if (user?.id) {
        const seeded = await ensureDefaultPractices(batch, user.id, {
          createNote,
          updateNote,
          deleteNote,
          fetchDismissedIds: fetchDismissedDefaultPracticeIds,
        });
        if (seeded) {
          const again = await fetchMyNotes({
            kind: "practice",
            limit: 100,
            offset: 0,
          });
          batch = again?.notes || (Array.isArray(again) ? again : []);
        }
      }
      setNotes(batch);
    } finally {
      setNotesLoading(false);
    }
  }, [isLoggedIn, user?.id]);

  const loadThoughtsPage = useCallback(async ({ reset = false } = {}) => {
    if (!isLoggedIn) {
      setThoughtNotes([]);
      setThoughtsHasMore(false);
      thoughtsHasMoreRef.current = false;
      thoughtsOffsetRef.current = 0;
      return;
    }
    if (thoughtsBusyRef.current) return;
    if (!reset && !thoughtsHasMoreRef.current) return;
    thoughtsBusyRef.current = true;
    if (reset) setThoughtsLoading(true);
    else setThoughtsLoadingMore(true);
    try {
      const offset = reset ? 0 : thoughtsOffsetRef.current;
      const page = await fetchMyNotes({
        kind: "thought",
        limit: 40,
        offset,
      });
      const batch = page?.notes || (Array.isArray(page) ? page : []);
      const hasMore =
        page && typeof page === "object" && !Array.isArray(page)
          ? Boolean(page.hasMore)
          : batch.length >= 40;
      setThoughtNotes((prev) => {
        if (reset) return batch;
        const seen = new Set(prev.map((n) => n.id));
        return [...prev, ...batch.filter((n) => n?.id && !seen.has(n.id))];
      });
      thoughtsOffsetRef.current = offset + batch.length;
      thoughtsHasMoreRef.current = hasMore;
      setThoughtsHasMore(hasMore);
    } finally {
      thoughtsBusyRef.current = false;
      setThoughtsLoading(false);
      setThoughtsLoadingMore(false);
    }
  }, [isLoggedIn]);

  const refreshHub = useCallback(async () => {
    if (!isLoggedIn) {
      setFavorites([]);
      setNotes([]);
      setThoughtNotes([]);
      setNotices([]);
      setThoughtsHasMore(false);
      thoughtsOffsetRef.current = 0;
      setHubLoading(false);
      return;
    }
    setHubLoading(true);
    try {
      const [fav, nts] = await Promise.all([
        fetchMyFavorites(),
        fetchNotifications(),
      ]);
      setFavorites(fav);
      setNotices(nts);
      await loadProfilesFor(fav);
      await Promise.all([
        loadPracticeNotes(),
        loadThoughtsPage({ reset: true }),
      ]);
    } finally {
      setHubLoading(false);
    }
  }, [isLoggedIn, loadProfilesFor, loadPracticeNotes, loadThoughtsPage]);

  useEffect(() => {
    let alive = true;
    (async () => {
      if (!initialArticle?.id) setLoading(true);
      try {
        await refreshExplore();
        const aid = initialArticleId || initialArticle?.id || "";
        if (aid) {
          skipDefaultNavRef.current = true;
          setNav("explore");
          setExploreTab("market");
          let found = initialArticle?.id === aid ? initialArticle : null;
          if (!found) {
            try {
              found = await fetchListedArticles().then((list) =>
                list.find((a) => a.id === aid),
              );
            } catch (_) {}
          }
          if (alive && found) {
            setSelected(found);
            setMode("reader");
            const path = articleSharePath(found.id);
            if (
              typeof window !== "undefined" &&
              window.location.pathname !== path
            ) {
              window.history.replaceState(
                { articleId: found.id },
                "",
                path,
              );
            }
          }
        }
      } catch (e) {
        if (alive) showToast(e.message || "加载失败");
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [initialArticleId, initialArticle, refreshExplore, showToast]);

  // 浏览器前进/后退同步文章路由
  useEffect(() => {
    if (typeof window === "undefined") return undefined;
    const onPop = () => {
      const m = window.location.pathname.match(/^\/a\/([^/]+)\/?$/);
      if (m?.[1]) {
        const id = decodeURIComponent(m[1]);
        const fromLists = [
          ...articles,
          ...mineArticles,
          ...followArticles,
          ...favorites,
          ...recentReads.map(readsToArticle).filter(Boolean),
        ];
        const found =
          fromLists.find((a) => a?.id === id) ||
          (selected?.id === id ? selected : null);
        if (found) {
          setSelected(found);
          setMode("reader");
          setNav("explore");
          return;
        }
        fetchListedArticles()
          .then((list) => {
            const a = list.find((x) => x.id === id);
            if (a) {
              setSelected(a);
              setMode("reader");
              setNav("explore");
            }
          })
          .catch(() => {});
        return;
      }
      if (mode === "reader" || mode === "author") {
        setMode("feed");
        setSelected(null);
        setHighlightCommentId("");
      }
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [
    articles,
    mineArticles,
    followArticles,
    favorites,
    recentReads,
    selected,
    mode,
  ]);

  useEffect(() => {
    if (authLoading) return;
    const guest = !isLoggedIn;
    if (wasGuestRef.current == null) {
      wasGuestRef.current = guest;
      if (!skipDefaultNavRef.current) {
        setNav(guest ? "explore" : "now");
        setMode("feed");
        clearCompose();
      }
    } else if (wasGuestRef.current !== guest) {
      wasGuestRef.current = guest;
      setNav(guest ? "explore" : "now");
      setExploreTab("market");
      setMode("feed");
      clearCompose();
    }
    refreshHub().catch(() => {});
    refreshFollow().catch(() => {});
    if (isLoggedIn) refreshMine().catch(() => {});
    refreshReads();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    authLoading,
    isLoggedIn,
    refreshHub,
    refreshFollow,
    refreshMine,
    refreshReads,
  ]);

  const filterList = useCallback(
    (list) => {
      const q = query.trim().toLowerCase();
      if (!q) return list;
      return list.filter((a) => {
        const t = `${a.title || ""} ${excerpt(a.body, 200)}`.toLowerCase();
        return t.includes(q);
      });
    },
    [query],
  );

  const scheduledPracticeNotes = useMemo(
    () => notes.filter(isScheduledPractice),
    [notes],
  );

  function clearComposeFields() {
    setComposeScheduleAt(null);
    setComposeRemindAt(null);
    setComposeKind(null);
    setComposeParentUuid(null);
    setComposeNote(null);
  }

  function clearCompose() {
    clearComposeFields();
    setComposeStack([]);
  }

  function composeScreenLabel({
    note,
    kind,
    parentUuid,
  } = {}) {
    const k = kind || note?.kind || "thought";
    const isCh = Boolean(parentUuid) || Boolean(note?.parentUuid);
    if (isCh && k === "insight") {
      return note?.id ? "编辑章节" : "新章节";
    }
    if (note?.id) {
      const t = displayTitle(note.title, note.body);
      if (t) return t.length > 16 ? `${t.slice(0, 16)}…` : t;
      return `编辑${kindNoun(k)}`;
    }
    return `新${kindNoun(k)}`;
  }

  function snapshotComposeOrigin() {
    if (mode === "compose") {
      return {
        type: "compose",
        note: composeNote,
        kind: composeKind,
        parentUuid: composeParentUuid,
        scheduleAt: composeScheduleAt,
        remindAt: composeRemindAt,
        label: composeScreenLabel({
          note: composeNote,
          kind: composeKind,
          parentUuid: composeParentUuid,
        }),
      };
    }
    if (mode === "reader" && selected?.id) {
      const t = displayTitle(selected.title, selected.body) || "文章";
      return {
        type: "reader",
        article: selected,
        highlightCommentId,
        label: t.length > 16 ? `${t.slice(0, 16)}…` : t,
      };
    }
    if (mode === "author") {
      return {
        type: "author",
        authorId,
        label: profiles[authorId]?.displayName || "作者",
      };
    }
    if (mode === "settings") {
      return { type: "settings", label: "账号设置" };
    }
    if (mode === "auth") {
      return { type: "auth", label: "登录" };
    }
    let label = "醍醐";
    if (nav === "explore") {
      label =
        EXPLORE_TABS.find((t) => t.id === exploreTab)?.label || "觉照";
    } else if (nav === "now") {
      label = NOW_TABS.find((t) => t.id === nowTab)?.label || "当下";
    } else if (nav === "notes") {
      label = "念池";
    } else if (nav === "other") {
      label = "其他";
    }
    return {
      type: "feed",
      nav,
      exploreTab,
      nowTab,
      otherTab,
      label,
    };
  }

  function applyComposeOrigin(origin, hintNote = null) {
    if (origin?.type === "compose") {
      setComposeNote(origin.note || null);
      setComposeKind(origin.kind ?? origin.note?.kind ?? null);
      setComposeParentUuid(
        origin.parentUuid ?? origin.note?.parentUuid ?? null,
      );
      setComposeScheduleAt(origin.scheduleAt ?? null);
      setComposeRemindAt(origin.remindAt ?? null);
      setMode("compose");
      return;
    }
    clearComposeFields();
    if (origin?.type === "reader" && origin.article?.id) {
      setSelected(origin.article);
      setHighlightCommentId(origin.highlightCommentId || "");
      setNav("explore");
      setMode("reader");
      syncArticleUrl(origin.article.id);
      fetchArticleById(origin.article.id)
        .then((live) => {
          if (live) setSelected(live);
        })
        .catch(() => {});
      return;
    }
    if (origin?.type === "author" && origin.authorId) {
      setAuthorId(origin.authorId);
      setNav("explore");
      setMode("author");
      return;
    }
    if (origin?.type === "settings") {
      setMode("settings");
      return;
    }
    if (origin?.type === "auth") {
      setMode("auth");
      return;
    }
    // feed / 空栈兜底：尽量尊重来源 tab；无来源时按笔记类型回列表
    if (origin?.type === "feed") {
      setNav(origin.nav || "explore");
      if (origin.exploreTab) setExploreTab(origin.exploreTab);
      if (origin.nowTab) setNowTab(origin.nowTab);
      if (origin.otherTab) setOtherTab(origin.otherTab);
      setMode("feed");
      return;
    }
    if (hintNote?.kind === "practice") {
      setNav("now");
      setNowTab(hintNote?.scheduleAt ? "calendar" : "today");
    } else if (hintNote?.kind === "insight") {
      setNav("explore");
      setExploreTab("mine");
    } else if (hintNote?.kind === "thought") {
      setNav("notes");
    }
    setMode("feed");
  }

  /** 退出当前编辑，回到栈顶来源（章节→父篇，详情→阅读器） */
  function exitComposeToOrigin(hintNote = null) {
    setComposeStack((stack) => {
      const origin = stack.length ? stack[stack.length - 1] : null;
      const next = stack.slice(0, -1);
      queueMicrotask(() => applyComposeOrigin(origin, hintNote));
      return next;
    });
  }

  function leaveComposeThen(run) {
    if (mode !== "compose") {
      run();
      return;
    }
    if (!composeGuardRef.current?.isDirty?.()) {
      run();
      return;
    }
    const k =
      composeGuardRef.current?.getKind?.() ||
      composeKind ||
      composeNote?.kind ||
      "thought";
    setLeaveDlg({ run, kind: k });
  }

  function openCompose(note = null, extras = {}) {
    const origin = snapshotComposeOrigin();
    const enter = () => {
      if (!isLoggedIn) {
        needLogin();
        return;
      }
      setComposeStack((s) => [...s, origin]);
      setComposeNote(note || null);
      setComposeScheduleAt(extras.scheduleAt ?? null);
      setComposeRemindAt(extras.remindAt ?? null);
      setComposeKind(extras.kind ?? note?.kind ?? null);
      setComposeParentUuid(
        extras.parentUuid ?? note?.parentUuid ?? null,
      );
      setMode("compose");
    };
    if (mode === "compose") leaveComposeThen(enter);
    else enter();
  }

  async function reopenParentInsight(parentId) {
    if (!parentId) return;
    try {
      const parent = await fetchMyNote(parentId);
      if (parent) {
        // 不压栈：直接回到父篇编辑
        setComposeStack((s) => s.slice(0, -1));
        setComposeNote(parent);
        setComposeKind("insight");
        setComposeParentUuid(null);
        setComposeScheduleAt(null);
        setComposeRemindAt(null);
        setMode("compose");
        return;
      }
    } catch (_) {}
    exitComposeToOrigin();
    refreshMine().catch(() => {});
  }

  function afterNoteSaved(note) {
    exitComposeToOrigin(note);
  }

  function syncArticleUrl(articleId) {
    if (typeof window === "undefined") return;
    const path = articleId ? articleSharePath(articleId) : "/";
    if (window.location.pathname === path) return;
    window.history.pushState(
      articleId ? { articleId } : {},
      "",
      path,
    );
  }

  async function openArticle(a, opts = {}) {
    if (!a?.id) return;
    // 近期/收藏保留记录；删文或改成非文章类型时只提示，不进阅读器。
    if (a.deleted) {
      showToast("文章已删除");
      return;
    }
    if (a.delisted) {
      showToast("该文章已下架");
      return;
    }
    try {
      const live = await fetchArticleById(a.id);
      if (!live) {
        showToast("该文章已下架");
        return;
      }
      leaveComposeThen(() => {
        setSelected(live);
        setHighlightCommentId(opts.highlightCommentId || "");
        setMode("reader");
        setNav("explore");
        syncArticleUrl(live.id);
      });
    } catch (e) {
      if (e?.status === 404) {
        showToast(e.message || "该文章已下架");
        return;
      }
      showToast(e.message || "打开失败");
    }
  }

  function closeReader() {
    setMode("feed");
    setSelected(null);
    setHighlightCommentId("");
    syncArticleUrl("");
  }

  function openAuthor(ownerId) {
    const oid = String(ownerId || "").trim();
    if (!oid) return;
    leaveComposeThen(async () => {
      setAuthorId(oid);
      setNav("explore");
      setMode("author");
      try {
        const [list, map] = await Promise.all([
          fetchListedArticles({ ownerId: oid }),
          fetchProfiles([oid]).catch(() => ({})),
        ]);
        setAuthorArticles(list);
        setProfiles((prev) => ({ ...prev, ...map }));
        await loadProfilesFor(list);
      } catch (e) {
        showToast(e.message || "加载失败");
      }
    });
  }

  function needLogin(msg = "请先登录") {
    leaveComposeThen(() => {
      setMode("auth");
      showToast(msg);
    });
  }

  function openAuth() {
    leaveComposeThen(() => {
      setMode("auth");
    });
  }

  function openAccountSettings() {
    leaveComposeThen(() => {
      if (!isLoggedIn) {
        setMode("auth");
        return;
      }
      setMode("settings");
    });
  }

  useEffect(() => {
    if (!authExpiredTick) return;
    needLogin("登录已过期，请重新登录");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authExpiredTick]);

  function openCreateMenu() {
    if (!isLoggedIn) return needLogin();
    setCreateMenuOpen(true);
  }

  function pickCreateKind(kind) {
    setCreateMenuOpen(false);
    const go = () => {
      openCompose(null, { kind });
      if (narrow) setSideOpen(false);
    };
    if (mode === "compose") leaveComposeThen(go);
    else go();
  }

  function goNav(id) {
    if (id === "create") {
      openCreateMenu();
      return;
    }
    const go = () => {
      if (id === "now") setSideOpen(false);
      if (id === "other") {
        setNav("other");
        setOtherTab("support");
        setMode("feed");
        clearCompose();
        return;
      }
      if (id === "notes") {
        setNav("notes");
        clearCompose();
        setMode("feed");
        refreshHub().catch(() => {});
        return;
      }
      if (id === "now") {
        setNav("now");
        clearCompose();
        setMode("feed");
        if (isLoggedIn) refreshHub().catch(() => {});
        return;
      }
      if (id === "explore") {
        setNav("explore");
        clearCompose();
        setMode("feed");
        setExploreTab("market");
        return;
      }
      setNav(id);
      setMode("feed");
    };
    if (mode === "compose") leaveComposeThen(go);
    else go();
  }

  function openExploreTab(tabId) {
    leaveComposeThen(() => {
      if (tabId === "publish") {
        if (!isLoggedIn) return needLogin();
        setNav("explore");
        setExploreTab("mine");
        openCompose(null, { kind: "insight" });
        return;
      }
      const needsAuth = tabId !== "market";
      if (needsAuth && !isLoggedIn) return needLogin();
      setNav("explore");
      setExploreTab(tabId);
      setMode("feed");
      setSelected(null);
      setHighlightCommentId("");
      setSideOpen(false);
      if (tabId === "follow") refreshFollow().catch(() => {});
      if (tabId === "fav" || tabId === "inbox") refreshHub().catch(() => {});
      if (tabId === "reads") refreshReads();
      if (tabId === "mine") refreshMine().catch(() => {});
    });
  }

  const shellClass = [
    "shell",
    narrow ? "is-narrow" : "",
    sideOpen ? "side-open" : "",
  ]
    .filter(Boolean)
    .join(" ");

  const mainTitle = (() => {
    if (mode === "compose") {
      const k = composeKind || composeNote?.kind || "thought";
      const isCh =
        Boolean(composeParentUuid) || Boolean(composeNote?.parentUuid);
      if (isCh && k === "insight") {
        return composeNote?.id ? "编辑章节" : "新章节";
      }
      return composeNote?.id ? `编辑${kindNoun(k)}` : `新${kindNoun(k)}`;
    }
    if (mode === "auth") return "登录";
    if (mode === "settings") return "账号设置";
    if (nav === "other" && otherTab === "support") return "联系反馈";
    if (nav === "other" && otherTab === "report") return "投诉举报";
    if (nav === "other" && otherTab === "about") return "关于我们";
    if (mode === "reader" && selected)
      return displayTitle(selected.title, selected.body);
    if (mode === "author") return profiles[authorId]?.displayName || "作者";
    if (nav === "explore") {
      return (
        EXPLORE_TABS.find((t) => t.id === exploreTab)?.label || "阅读"
      );
    }
    if (nav === "now") {
      return (
        NOW_TABS.find((t) => t.id === nowTab)?.label || "当下"
      );
    }
    if (nav === "notes") return "念池";
    return NAV.find((n) => n.id === nav)?.label || "醍醐";
  })();

  const leaveKind = leaveDlg?.kind || "thought";

  function renderExploreMain() {
    if (!isLoggedIn && exploreTab !== "market") {
      return (
        <div className="empty login-cta">
          <p>登录后可查看此内容</p>
          <button type="button" className="btn" onClick={() => needLogin()}>
            登录
          </button>
        </div>
      );
    }
    if (
      (exploreTab === "market" && (loading || exploreLoading)) ||
      (exploreTab === "fav" && hubLoading) ||
      (exploreTab === "inbox" && hubLoading) ||
      (exploreTab === "mine" && exploreLoading) ||
      (exploreTab === "follow" && exploreLoading)
    ) {
      return <div className="panel-loading">加载中…</div>;
    }
    if (exploreTab === "reads") {
      const readArticles = recentReads
        .map(readsToArticle)
        .filter(Boolean);
      const lastReadById = {};
      for (const r of recentReads) lastReadById[r.id] = r.lastReadAt;
      return (
        <ArticleFeed
          articles={readArticles}
          profiles={profiles}
          selectedId={selected?.id}
          onSelect={openArticle}
          removeTitle="移除记录"
          footTimeOf={(a) => lastReadById[a.id]}
          emptyText="还没有阅读记录。去「推荐的文章」点开后会出现在这里。"
          onRemove={async (a) => {
            if (!isLoggedIn) return needLogin();
            if (
              !window.confirm(
                `将「${displayTitle(a.title, a.body)}」从近期阅读中移除？`,
              )
            ) {
              return;
            }
            try {
              await removeMyRead(a.id);
              removeArticleReadLocal(a.id, user?.id || "");
              setRecentReads((prev) => prev.filter((r) => r.id !== a.id));
              showToast("已移除");
            } catch (e) {
              showToast(e.message || "移除失败");
            }
          }}
        />
      );
    }
    if (exploreTab === "fav") {
      return (
        <ArticleFeed
          articles={filterList(favorites)}
          profiles={profiles}
          selectedId={selected?.id}
          onSelect={openArticle}
          removeTitle="取消收藏"
          emptyText="还没有收藏"
          onRemove={async (a) => {
            if (!isLoggedIn) return needLogin();
            if (
              !window.confirm(
                `将「${displayTitle(a.title, a.body)}」从收藏中移除？`,
              )
            ) {
              return;
            }
            try {
              await toggleFavorite(a.id);
              setFavorites((prev) => prev.filter((x) => x.id !== a.id));
              showToast("已移除");
            } catch (e) {
              showToast(e.message || "移除失败");
            }
          }}
        />
      );
    }
    if (exploreTab === "follow") {
      return (
        <ArticleFeed
          articles={filterList(followArticles)}
          profiles={profiles}
          selectedId={selected?.id}
          onSelect={openArticle}
          emptyText="留意作者后，这里会出现动态"
        />
      );
    }
    if (exploreTab === "inbox") {
      return (
        <div className="explore-column hub-main-list">
          {notices.length === 0 ? (
            <div className="empty">暂无留言或回复</div>
          ) : (
            notices.map((n) => {
              const actorId = n.actor?.id || "";
              return (
                <div key={n.id} className="hub-row">
                  <button
                    type="button"
                    className="hub-row-avatar"
                    title="查看作者"
                    aria-label="查看作者"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (actorId) openAuthor(actorId);
                    }}
                  >
                    <UserAvatar size="sm" profile={n.actor} />
                  </button>
                  <button
                    type="button"
                    className="hub-row-main"
                    onClick={async () => {
                      if (!n.noteId) return;
                      try {
                        const list = await fetchListedArticles();
                        const a = list.find((x) => x.id === n.noteId);
                        if (a) {
                          openArticle(a, {
                            highlightCommentId: n.commentId || "",
                          });
                        } else showToast("文章可能已删除");
                      } catch (e) {
                        showToast(e.message || "打开失败");
                      }
                    }}
                  >
                    <div className="row-top">
                      <span className="label">
                        {n.actor?.displayName || "有人"}
                      </span>
                      <span className="action">{formatWhen(n.createdAt)}</span>
                    </div>
                    <div className="summary">
                      {n.kind === "follow"
                        ? "留意了你"
                        : n.kind === "recommend"
                          ? "推荐了你的文章"
                          : n.kind === "reply"
                            ? "回书了你"
                            : n.kind === "comment"
                              ? "给你的文章留了言"
                              : n.body || n.kind}
                      {n.noteTitle ? ` · ${n.noteTitle}` : ""}
                      {n.body &&
                      (n.kind === "comment" || n.kind === "reply")
                        ? `：${n.body}`
                        : ""}
                    </div>
                  </button>
                  <button
                    type="button"
                    className="hub-row-delete"
                    title="移除"
                    aria-label="移除"
                    onClick={async (e) => {
                      e.stopPropagation();
                      if (!window.confirm("将这条提醒从留言与回复中移除？")) {
                        return;
                      }
                      try {
                        await removeNotification(n.id);
                        setNotices((prev) =>
                          prev.filter((x) => x.id !== n.id),
                        );
                        showToast("已移除");
                      } catch (err) {
                        showToast(err.message || "移除失败");
                      }
                    }}
                  >
                    移除
                  </button>
                </div>
              );
            })
          )}
        </div>
      );
    }
    if (exploreTab === "mine") {
      const mineProfile =
        profile ||
        (user?.id
          ? {
              id: user.id,
              displayName: "我",
              avatarUrl: "",
            }
          : null);
      return (
        <div className="explore-column">
          <AuthorProfileHead
            profile={mineProfile}
            articleCount={mineArticles.length}
            canChangeAvatar
            toast={showToast}
          />
          <ArticleFeed
            articles={filterList(mineArticles)}
            profiles={profiles}
            selectedId={selected?.id}
            onSelect={openArticle}
            emptyText="还没有感悟，点左侧「分享感悟」写一篇"
            wrapColumn={false}
          />
        </div>
      );
    }
    return (
      <ArticleFeed
        articles={filterList(articles)}
        profiles={profiles}
        selectedId={selected?.id}
        onSelect={openArticle}
        emptyText="暂无推荐文章"
      />
    );
  }

  return (
    <div className={shellClass}>
      <AppHeader
        narrow={narrow}
        railOpen={sideOpen}
        onToggleRail={() => setSideOpen((v) => !v)}
        onOpenAuth={openAuth}
        onOpenSettings={openAccountSettings}
      />
      <button
        type="button"
        className="side-backdrop"
        aria-label="关闭菜单"
        onClick={() => setSideOpen(false)}
      />

      <div className="shell-body">
      <aside className="side">
        <nav className="side-nav" aria-label="主导航">
          {NAV.map(({ id, label, Icon, create }) => (
            <button
              key={id}
              type="button"
              className={`side-nav-btn${create ? " side-nav-create" : ""}${
                !create && nav === id ? " active" : ""
              }`}
              onClick={() => goNav(id)}
            >
              {create ? (
                <span className="side-nav-create-icon" aria-hidden>
                  <Icon />
                </span>
              ) : (
                <Icon filled={nav === id} />
              )}
              <span className="side-nav-label">{label}</span>
            </button>
          ))}
        </nav>

        <div className="side-section">
          {nav === "notes" ? (
            <div className="side-section-label">念池</div>
          ) : null}
          {nav === "now" ? (
            <div className="side-section-label">当下</div>
          ) : null}
          {nav === "explore" ? (
            <div className="side-section-label">觉照</div>
          ) : null}
          {nav === "other" ? (
            <div className="side-section-label">其他</div>
          ) : null}
          <div className="side-section-body">
            {nav === "now" ? (
              <>
                {NOW_TABS.map((t) => (
                  <HubRow
                    key={t.id}
                    title={t.label}
                    summary=""
                    action=""
                    active={nowTab === t.id && mode === "feed"}
                    onClick={() => {
                      setNowTab(t.id);
                      setMode("feed");
                      setSideOpen(false);
                    }}
                  />
                ))}
                <HubRow
                  title="＋ 添加践行"
                  summary=""
                  action=""
                  active={
                    mode === "compose" &&
                    !composeNote?.id &&
                    composeKind === "practice"
                  }
                  onClick={() => {
                    if (!isLoggedIn) return needLogin();
                    setSideOpen(false);
                    openCompose(null, { kind: "practice" });
                  }}
                />
              </>
            ) : null}
            {nav === "notes" ? (
              <HubRow
                title="＋ 新念头"
                summary=""
                action=""
                active={
                  mode === "compose" &&
                  !composeNote?.id &&
                  (composeKind === "thought" || !composeKind)
                }
                onClick={() => {
                  if (!isLoggedIn) return needLogin();
                  setSideOpen(false);
                  openCompose(null, { kind: "thought" });
                }}
              />
            ) : null}

            {nav === "explore" ? (
              <>
                {EXPLORE_TABS.map((t) => (
                  <HubRow
                    key={t.id}
                    title={t.id === "publish" ? "＋ 分享感悟" : t.label}
                    summary=""
                    action=""
                    active={
                      t.id === "publish"
                        ? mode === "compose" && composeKind === "insight"
                        : exploreTab === t.id &&
                          (mode === "feed" ||
                            mode === "reader" ||
                            mode === "author")
                    }
                    onClick={() => openExploreTab(t.id)}
                  />
                ))}
              </>
            ) : null}

            {nav === "other" ? (
              <>
                <HubRow
                  title="下载 App"
                  summary=""
                  action=""
                  active={false}
                  onClick={() => {
                    if (typeof window !== "undefined") {
                      window.location.href = "/download";
                    }
                  }}
                />
                <HubRow
                  title="联系反馈"
                  summary=""
                  action=""
                  active={otherTab === "support" && mode === "feed"}
                  onClick={() => {
                    leaveComposeThen(() => {
                      setOtherTab("support");
                      setMode("feed");
                      setNav("other");
                      setSideOpen(false);
                    });
                  }}
                />
              </>
            ) : null}
          </div>
        </div>
        <div className="side-footer">
          <div className="side-legal-links">
            <a href="/legal/privacy">隐私政策</a>
            <a href="/legal/terms">用户协议</a>
            <button
              type="button"
              className="side-legal-link"
              onClick={() => {
                leaveComposeThen(() => {
                  setOtherTab("report");
                  setMode("feed");
                  setNav("other");
                  setSideOpen(false);
                });
              }}
            >
              投诉举报
            </button>
            <button
              type="button"
              className="side-legal-link"
              onClick={() => {
                leaveComposeThen(() => {
                  setOtherTab("about");
                  setMode("feed");
                  setNav("other");
                  setSideOpen(false);
                });
              }}
            >
              关于我们
            </button>
            <a href="/download">下载 App</a>
          </div>
          <a
            className="side-beian"
            href="https://beian.miit.gov.cn/"
            target="_blank"
            rel="noreferrer noopener"
          >
            赣ICP备2026014289号-2
          </a>
        </div>
      </aside>

      <main className="main">
        <div className="main-head">
          <div className="main-head-left">
            {mode === "compose" && composeStack.length > 0 ? (
              <nav className="compose-crumbs" aria-label="编辑路径">
                {composeStack.map((crumb, i) => (
                  <span key={`${crumb.type}-${i}`} className="compose-crumb-wrap">
                    {i > 0 ? (
                      <span className="compose-crumb-sep" aria-hidden>
                        /
                      </span>
                    ) : null}
                    <button
                      type="button"
                      className="compose-crumb"
                      onClick={() => {
                        leaveComposeThen(() => {
                          setComposeStack((stack) => {
                            const origin = stack[i] || null;
                            const next = stack.slice(0, i);
                            queueMicrotask(() =>
                              applyComposeOrigin(origin, null),
                            );
                            return next;
                          });
                        });
                      }}
                    >
                      {crumb.label || "返回"}
                    </button>
                  </span>
                ))}
                <span className="compose-crumb-sep" aria-hidden>
                  /
                </span>
                <span className="compose-crumb current">{mainTitle}</span>
              </nav>
            ) : (
              <h2>{mainTitle}</h2>
            )}
          </div>
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            {mode === "compose" ? (
              <button
                type="button"
                className="btn ghost"
                onClick={() => {
                  leaveComposeThen(() => exitComposeToOrigin());
                }}
              >
                返回
              </button>
            ) : null}
            {mode === "reader" || mode === "author" ? (
              <button
                type="button"
                className="btn ghost"
                onClick={() => {
                  if (mode === "author") {
                    setMode(selected ? "reader" : "feed");
                    if (!selected) syncArticleUrl("");
                    return;
                  }
                  closeReader();
                }}
              >
                返回
              </button>
            ) : null}
          </div>
        </div>
        <div
          className={`main-body${
            mode === "compose" || (nav === "now" && mode === "feed")
              ? " main-body-flush"
              : ""
          }`}
        >
          {loading || authLoading ? (
            <div className="loading">加载中…</div>
          ) : mode === "compose" ? (
            <NoteEditor
              ref={composeGuardRef}
              key={
                composeNote?.id ||
                `new:${composeKind || "thought"}:${composeScheduleAt || ""}:${composeParentUuid || ""}:${composeNote?.body ? "seed" : ""}`
              }
              note={composeNote}
              toast={showToast}
              initialScheduleAt={composeScheduleAt}
              initialRemindAt={composeRemindAt}
              initialKind={composeKind}
              initialParentUuid={composeParentUuid}
              onForkToKind={(draft) => {
                const target = draft?.kind || "insight";
                const body = draft?.body || "";
                const format = draft?.format || "quill";
                let title = String(draft?.title || "").trim();
                // 感悟标题必填：念头常无标题时用正文首行预填
                if (!title && target === "insight") {
                  title = suggestNoteTitle({
                    title: "",
                    body,
                    format,
                    fallback: "感悟",
                  });
                }
                const seed = {
                  title,
                  body,
                  format,
                  kind: target,
                  coverUrl: "",
                };
                const extras = { kind: target };
                if (target === "practice") {
                  extras.scheduleAt = new Date(
                    Date.now() + 60 * 60 * 1000,
                  ).toISOString();
                }
                openCompose(seed, extras);
              }}
              onAddChapter={(parent) => {
                if (!parent?.id) {
                  showToast("请先保存感悟，再添加章节");
                  return;
                }
                openCompose(null, {
                  kind: "insight",
                  parentUuid: parent.id,
                });
              }}
              onOpenChapter={async (ch) => {
                if (!ch?.id) return;
                try {
                  const full = await fetchMyNote(ch.id);
                  openCompose(full || ch, {
                    kind: "insight",
                    parentUuid: full?.parentUuid || composeNote?.id,
                  });
                } catch (e) {
                  showToast(e.message || "打开章节失败");
                }
              }}
              onCreated={async (note) => {
                // 先本地合并封面，避免刷新失败时列表空白封面
                if (note?.id && note?.kind === "insight") {
                  const patch = (list) => {
                    const i = list.findIndex((a) => a.id === note.id);
                    if (i < 0) {
                      return [
                        {
                          id: note.id,
                          title: note.title || "",
                          body: note.body || "",
                          format: note.format || "quill",
                          city: note.city || "",
                          coverUrl: note.coverUrl || "",
                          coverThumbUrl: note.coverThumbUrl || "",
                          listedAt: note.listedAt || new Date().toISOString(),
                          ownerId: note.ownerId || user?.id || "",
                          parentUuid: note.parentUuid || null,
                          sortOrder: note.sortOrder || 0,
                          viewCount: 0,
                          recommendCount: 0,
                          commentCount: 0,
                        },
                        ...list,
                      ];
                    }
                    const next = list.slice();
                    next[i] = {
                      ...next[i],
                      title: note.title ?? next[i].title,
                      body: note.body ?? next[i].body,
                      coverUrl: note.coverUrl ?? next[i].coverUrl,
                      coverThumbUrl:
                        note.coverThumbUrl ?? next[i].coverThumbUrl,
                      listedAt: note.listedAt ?? next[i].listedAt,
                    };
                    return next;
                  };
                  setMineArticles((list) => patch(list));
                  setArticles((list) => patch(list));
                }
                await refreshHub().catch(() => {});
                await refreshExplore().catch(() => {});
                await refreshMine().catch(() => {});
                afterNoteSaved(note);
              }}
              onSaved={async (note) => {
                if (note?.id) {
                  const merge = (list) =>
                    list.map((a) =>
                      a.id === note.id
                        ? {
                            ...a,
                            title: note.title ?? a.title,
                            body: note.body ?? a.body,
                            coverUrl:
                              note.coverUrl != null ? note.coverUrl : a.coverUrl,
                            coverThumbUrl:
                              note.coverThumbUrl != null
                                ? note.coverThumbUrl
                                : a.coverThumbUrl,
                            listedAt: note.listedAt ?? a.listedAt,
                          }
                        : a,
                    );
                  setMineArticles(merge);
                  setArticles(merge);
                  setSelected((cur) =>
                    cur?.id === note.id
                      ? {
                          ...cur,
                          title: note.title ?? cur.title,
                          body: note.body ?? cur.body,
                          coverUrl:
                            note.coverUrl != null ? note.coverUrl : cur.coverUrl,
                          coverThumbUrl:
                            note.coverThumbUrl != null
                              ? note.coverThumbUrl
                              : cur.coverThumbUrl,
                        }
                      : cur,
                  );
                }
                await refreshHub().catch(() => {});
                await refreshExplore().catch(() => {});
                await refreshMine().catch(() => {});
                afterNoteSaved(note);
              }}
              onDeleted={async (note) => {
                if (note?.parentUuid) {
                  await reopenParentInsight(note.parentUuid);
                  await refreshMine().catch(() => {});
                  return;
                }
                exitComposeToOrigin(note);
                await refreshHub().catch(() => {});
                await refreshExplore().catch(() => {});
                await refreshMine().catch(() => {});
              }}
            />
          ) : mode === "auth" ? (
            <AuthPanel
              onDone={() => {
                showToast("登录成功");
                // 登录默认落到笔记（wasGuest sync）
              }}
            />
          ) : nav === "other" &&
            (otherTab === "support" || otherTab === "report") &&
            mode === "feed" ? (
            <SupportPanel
              toast={showToast}
              initialView={otherTab === "report" ? "report" : "home"}
            />
          ) : nav === "other" && otherTab === "about" && mode === "feed" ? (
            <AboutPanel />
          ) : mode === "settings" ? (
            <SettingsPanel toast={showToast} />
          ) : mode === "reader" && selected ? (
            <ArticleReader
              article={selected}
              highlightCommentId={highlightCommentId}
              onNeedLogin={needLogin}
              onOpenAuthor={(id) => openAuthor(id || selected.ownerId)}
              onOpenArticle={(a) => openArticle(a)}
              onReadRecorded={refreshReads}
              onEdit={() => {
                if (!selected) return;
                openCompose(
                  {
                    id: selected.id,
                    title: selected.title,
                    body: selected.body,
                    format: selected.format || "quill",
                    kind: selected.kind || "insight",
                    listingStatus: selected.listingStatus || "listed",
                    city: selected.city || "",
                    coverUrl: selected.coverUrl || "",
                    coverThumbUrl: selected.coverThumbUrl || "",
                    listedAt: selected.listedAt,
                    updatedAt: selected.updatedAt,
                    scheduleAt: selected.scheduleAt || null,
                    remindAt: selected.remindAt || null,
                    ownerId: selected.ownerId,
                    parentUuid: selected.parentUuid || null,
                    sortOrder: selected.sortOrder,
                    recurFreq: selected.recurFreq,
                    recurByday: selected.recurByday,
                    recurUntil: selected.recurUntil,
                    recurCount: selected.recurCount,
                    remindOffsetMin: selected.remindOffsetMin,
                  },
                  {
                    kind: "insight",
                    parentUuid: selected.parentUuid || null,
                  },
                );
              }}
              onDeleted={async () => {
                closeReader();
                setExploreTab("mine");
                await refreshHub().catch(() => {});
                await refreshExplore().catch(() => {});
                await refreshMine().catch(() => {});
              }}
              onReport={() => {
                leaveComposeThen(() => {
                  setOtherTab("report");
                  setMode("feed");
                  setNav("other");
                  setSideOpen(false);
                });
              }}
              toast={showToast}
            />
          ) : mode === "author" ? (
            <div className="explore-column">
              <AuthorProfileHead
                profile={
                  profiles[authorId] || {
                    id: authorId,
                    displayName: "作者",
                    avatarUrl: "",
                  }
                }
                articleCount={authorArticles.length}
                canChangeAvatar={
                  Boolean(user?.id) && String(user.id) === String(authorId)
                }
                showFollow={
                  !(user?.id && String(user.id) === String(authorId))
                }
                onNeedLogin={needLogin}
                toast={showToast}
              />
              <ArticleFeed
                articles={authorArticles}
                profiles={profiles}
                selectedId={selected?.id}
                onSelect={openArticle}
                emptyText="此作者暂无文章"
                wrapColumn={false}
              />
            </div>
          ) : nav === "notes" ? (
            <ThoughtPanel
              notes={thoughtNotes}
              loading={authLoading || hubLoading || thoughtsLoading}
              isLoggedIn={isLoggedIn}
              onNeedLogin={needLogin}
              onCompose={() => openCompose(null, { kind: "thought" })}
              onEdit={(n) => openCompose(n)}
              onChanged={async () => {
                await refreshHub();
              }}
              toast={showToast}
              hasMore={thoughtsHasMore}
              loadingMore={thoughtsLoadingMore}
              onLoadMore={() => loadThoughtsPage({ reset: false })}
            />
          ) : nav === "now" ? (
            !isLoggedIn ? (
              <div className="empty login-cta">
                <p>登录后使用当下</p>
                <button
                  type="button"
                  className="btn"
                  onClick={() => needLogin()}
                >
                  去登录
                </button>
              </div>
            ) : nowTab === "calendar" ? (
              <CalendarPanel
                notes={scheduledPracticeNotes}
                selected={calSelected}
                onSelect={setCalSelected}
                onOpenNote={(n, at) =>
                  setPracticeDetail({
                    note: n,
                    occurrenceAt: at || null,
                  })
                }
                onCreateSchedule={(at) => {
                  if (!isLoggedIn) return needLogin();
                  const iso = at instanceof Date ? at.toISOString() : at;
                  if (at instanceof Date) setCalSelected(calDateOnly(at));
                  openCompose(null, {
                    scheduleAt: iso,
                    kind: "practice",
                  });
                }}
                onMoveNote={async (note, fromAt, toAt) => {
                  if (!isLoggedIn) {
                    needLogin();
                    return;
                  }
                  if (!note?.id || !toAt) return;
                  const base = note.scheduleAt
                    ? new Date(note.scheduleAt)
                    : fromAt
                      ? new Date(fromAt)
                      : null;
                  if (!base || Number.isNaN(base.getTime())) return;
                  const from = fromAt ? new Date(fromAt) : base;
                  const delta = toAt.getTime() - from.getTime();
                  if (!delta) return;
                  const next = new Date(base.getTime() + delta);
                  try {
                    await updateNote(note.id, {
                      scheduleAt: next.toISOString(),
                    });
                    await refreshHub();
                    showToast?.("已移动日程");
                  } catch (err) {
                    showToast?.(err?.message || "移动失败");
                    throw err;
                  }
                }}
              />
            ) : (
              <MemoPanel
                notes={notes}
                mode={nowTab}
                loading={authLoading || hubLoading || notesLoading}
                isLoggedIn={isLoggedIn}
                onNeedLogin={needLogin}
                onCompose={(extras) => openCompose(null, extras)}
                onEdit={(n) => openCompose(n)}
                onChanged={async () => {
                  await refreshHub();
                }}
                toast={showToast}
              />
            )
          ) : nav === "explore" ? (
            renderExploreMain()
          ) : (
            <div className="empty">从左侧选择入口</div>
          )}
        </div>
      </main>
      </div>

      {toast ? <div className="toast">{toast}</div> : null}

      {practiceDetail ? (
        <PracticeDetailModal
          detail={{
            note:
              notes.find(
                (x) => String(x.id) === String(practiceDetail.note?.id),
              ) || practiceDetail.note,
            occurrenceAt: practiceDetail.occurrenceAt,
          }}
          onClose={() => setPracticeDetail(null)}
          onEdit={(n) => {
            setPracticeDetail(null);
            openCompose(n);
          }}
          onChanged={async () => {
            await refreshHub();
          }}
          toast={showToast}
        />
      ) : null}

      {createMenuOpen ? (
        <div
          className="create-menu-backdrop"
          role="presentation"
          onClick={() => setCreateMenuOpen(false)}
        >
          <div
            className="create-menu-panel"
            role="dialog"
            aria-modal="true"
            aria-labelledby="create-menu-title"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 id="create-menu-title">记持</h3>
            <button
              type="button"
              className="create-menu-item"
              onClick={() => pickCreateKind("practice")}
            >
              <strong>践行</strong>
              <span className="sub">添加践行</span>
            </button>
            <button
              type="button"
              className="create-menu-item"
              onClick={() => pickCreateKind("insight")}
            >
              <strong>感悟</strong>
              <span className="sub">分享感悟</span>
            </button>
            <button
              type="button"
              className="create-menu-item"
              onClick={() => pickCreateKind("thought")}
            >
              <strong>碎碎念</strong>
              <span className="sub">新念头</span>
            </button>
            <button
              type="button"
              className="btn ghost create-menu-cancel"
              onClick={() => setCreateMenuOpen(false)}
            >
              取消
            </button>
          </div>
        </div>
      ) : null}

      {leaveDlg ? (
        <div className="leave-dialog-backdrop" role="presentation">
          <div
            className="leave-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="leave-dialog-title"
          >
            <h3 id="leave-dialog-title">内容可能丢失</h3>
            <p style={{ whiteSpace: "pre-line" }}>
              {`离开当前${kindNoun(leaveKind)}可能丢失\n是否${kindActionLabel(leaveKind)}？`}
            </p>
            <div className="leave-dialog-actions">
              <button
                type="button"
                className="btn"
                disabled={leaveBusy}
                onClick={async () => {
                  setLeaveBusy(true);
                  try {
                    await composeGuardRef.current?.save?.();
                    await refreshHub().catch(() => {});
                    await refreshExplore().catch(() => {});
                    await refreshMine().catch(() => {});
                    const run = leaveDlg.run;
                    setLeaveDlg(null);
                    // 不在此 clearCompose：由 run（返回来源 / 打开下一篇）自行处理栈
                    run();
                  } catch (_) {
                    /* toast 已在编辑器内 */
                  } finally {
                    setLeaveBusy(false);
                  }
                }}
              >
                {leaveBusy ? "处理中…" : "是"}
              </button>
              <button
                type="button"
                className="btn ghost"
                disabled={leaveBusy}
                onClick={() => {
                  const run = leaveDlg.run;
                  setLeaveDlg(null);
                  run();
                }}
              >
                否
              </button>
              <button
                type="button"
                className="btn ghost"
                disabled={leaveBusy}
                onClick={() => setLeaveDlg(null)}
              >
                返回
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function HubRow({
  title,
  summary,
  action,
  onClick,
  active = false,
  onDelete,
  deleting = false,
}) {
  return (
    <div className={`hub-row${active ? " active" : ""}`}>
      <button type="button" className="hub-row-main" onClick={onClick}>
        <div className="row-top">
          <span className="label">{title}</span>
          {action ? <span className="action">{action}</span> : null}
          {!action && summary ? (
            <span className="action">{summary}</span>
          ) : null}
        </div>
        {action && summary != null && summary !== "" ? (
          <div className="summary">{summary}</div>
        ) : null}
      </button>
      {onDelete ? (
        <button
          type="button"
          className="hub-row-delete"
          disabled={deleting}
          title="删除"
          onClick={(e) => {
            e.stopPropagation();
            onDelete();
          }}
        >
          删除
        </button>
      ) : null}
    </div>
  );
}
