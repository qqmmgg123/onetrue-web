"use client";

import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  createNote,
  deleteNote,
  fetchArticleBoards,
  fetchArticleById,
  fetchArticleTags,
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
import { buildShellPath, parseShellPath } from "../lib/shell-routes";
import { appDownloadHint, articleSharePath } from "../lib/site";
import AboutPanel from "./AboutPanel";
import ArticleFeed from "./ArticleFeed";
import ArticleReader from "./ArticleReader";
import ExploreFilterBar from "./ExploreFilterBar";
import AuthPanel from "./AuthPanel";
import AuthorProfileHead from "./AuthorProfileHead";
import { useAuth } from "./AuthProvider";
import CalendarPanel, {
  dateOnly as calDateOnly,
} from "./CalendarPanel";
import {
  IconBack,
  IconSearch,
  IconDownload,
  IconLogin,
  IconMore,
  IconNotes,
  IconPlus,
  IconRegister,
  IconSelfImprove,
  IconSideToggle,
  IconSunny,
} from "./icons";
import MemoPanel from "./MemoPanel";
import NoteEditor, { kindActionLabel, kindNoun } from "./NoteEditor";
import PracticeDetailModal from "./PracticeDetailModal";
import { useShellBoot } from "./ShellBoot";
import SettingsPanel from "./SettingsPanel";
import SupportPanel from "./SupportPanel";
import ThoughtPanel from "./ThoughtPanel";
import UserAvatar from "./UserAvatar";

/** 备案审核期间隐藏「觉照 / 记持」；过审后改回 false 即可。 */
const HIDE_FOR_ICP_REVIEW = false;

/** 侧栏上半区：内容入口。「其他」在下半区（账号 / APP 之后）。 */
const NAV_ALL = [
  { id: "now", label: "当下", Icon: IconSunny },
  { id: "explore", label: "觉照", Icon: IconSelfImprove },
  { id: "create", label: "记持", Icon: IconPlus, create: true },
  { id: "notes", label: "念池", Icon: IconNotes },
];

const NAV = HIDE_FOR_ICP_REVIEW
  ? NAV_ALL.filter((n) => n.id !== "explore" && n.id !== "create")
  : NAV_ALL;

const NAV_LABELS = { ...Object.fromEntries(NAV_ALL.map((n) => [n.id, n.label])), other: "其他" };

/** 宽屏侧栏收起状态（本机记忆） */
const SIDE_COLLAPSED_KEY = "tihu.sideCollapsed";

const NOW_TABS = [
  { id: "today", label: "今日" },
  { id: "not_started", label: "未开始" },
  { id: "expired", label: "已过期" },
  { id: "completed", label: "已办结" },
  { id: "calendar", label: "日历" },
];

/** 与 App 觉照 Tab 对齐（分享文章走顶栏 +，不进 Tab） */
const EXPLORE_TABS = [
  { id: "market", label: "推荐" },
  { id: "follow", label: "留意" },
  { id: "reads", label: "近期" },
  { id: "fav", label: "收藏" },
  { id: "mine", label: "我的" },
  { id: "inbox", label: "留言" },
];

/** 账号设置走侧栏「头像 + 用户名」，不再放在「其他」里 */
const OTHER_TABS = [
  { id: "support", label: "反馈" },
  { id: "about", label: "关于" },
];

function isScheduledPractice(n) {
  return n?.kind === "practice" && Boolean(n.scheduleAt);
}

export default function AppShell() {
  const router = useRouter();
  const pathname = usePathname() || "/";
  const boot = useShellBoot();
  const {
    isLoggedIn,
    loading: authLoading,
    user,
    profile,
    authExpiredTick,
  } = useAuth();

  const bootArticle = boot?.initialArticle || null;
  const bootArticleId = boot?.articleId || bootArticle?.id || "";
  const route0 = useMemo(() => parseShellPath(pathname), []); // eslint-disable-line react-hooks/exhaustive-deps -- 仅首屏

  const [nav, setNav] = useState(() => {
    if (HIDE_FOR_ICP_REVIEW) return "now";
    return route0.nav || "explore";
  });
  const [nowTab, setNowTab] = useState(() => route0.nowTab || "today");
  const [exploreTab, setExploreTab] = useState(
    () => route0.exploreTab || "market",
  );
  const [otherTab, setOtherTab] = useState(() => route0.otherTab || "support");
  const [query] = useState("");
  const [articles, setArticles] = useState([]);
  const [articlesHasMore, setArticlesHasMore] = useState(false);
  const [articlesLoadingMore, setArticlesLoadingMore] = useState(false);
  const articlesOffsetRef = useRef(0);
  const articlesBusyRef = useRef(false);
  /** 推荐：版面 / 标签 / 搜索词（空=不过滤） */
  const [exploreBoard, setExploreBoard] = useState("");
  const [exploreTag, setExploreTag] = useState("");
  const [exploreQuery, setExploreQuery] = useState("");
  const [exploreSearchOpen, setExploreSearchOpen] = useState(false);
  const [exploreFiltering, setExploreFiltering] = useState(false);
  const [articleBoards, setArticleBoards] = useState([
    { id: "insight", name: "感悟" },
    { id: "classic", name: "经典" },
  ]);
  const [boardTags, setBoardTags] = useState({});
  const exploreFilterRef = useRef({ board: "", tag: "", keyword: "" });
  const exploreReqRef = useRef(0);
  const [mineArticles, setMineArticles] = useState([]);
  const [mineHasMore, setMineHasMore] = useState(false);
  const [mineLoadingMore, setMineLoadingMore] = useState(false);
  const mineOffsetRef = useRef(0);
  const mineBusyRef = useRef(false);
  const [authorHasMore, setAuthorHasMore] = useState(false);
  const [authorLoadingMore, setAuthorLoadingMore] = useState(false);
  const authorOffsetRef = useRef(0);
  const authorBusyRef = useRef(false);
  const [followArticles, setFollowArticles] = useState([]);
  const [followHasMore, setFollowHasMore] = useState(false);
  const [followLoadingMore, setFollowLoadingMore] = useState(false);
  const followOffsetRef = useRef(0);
  const followBusyRef = useRef(false);
  const [favorites, setFavorites] = useState([]);
  const [favHasMore, setFavHasMore] = useState(false);
  const [favLoadingMore, setFavLoadingMore] = useState(false);
  const favOffsetRef = useRef(0);
  const favBusyRef = useRef(false);
  // 当下：践行；念池：念头（分开拉取，避免全 kind 分页把念头挤没）
  const [notes, setNotes] = useState([]);
  const [notesLoading, setNotesLoading] = useState(false);
  const [notesHasMore, setNotesHasMore] = useState(false);
  const [notesLoadingMore, setNotesLoadingMore] = useState(false);
  const notesOffsetRef = useRef(0);
  const notesBusyRef = useRef(false);
  const notesHasMoreRef = useRef(false);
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
  const [noticesHasMore, setNoticesHasMore] = useState(false);
  const [noticesLoadingMore, setNoticesLoadingMore] = useState(false);
  const noticesOffsetRef = useRef(0);
  const noticesBusyRef = useRef(false);
  const [readsHasMore, setReadsHasMore] = useState(false);
  const [readsLoadingMore, setReadsLoadingMore] = useState(false);
  const readsOffsetRef = useRef(0);
  const readsBusyRef = useRef(false);
  const [profiles, setProfiles] = useState({});
  const [selected, setSelected] = useState(() =>
    bootArticle?.id ? bootArticle : null,
  );
  const [mode, setMode] = useState(() => {
    if (bootArticleId || route0.mode === "reader") return "reader";
    if (route0.mode === "author") return "author";
    if (route0.mode === "auth") return "auth";
    if (route0.mode === "settings") return "settings";
    return "feed";
  });
  // feed | reader | auth | author | compose | settings
  const [authorId, setAuthorId] = useState(
    () => boot?.authorId || route0.authorId || "",
  );
  const [authorArticles, setAuthorArticles] = useState(
    () => boot?.initialAuthorArticles || [],
  );
  const [loading, setLoading] = useState(!(bootArticle?.id));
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
  /** 窄屏：抽屉是否推出 */
  const [sideOpen, setSideOpen] = useState(false);
  /** 宽屏：侧栏是否收起 */
  const [sideCollapsed, setSideCollapsed] = useState(false);
  /** 登录页入口：mode 决定首屏 Tab；tick 变化时重置面板 */
  const [authEntry, setAuthEntry] = useState({
    mode: route0.authMode === "register" ? "register" : "login",
    tick: 0,
  });
  /** 进入登录 / 账号设置前所在的页面，供返回箭头回去 */
  const backFromRef = useRef("feed");
  const [calSelected, setCalSelected] = useState(() => calDateOnly(new Date()));
  const [practiceDetail, setPracticeDetail] = useState(null); // { note, occurrenceAt? }
  const [leaveDlg, setLeaveDlg] = useState(null);
  const [leaveBusy, setLeaveBusy] = useState(false);
  const [createMenuOpen, setCreateMenuOpen] = useState(false);
  const composeGuardRef = useRef(null);
  const wasGuestRef = useRef(null);
  /** 避免「我们 push 的地址」再被 pathname effect 反推一遍 */
  const skipPathSyncRef = useRef(false);
  const modeRef = useRef(mode);
  modeRef.current = mode;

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
    try {
      if (window.localStorage.getItem(SIDE_COLLAPSED_KEY) === "1") {
        setSideCollapsed(true);
      }
    } catch (_) {}
  }, []);

  /** 内容区顶部双横杠：宽屏收起 / 展开侧栏，窄屏推出 / 收回抽屉 */
  function toggleSide() {
    if (narrow) {
      setSideOpen((v) => !v);
      return;
    }
    setSideCollapsed((v) => {
      const next = !v;
      try {
        window.localStorage.setItem(SIDE_COLLAPSED_KEY, next ? "1" : "0");
      } catch (_) {}
      return next;
    });
  }

  /** 把壳层状态写成地址；compose 不改 URL */
  const syncUrl = useCallback(
    (patch = {}, { replace = false } = {}) => {
      if (patch.mode === "compose" || modeRef.current === "compose") {
        if (patch.mode === "compose") return;
      }
      const nextMode = patch.mode ?? modeRef.current;
      if (nextMode === "compose") return;
      const path = buildShellPath({
        mode: nextMode,
        nav: patch.nav ?? nav,
        nowTab: patch.nowTab ?? nowTab,
        exploreTab: patch.exploreTab ?? exploreTab,
        otherTab: patch.otherTab ?? otherTab,
        authMode: patch.authMode ?? authEntry.mode,
        articleId: patch.articleId ?? selected?.id ?? "",
        authorId: patch.authorId ?? authorId,
      });
      if (!path || path === pathname) return;
      skipPathSyncRef.current = true;
      if (replace) router.replace(path);
      else router.push(path);
    },
    [
      router,
      pathname,
      nav,
      nowTab,
      exploreTab,
      otherTab,
      authEntry.mode,
      selected?.id,
      authorId,
    ],
  );

  /** 服务端注入的文章 / 作者首屏数据 */
  useEffect(() => {
    if (bootArticle?.id) {
      setSelected(bootArticle);
      setMode("reader");
      setNav("explore");
      setLoading(false);
    }
  }, [bootArticle]);

  useEffect(() => {
    const aid = boot?.authorId || "";
    if (!aid) return;
    setAuthorId(aid);
    setMode("author");
    setNav("explore");
    if (boot.initialAuthorProfile) {
      setProfiles((prev) => ({
        ...prev,
        [aid]: boot.initialAuthorProfile,
      }));
    }
    if (Array.isArray(boot.initialAuthorArticles)) {
      setAuthorArticles(boot.initialAuthorArticles);
    }
    setLoading(false);
  }, [boot?.authorId, boot?.initialAuthorProfile, boot?.initialAuthorArticles]);

  /** 地址 → 壳层状态（浏览器前进/后退、外链直达） */
  useEffect(() => {
    if (skipPathSyncRef.current) {
      skipPathSyncRef.current = false;
      return;
    }
    if (modeRef.current === "compose") return;
    const r = parseShellPath(pathname);
    if (r.mode === "reader" && r.articleId) {
      setNav("explore");
      setMode("reader");
      if (!selected || selected.id !== r.articleId) {
        const fromLists = [
          ...articles,
          ...mineArticles,
          ...followArticles,
          ...favorites,
          ...recentReads.map(readsToArticle).filter(Boolean),
          bootArticle,
        ].filter(Boolean);
        const found = fromLists.find((a) => a?.id === r.articleId);
        if (found) setSelected(found);
        else {
          fetchArticleById(r.articleId)
            .then((a) => {
              if (a) setSelected(a);
            })
            .catch(() => {});
        }
      }
      return;
    }
    if (r.mode === "author" && r.authorId) {
      setNav("explore");
      setMode("author");
      if (authorId !== r.authorId) {
        setAuthorId(r.authorId);
        setAuthorArticles([]);
        setAuthorHasMore(false);
        authorOffsetRef.current = 0;
        fetchProfiles([r.authorId])
          .then((map) => setProfiles((prev) => ({ ...prev, ...map })))
          .catch(() => {});
        fetchListedArticles({
          ownerId: r.authorId,
          offset: 0,
          limit: 30,
        })
          .then((page) => {
            const list = page?.articles || (Array.isArray(page) ? page : []);
            setAuthorArticles(list);
            setAuthorHasMore(Boolean(page?.hasMore));
            authorOffsetRef.current = page?.nextOffset || list.length;
            return loadProfilesFor(list);
          })
          .catch(() => {});
      }
      return;
    }
    if (r.mode === "auth") {
      setMode("auth");
      setAuthEntry((e) => ({
        mode: r.authMode === "register" ? "register" : "login",
        tick: e.mode === r.authMode ? e.tick : e.tick + 1,
      }));
      return;
    }
    if (r.mode === "settings") {
      setMode("settings");
      return;
    }
    setMode("feed");
    setSelected(null);
    setHighlightCommentId("");
    if (r.nav) setNav(r.nav);
    if (r.nowTab) setNowTab(r.nowTab);
    if (r.exploreTab) setExploreTab(r.exploreTab);
    if (r.otherTab) setOtherTab(r.otherTab);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pathname]);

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

  function articleHotScore(a) {
    const listedAt = a?.listedAt ? new Date(a.listedAt) : null;
    const ageHours = listedAt
      ? Math.max(0, (Date.now() - listedAt.getTime()) / 3600000)
      : 24 * 30;
    const points =
      (a?.recommendCount || 0) * 5 +
      (a?.commentCount || 0) * 3 +
      (a?.viewCount || 0) +
      1;
    return points / Math.pow(ageHours + 2, 1.5);
  }

  function mergeById(prev, next) {
    const seen = new Set((prev || []).map((x) => x.id));
    const out = [...(prev || [])];
    for (const item of next || []) {
      if (!item?.id || seen.has(item.id)) continue;
      seen.add(item.id);
      out.push(item);
    }
    return out;
  }

  const loadProfilesFor = useCallback(async (list) => {
    const ids = (list || []).map((a) => a.ownerId).filter(Boolean);
    if (!ids.length) return;
    try {
      const map = await fetchProfiles(ids);
      setProfiles((prev) => ({ ...prev, ...map }));
    } catch (_) {}
  }, []);

  const refreshReads = useCallback(async () => {
    const uid = isLoggedIn ? user?.id || "" : "";
    if (!uid) {
      setRecentReads([]);
      setReadsHasMore(false);
      readsOffsetRef.current = 0;
      return;
    }
    readsBusyRef.current = true;
    try {
      const page = await fetchMyReads({ offset: 0, limit: 30 });
      const cloud = page?.items || (Array.isArray(page) ? page : []);
      replaceUserArticleReadsCache(uid, cloud);
      setRecentReads(cloud);
      setReadsHasMore(Boolean(page?.hasMore));
      readsOffsetRef.current = page?.nextOffset || cloud.length;
      await loadProfilesFor(cloud);
    } catch (_) {
      const list = listArticleReads({ userId: uid });
      setRecentReads(list);
      setReadsHasMore(false);
    } finally {
      readsBusyRef.current = false;
    }
  }, [isLoggedIn, user?.id, loadProfilesFor]);

  const loadMoreReads = useCallback(async () => {
    const uid = isLoggedIn ? user?.id || "" : "";
    if (!uid || !readsHasMore || readsBusyRef.current) return;
    readsBusyRef.current = true;
    setReadsLoadingMore(true);
    try {
      const page = await fetchMyReads({
        offset: readsOffsetRef.current,
        limit: 30,
      });
      const batch = page?.items || [];
      setRecentReads((prev) => {
        const merged = mergeById(prev, batch);
        replaceUserArticleReadsCache(uid, merged);
        return merged;
      });
      setReadsHasMore(Boolean(page?.hasMore));
      readsOffsetRef.current =
        page?.nextOffset || readsOffsetRef.current + 30;
      await loadProfilesFor(batch);
    } finally {
      readsBusyRef.current = false;
      setReadsLoadingMore(false);
    }
  }, [isLoggedIn, user?.id, readsHasMore, loadProfilesFor]);

  /** 搜索时标题命中排前，其余按热度 */
  // 搜索结果已由服务端按相关度排好（标题 > 标签 > 正文/章节）
  function sortExplore(list, keyword) {
    if (String(keyword || "").trim()) return list;
    return list.sort((a, b) => articleHotScore(b) - articleHotScore(a));
  }

  const refreshExplore = useCallback(
    async ({ quiet = false } = {}) => {
      const reqId = ++exploreReqRef.current;
      const filter = exploreFilterRef.current;
      if (quiet) setExploreFiltering(true);
      else setExploreLoading(true);
      articlesBusyRef.current = true;
      try {
        const load = () =>
          fetchListedArticles({ offset: 0, limit: 30, ...filter });
        let page;
        try {
          page = await load();
        } catch (e) {
          if (reqId !== exploreReqRef.current) return;
          await new Promise((r) => setTimeout(r, 600));
          if (reqId !== exploreReqRef.current) return;
          try {
            page = await load();
          } catch (e2) {
            if (reqId !== exploreReqRef.current) return;
            if (quiet) {
              setArticles([]);
              setArticlesHasMore(false);
              showToast(e2?.message || "加载失败，请稍后重试");
              return;
            }
            throw e2;
          }
        }
        if (reqId !== exploreReqRef.current) return;
        const list = page?.articles || (Array.isArray(page) ? page : []);
        sortExplore(list, filter.keyword);
        setArticles(list);
        setArticlesHasMore(Boolean(page?.hasMore));
        articlesOffsetRef.current = page?.nextOffset || list.length;
        await loadProfilesFor(list);
      } finally {
        if (reqId === exploreReqRef.current) {
          articlesBusyRef.current = false;
          setExploreLoading(false);
          setExploreFiltering(false);
        }
      }
    },
    [loadProfilesFor, showToast],
  );

  const loadMoreExplore = useCallback(async () => {
    if (!articlesHasMore || articlesBusyRef.current) return;
    articlesBusyRef.current = true;
    setArticlesLoadingMore(true);
    const reqId = exploreReqRef.current;
    const filter = exploreFilterRef.current;
    try {
      const page = await fetchListedArticles({
        offset: articlesOffsetRef.current,
        limit: 30,
        ...filter,
      });
      if (reqId !== exploreReqRef.current) return;
      const batch = page?.articles || [];
      setArticles((prev) => sortExplore(mergeById(prev, batch), filter.keyword));
      setArticlesHasMore(Boolean(page?.hasMore));
      articlesOffsetRef.current =
        page?.nextOffset || articlesOffsetRef.current + 30;
      await loadProfilesFor(batch);
    } finally {
      if (reqId === exploreReqRef.current) articlesBusyRef.current = false;
      setArticlesLoadingMore(false);
    }
  }, [articlesHasMore, loadProfilesFor]);

  useEffect(() => {
    let alive = true;
    fetchArticleBoards()
      .then((list) => {
        if (!alive || !list?.length) return;
        // 版面顺序：感悟在前，经典其次，其余按后台排序
        const rank = (id) => (id === "insight" ? 0 : id === "classic" ? 1 : 2);
        const sorted = [...list].sort(
          (a, b) =>
            rank(a.id) - rank(b.id) || (a.sortOrder || 0) - (b.sortOrder || 0),
        );
        setArticleBoards(sorted.map((b) => ({ id: b.id, name: b.name })));
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    if (Object.prototype.hasOwnProperty.call(boardTags, exploreBoard)) {
      return undefined;
    }
    let alive = true;
    fetchArticleTags({ board: exploreBoard })
      .then((tags) => {
        if (alive) setBoardTags((m) => ({ ...m, [exploreBoard]: tags || [] }));
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [exploreBoard, boardTags]);

  useEffect(() => {
    if (!(mode === "feed" && nav === "explore") || exploreSearchOpen) {
      return undefined;
    }
    const onKey = (e) => {
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey) return;
      const el = document.activeElement;
      const tag = el?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || el?.isContentEditable) {
        return;
      }
      e.preventDefault();
      if (exploreTab !== "market") {
        setExploreTab("market");
        syncUrl({ mode: "feed", nav: "explore", exploreTab: "market" });
      }
      setExploreSearchOpen(true);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode, nav, exploreTab, exploreSearchOpen]);

  const exploreFilterBooted = useRef(false);
  useEffect(() => {
    exploreFilterRef.current = {
      board: exploreBoard,
      tag: exploreTag,
      keyword: exploreQuery,
    };
    if (!exploreFilterBooted.current) {
      exploreFilterBooted.current = true;
      return;
    }
    refreshExplore({ quiet: true }).catch(() => {});
  }, [exploreBoard, exploreTag, exploreQuery, refreshExplore]);

  const refreshMine = useCallback(async () => {
    if (!user?.id) {
      setMineArticles([]);
      setMineHasMore(false);
      mineOffsetRef.current = 0;
      return;
    }
    mineBusyRef.current = true;
    try {
      const page = await fetchListedArticles({
        ownerId: user.id,
        offset: 0,
        limit: 30,
      });
      const list = page?.articles || (Array.isArray(page) ? page : []);
      setMineArticles(list);
      setMineHasMore(Boolean(page?.hasMore));
      mineOffsetRef.current = page?.nextOffset || list.length;
      await loadProfilesFor(list);
    } finally {
      mineBusyRef.current = false;
    }
  }, [user?.id, loadProfilesFor]);

  const loadMoreMine = useCallback(async () => {
    if (!user?.id || !mineHasMore || mineBusyRef.current) return;
    mineBusyRef.current = true;
    setMineLoadingMore(true);
    try {
      const page = await fetchListedArticles({
        ownerId: user.id,
        offset: mineOffsetRef.current,
        limit: 30,
      });
      const batch = page?.articles || [];
      setMineArticles((prev) => mergeById(prev, batch));
      setMineHasMore(Boolean(page?.hasMore));
      mineOffsetRef.current =
        page?.nextOffset || mineOffsetRef.current + 30;
      await loadProfilesFor(batch);
    } finally {
      mineBusyRef.current = false;
      setMineLoadingMore(false);
    }
  }, [user?.id, mineHasMore, loadProfilesFor]);

  const loadAuthorPage = useCallback(
    async (oid, { reset = true } = {}) => {
      const id = String(oid || "").trim();
      if (!id) return;
      if (authorBusyRef.current) return;
      if (!reset && !authorHasMore) return;
      authorBusyRef.current = true;
      if (!reset) setAuthorLoadingMore(true);
      try {
        const offset = reset ? 0 : authorOffsetRef.current;
        const page = await fetchListedArticles({
          ownerId: id,
          offset,
          limit: 30,
        });
        const batch = page?.articles || (Array.isArray(page) ? page : []);
        setAuthorArticles((prev) => {
          if (reset) return batch;
          return mergeById(prev, batch);
        });
        setAuthorHasMore(Boolean(page?.hasMore));
        authorOffsetRef.current = page?.nextOffset || offset + batch.length;
        await loadProfilesFor(batch);
      } finally {
        authorBusyRef.current = false;
        setAuthorLoadingMore(false);
      }
    },
    [authorHasMore, loadProfilesFor],
  );

  const refreshFollow = useCallback(async () => {
    if (!isLoggedIn) {
      setFollowArticles([]);
      setFollowHasMore(false);
      followOffsetRef.current = 0;
      return;
    }
    followBusyRef.current = true;
    try {
      const page = await fetchFollowingArticles({ offset: 0, limit: 30 });
      const list = page?.articles || (Array.isArray(page) ? page : []);
      setFollowArticles(list);
      setFollowHasMore(Boolean(page?.hasMore));
      followOffsetRef.current = page?.nextOffset || list.length;
      await loadProfilesFor(list);
    } finally {
      followBusyRef.current = false;
    }
  }, [isLoggedIn, loadProfilesFor]);

  const loadMoreFollow = useCallback(async () => {
    if (!followHasMore || followBusyRef.current) return;
    followBusyRef.current = true;
    setFollowLoadingMore(true);
    try {
      const page = await fetchFollowingArticles({
        offset: followOffsetRef.current,
        limit: 30,
      });
      const batch = page?.articles || [];
      setFollowArticles((prev) => mergeById(prev, batch));
      setFollowHasMore(Boolean(page?.hasMore));
      followOffsetRef.current =
        page?.nextOffset || followOffsetRef.current + 30;
      await loadProfilesFor(batch);
    } finally {
      followBusyRef.current = false;
      setFollowLoadingMore(false);
    }
  }, [followHasMore, loadProfilesFor]);

  const loadPracticeNotes = useCallback(async ({ reset = false } = {}) => {
    if (!isLoggedIn) {
      setNotes([]);
      setNotesHasMore(false);
      notesHasMoreRef.current = false;
      notesOffsetRef.current = 0;
      return;
    }
    if (notesBusyRef.current) return;
    if (!reset && !notesHasMoreRef.current) return;
    notesBusyRef.current = true;
    if (reset) setNotesLoading(true);
    else setNotesLoadingMore(true);
    try {
      const offset = reset ? 0 : notesOffsetRef.current;
      const page = await fetchMyNotes({
        kind: "practice",
        limit: 40,
        offset,
      });
      let batch = page?.notes || (Array.isArray(page) ? page : []);
      if (reset && user?.id && offset === 0) {
        const seeded = await ensureDefaultPractices(batch, user.id, {
          createNote,
          updateNote,
          deleteNote,
          fetchDismissedIds: fetchDismissedDefaultPracticeIds,
        });
        if (seeded) {
          const again = await fetchMyNotes({
            kind: "practice",
            limit: 40,
            offset: 0,
          });
          batch = again?.notes || (Array.isArray(again) ? again : []);
        }
      }
      const hasMore =
        page && typeof page === "object" && !Array.isArray(page)
          ? Boolean(page.hasMore)
          : batch.length >= 40;
      setNotes((prev) => {
        if (reset) return batch;
        const seen = new Set(prev.map((n) => n.id));
        return [...prev, ...batch.filter((n) => n?.id && !seen.has(n.id))];
      });
      notesOffsetRef.current = offset + batch.length;
      notesHasMoreRef.current = hasMore;
      setNotesHasMore(hasMore);
      // 首屏先出一页；后台继续补全，日历不缺项
      if (reset && hasMore) {
        queueMicrotask(() => {
          const pump = () => {
            if (!notesHasMoreRef.current || notesBusyRef.current) return;
            loadPracticeNotes({ reset: false }).then(() => {
              if (notesHasMoreRef.current) pump();
            });
          };
          pump();
        });
      }
    } finally {
      notesBusyRef.current = false;
      setNotesLoading(false);
      setNotesLoadingMore(false);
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
        pool: true,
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

  const loadMoreFavorites = useCallback(async () => {
    if (!favHasMore || favBusyRef.current) return;
    favBusyRef.current = true;
    setFavLoadingMore(true);
    try {
      const page = await fetchMyFavorites({
        offset: favOffsetRef.current,
        limit: 30,
      });
      const batch = page?.articles || [];
      setFavorites((prev) => mergeById(prev, batch));
      setFavHasMore(Boolean(page?.hasMore));
      favOffsetRef.current = page?.nextOffset || favOffsetRef.current + 30;
      await loadProfilesFor(batch);
    } finally {
      favBusyRef.current = false;
      setFavLoadingMore(false);
    }
  }, [favHasMore, loadProfilesFor]);

  const loadMoreNotices = useCallback(async () => {
    if (!noticesHasMore || noticesBusyRef.current) return;
    noticesBusyRef.current = true;
    setNoticesLoadingMore(true);
    try {
      const page = await fetchNotifications({
        offset: noticesOffsetRef.current,
        limit: 30,
      });
      const batch = page?.notifications || [];
      setNotices((prev) => {
        const seen = new Set(prev.map((n) => n.id));
        return [...prev, ...batch.filter((n) => n?.id && !seen.has(n.id))];
      });
      setNoticesHasMore(Boolean(page?.hasMore));
      noticesOffsetRef.current =
        page?.nextOffset || noticesOffsetRef.current + 30;
    } finally {
      noticesBusyRef.current = false;
      setNoticesLoadingMore(false);
    }
  }, [noticesHasMore]);

  const refreshHub = useCallback(async () => {
    if (!isLoggedIn) {
      setFavorites([]);
      setFavHasMore(false);
      favOffsetRef.current = 0;
      setNotes([]);
      setNotesHasMore(false);
      notesOffsetRef.current = 0;
      notesHasMoreRef.current = false;
      setThoughtNotes([]);
      setNotices([]);
      setNoticesHasMore(false);
      noticesOffsetRef.current = 0;
      setThoughtsHasMore(false);
      thoughtsOffsetRef.current = 0;
      setHubLoading(false);
      return;
    }
    setHubLoading(true);
    favBusyRef.current = true;
    noticesBusyRef.current = true;
    try {
      const [favPage, ntsPage] = await Promise.all([
        fetchMyFavorites({ offset: 0, limit: 30 }),
        fetchNotifications({ offset: 0, limit: 30 }),
      ]);
      const fav = favPage?.articles || (Array.isArray(favPage) ? favPage : []);
      const nts =
        ntsPage?.notifications || (Array.isArray(ntsPage) ? ntsPage : []);
      setFavorites(fav);
      setFavHasMore(Boolean(favPage?.hasMore));
      favOffsetRef.current = favPage?.nextOffset || fav.length;
      setNotices(nts);
      setNoticesHasMore(Boolean(ntsPage?.hasMore));
      noticesOffsetRef.current = ntsPage?.nextOffset || nts.length;
      await loadProfilesFor(fav);
      await Promise.all([
        loadPracticeNotes({ reset: true }),
        loadThoughtsPage({ reset: true }),
      ]);
    } finally {
      favBusyRef.current = false;
      noticesBusyRef.current = false;
      setHubLoading(false);
    }
  }, [isLoggedIn, loadProfilesFor, loadPracticeNotes, loadThoughtsPage]);

  useEffect(() => {
    let alive = true;
    (async () => {
      if (!bootArticle?.id && !bootArticleId) setLoading(true);
      try {
        await refreshExplore();
      } catch (e) {
        if (alive) showToast(e.message || "加载失败");
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [bootArticle?.id, bootArticleId, refreshExplore, showToast]);

  useEffect(() => {
    if (authLoading) return;
    const guest = !isLoggedIn;
    const onDeep =
      Boolean(bootArticleId) ||
      Boolean(boot?.authorId) ||
      /^\/(a|u)\//.test(pathname) ||
      /^\/(login|register|settings|about|feedback|report|notes|now|explore)/.test(
        pathname,
      );
    if (wasGuestRef.current == null) {
      wasGuestRef.current = guest;
      // 已登录打开 `/` → 当下；访客留在觉照推荐
      if (!onDeep && pathname === "/") {
        if (!guest) {
          setNav("now");
          setMode("feed");
          clearCompose();
          syncUrl({ mode: "feed", nav: "now" }, { replace: true });
        }
      }
    } else if (wasGuestRef.current !== guest) {
      wasGuestRef.current = guest;
      if (modeRef.current === "compose") {
        /* 编辑中不因登录态抖动跳走 */
      } else if (modeRef.current === "auth" && !guest) {
        setMode("feed");
        setNav("now");
        syncUrl({ mode: "feed", nav: "now" }, { replace: true });
      } else if (!onDeep) {
        setNav(guest ? "explore" : "now");
        setExploreTab("market");
        setMode("feed");
        clearCompose();
        syncUrl(
          {
            mode: "feed",
            nav: guest ? "explore" : "now",
            exploreTab: "market",
          },
          { replace: true },
        );
      }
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
      syncUrl({
        mode: "reader",
        nav: "explore",
        articleId: origin.article.id,
      });
      fetchArticleById(origin.article.id)
        .then((live) => {
          if (live) {
            setSelected(live);
            return;
          }
          setSelected(null);
          setMode("feed");
          setNav("explore");
          showToast("该文章已下架");
        })
        .catch((e) => {
          if (e?.status !== 404) return;
          setSelected(null);
          setMode("feed");
          setNav("explore");
          showToast(e.message || "该文章已下架");
        });
      return;
    }
    if (origin?.type === "author" && origin.authorId) {
      setAuthorId(origin.authorId);
      setNav("explore");
      setMode("author");
      syncUrl({ mode: "author", nav: "explore", authorId: origin.authorId });
      return;
    }
    if (origin?.type === "settings") {
      setMode("settings");
      syncUrl({ mode: "settings" });
      return;
    }
    if (origin?.type === "auth") {
      setMode("auth");
      syncUrl({ mode: "auth", authMode: "login" });
      return;
    }
    // feed / 空栈兜底：尽量尊重来源 tab；无来源时按笔记类型回列表
    if (origin?.type === "feed") {
      const nextNav = origin.nav || "explore";
      if (origin.exploreTab) setExploreTab(origin.exploreTab);
      if (origin.nowTab) setNowTab(origin.nowTab);
      if (origin.otherTab) setOtherTab(origin.otherTab);
      setNav(nextNav);
      setMode("feed");
      syncUrl({
        mode: "feed",
        nav: nextNav,
        exploreTab: origin.exploreTab,
        nowTab: origin.nowTab,
        otherTab: origin.otherTab,
      });
      return;
    }
    let nextNav = "explore";
    let nextNow = nowTab;
    let nextExplore = exploreTab;
    if (hintNote?.kind === "practice") {
      nextNav = "now";
      nextNow = hintNote?.scheduleAt ? "calendar" : "today";
      setNav("now");
      setNowTab(nextNow);
    } else if (hintNote?.kind === "insight") {
      nextNav = "explore";
      nextExplore = "mine";
      setNav("explore");
      setExploreTab("mine");
    } else if (hintNote?.kind === "thought") {
      nextNav = "notes";
      setNav("notes");
    }
    setMode("feed");
    syncUrl({
      mode: "feed",
      nav: nextNav,
      nowTab: nextNow,
      exploreTab: nextExplore,
    });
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
    if (note?.inPool) {
      clearCompose();
      setSelected(null);
      setNav("notes");
      setMode("feed");
      syncUrl({ mode: "feed", nav: "notes" });
      refreshHub().catch(() => {});
      return;
    }
    exitComposeToOrigin(note);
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
        syncUrl({
          mode: "reader",
          nav: "explore",
          articleId: live.id,
        });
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
    syncUrl({ mode: "feed", nav: "explore", exploreTab, articleId: "" });
  }

  function openAuthor(ownerId) {
    const oid = String(ownerId || "").trim();
    if (!oid) return;
    leaveComposeThen(async () => {
      setAuthorId(oid);
      setNav("explore");
      setMode("author");
      setAuthorArticles([]);
      setAuthorHasMore(false);
      authorOffsetRef.current = 0;
      syncUrl({ mode: "author", nav: "explore", authorId: oid });
      try {
        const map = await fetchProfiles([oid]).catch(() => ({}));
        setProfiles((prev) => ({ ...prev, ...map }));
        await loadAuthorPage(oid, { reset: true });
      } catch (e) {
        showToast(e.message || "加载失败");
      }
    });
  }

  /** 进入登录 / 账号设置前记下来源，返回箭头据此回去 */
  function rememberBackFrom() {
    if (mode !== "auth" && mode !== "settings") backFromRef.current = mode;
  }

  function needLogin(msg = "请先登录") {
    leaveComposeThen(() => {
      rememberBackFrom();
      setMode("auth");
      setAuthEntry((e) => ({ mode: "login", tick: e.tick + 1 }));
      syncUrl({ mode: "auth", authMode: "login" });
      showToast(msg);
    });
  }

  /** 侧栏「登录」/「注册」：每次点击都把面板重置到对应 Tab */
  function openAuth(tab = "login") {
    leaveComposeThen(() => {
      rememberBackFrom();
      const authMode = tab === "register" ? "register" : "login";
      setAuthEntry((e) => ({
        mode: authMode,
        tick: e.tick + 1,
      }));
      setMode("auth");
      setSideOpen(false);
      syncUrl({ mode: "auth", authMode });
    });
  }

  function openAccountSettings() {
    leaveComposeThen(() => {
      rememberBackFrom();
      setSideOpen(false);
      if (!isLoggedIn) {
        setMode("auth");
        syncUrl({ mode: "auth", authMode: "login" });
        return;
      }
      setMode("settings");
      syncUrl({ mode: "settings" });
    });
  }

  /** 内容区顶部返回箭头 */
  function goBack() {
    if (mode === "compose") {
      leaveComposeThen(() => exitComposeToOrigin());
      return;
    }
    if (mode === "author") {
      if (selected) {
        setMode("reader");
        syncUrl({
          mode: "reader",
          nav: "explore",
          articleId: selected.id,
        });
      } else {
        setMode("feed");
        syncUrl({ mode: "feed", nav: "explore", exploreTab });
      }
      return;
    }
    if (mode === "reader") {
      closeReader();
      return;
    }
    if (mode === "auth" || mode === "settings") {
      const from = backFromRef.current;
      if (from === "reader" && selected) {
        setMode("reader");
        syncUrl({
          mode: "reader",
          nav: "explore",
          articleId: selected.id,
        });
      } else if (from === "author" && authorId) {
        setMode("author");
        syncUrl({ mode: "author", nav: "explore", authorId });
      } else {
        // 来源是编辑页时不回编辑态：草稿已按离开处理
        if (from === "compose") clearCompose();
        setMode("feed");
        syncUrl({ mode: "feed", nav, nowTab, exploreTab, otherTab });
      }
    }
  }

  const canGoBack =
    mode === "compose" ||
    mode === "reader" ||
    mode === "author" ||
    mode === "auth" ||
    mode === "settings";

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
      setSideOpen(false);
      openCreateMenu();
      return;
    }
    const go = () => {
      // 窄屏抽屉：选完菜单即收回
      setSideOpen(false);
      if (id === "other") {
        setNav("other");
        setOtherTab("support");
        setMode("feed");
        clearCompose();
        syncUrl({ mode: "feed", nav: "other", otherTab: "support" });
        return;
      }
      if (id === "notes") {
        setNav("notes");
        clearCompose();
        setMode("feed");
        syncUrl({ mode: "feed", nav: "notes" });
        refreshHub().catch(() => {});
        return;
      }
      if (id === "now") {
        setNav("now");
        clearCompose();
        setMode("feed");
        syncUrl({ mode: "feed", nav: "now", nowTab });
        if (isLoggedIn) refreshHub().catch(() => {});
        return;
      }
      if (id === "explore") {
        setNav("explore");
        clearCompose();
        setMode("feed");
        setExploreTab("market");
        syncUrl({ mode: "feed", nav: "explore", exploreTab: "market" });
        return;
      }
      setNav(id);
      setMode("feed");
      syncUrl({ mode: "feed", nav: id });
    };
    if (mode === "compose") leaveComposeThen(go);
    else go();
  }

  function openExploreTab(tabId) {
    leaveComposeThen(() => {
      const needsAuth = tabId !== "market";
      if (needsAuth && !isLoggedIn) return needLogin();
      setNav("explore");
      setExploreTab(tabId);
      setMode("feed");
      setSelected(null);
      setHighlightCommentId("");
      setSideOpen(false);
      syncUrl({ mode: "feed", nav: "explore", exploreTab: tabId });
      if (tabId === "follow") refreshFollow().catch(() => {});
      if (tabId === "fav" || tabId === "inbox") refreshHub().catch(() => {});
      if (tabId === "reads") refreshReads();
      if (tabId === "mine") refreshMine().catch(() => {});
    });
  }

  function openExploreSearch() {
    if (exploreTab !== "market") openExploreTab("market");
    setExploreSearchOpen(true);
  }

  function openInsightCompose() {
    if (!isLoggedIn) return needLogin();
    setSideOpen(false);
    openCompose(null, { kind: "insight" });
  }

  function openPracticeCompose() {
    if (!isLoggedIn) return needLogin();
    setSideOpen(false);
    openCompose(null, { kind: "practice" });
  }

  function openThoughtCompose() {
    if (!isLoggedIn) return needLogin();
    setSideOpen(false);
    openCompose(null, { kind: "thought" });
  }

  const showPageTabs =
    mode === "feed" &&
    (nav === "now" ||
      nav === "explore" ||
      (nav === "other" && otherTab !== "report"));

  const pageTabs =
    nav === "now" ? NOW_TABS : nav === "explore" ? EXPLORE_TABS : OTHER_TABS;

  const activePageTab =
    nav === "now" ? nowTab : nav === "explore" ? exploreTab : otherTab;

  function selectPageTab(tabId) {
    if (nav === "now") {
      setNowTab(tabId);
      setMode("feed");
      setSideOpen(false);
      syncUrl({ mode: "feed", nav: "now", nowTab: tabId });
      return;
    }
    if (nav === "explore") {
      openExploreTab(tabId);
      return;
    }
    leaveComposeThen(() => {
      setOtherTab(tabId);
      setMode("feed");
      setNav("other");
      setSideOpen(false);
      syncUrl({ mode: "feed", nav: "other", otherTab: tabId });
    });
  }

  const shellClass = [
    "shell",
    narrow ? "is-narrow" : "",
    narrow && sideOpen ? "side-open" : "",
    !narrow && sideCollapsed ? "side-collapsed" : "",
  ]
    .filter(Boolean)
    .join(" ");

  /** 登录 / 账号设置时，高亮落在侧栏对应入口而不是一级菜单 */
  const inAccountArea = mode === "auth" || mode === "settings";
  const sideExpanded = narrow ? sideOpen : !sideCollapsed;
  const userDisplayName =
    profile?.displayName || profile?.nickname || user?.email || "用户";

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
    if (mode === "auth") return authEntry.mode === "register" ? "注册" : "登录";
    if (mode === "settings") return "账号设置";
    if (nav === "other" && otherTab === "report") return "投诉举报";
    if (mode === "reader" && selected)
      return displayTitle(selected.title, selected.body);
    if (mode === "author") return profiles[authorId]?.displayName || "作者";
    // 有二级 Tab 时标题固定为一级名（与 App AppBar 一致）
    if (mode === "feed" && (nav === "now" || nav === "explore" || nav === "other")) {
      return NAV_LABELS[nav] || "醍醐";
    }
    if (nav === "notes") return "念池";
    return NAV_LABELS[nav] || "醍醐";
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
          hasMore={readsHasMore}
          loadingMore={readsLoadingMore}
          onLoadMore={loadMoreReads}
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
          hasMore={favHasMore}
          loadingMore={favLoadingMore}
          onLoadMore={loadMoreFavorites}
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
          hasMore={followHasMore}
          loadingMore={followLoadingMore}
          onLoadMore={loadMoreFollow}
        />
      );
    }
    if (exploreTab === "inbox") {
      return (
        <div className="explore-column hub-main-list">
          {notices.length === 0 && !noticesLoadingMore ? (
            <div className="empty">暂无留言或回复</div>
          ) : (
            <>
              {notices.map((n) => {
                const actorId = n.actor?.id || "";
                const isFollow = n.kind === "follow";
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
                      onClick={() => {
                        // 留意：整条进对方主页
                        if (isFollow) {
                          if (actorId) openAuthor(actorId);
                          return;
                        }
                        if (!n.noteId) return;
                        // openArticle 按 id 拉详情，章节也能打开；不存在时由它提示
                        openArticle(
                          { id: n.noteId },
                          { highlightCommentId: n.commentId || "" },
                        );
                      }}
                    >
                      <div className="row-top">
                        <span className="label">
                          {n.actor?.displayName || "有人"}
                        </span>
                        <span className="action">
                          {formatWhen(n.createdAt)}
                        </span>
                      </div>
                      <div className="summary">
                        {n.kind === "follow"
                          ? "留意了你"
                          : n.kind === "recommend"
                            ? "推荐了你的文章"
                            : n.kind === "comment_recommend"
                              ? "推荐了你的留言"
                              : n.kind === "comment_removed"
                                ? n.body || "作者删除了你的留言"
                                : n.kind === "reply"
                                  ? "回书了你"
                                  : n.kind === "comment"
                                    ? "给你的文章留了言"
                                    : n.body || n.kind}
                        {n.noteTitle ? ` · ${n.noteTitle}` : ""}
                        {n.commentDeleted &&
                        (n.kind === "comment" ||
                          n.kind === "reply" ||
                          n.kind === "comment_recommend")
                          ? "：该留言已删除"
                          : n.body &&
                              (n.kind === "comment" ||
                                n.kind === "reply" ||
                                n.kind === "comment_recommend")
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
              })}
              {noticesHasMore || noticesLoadingMore ? (
                <InboxLoadMore
                  loading={noticesLoadingMore}
                  onLoadMore={loadMoreNotices}
                />
              ) : null}
            </>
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
            emptyText="还没有文章，点左侧「分享文章」写一篇"
            wrapColumn={false}
            hasMore={mineHasMore}
            loadingMore={mineLoadingMore}
            onLoadMore={loadMoreMine}
          />
        </div>
      );
    }
    const keyword = exploreQuery.trim();
    const boardName =
      articleBoards.find((b) => b.id === exploreBoard)?.name || "";
    const emptyText = keyword
      ? `没有找到与「${keyword}」相关的文章，换个词试试`
      : exploreTag
        ? `「${exploreTag}」标签下暂无文章`
        : boardName
          ? `「${boardName}」暂无文章`
          : "暂无推荐文章";
    return (
      <div className="explore-column">
        <ExploreFilterBar
          boards={articleBoards}
          board={exploreBoard}
          onBoard={(id) => {
            setExploreBoard(id);
            setExploreTag("");
          }}
          tags={boardTags[exploreBoard] || []}
          tag={exploreTag}
          onTag={setExploreTag}
          searchOpen={exploreSearchOpen}
          onCloseSearch={() => {
            setExploreSearchOpen(false);
            setExploreQuery("");
          }}
          query={exploreQuery}
          onQuery={setExploreQuery}
          hotTags={boardTags[""] || []}
          onOpenArticle={(it) => openArticle({ id: it.id })}
          onPickBoard={(id) => {
            setExploreSearchOpen(false);
            setExploreQuery("");
            setExploreBoard(id);
            setExploreTag("");
          }}
          onPickTag={(name) => {
            const inBoard = (boardTags[exploreBoard] || []).some(
              (t) => t.name === name,
            );
            setExploreSearchOpen(false);
            setExploreQuery("");
            if (!inBoard) setExploreBoard("");
            setExploreTag(name);
          }}
        />
        {exploreSearchOpen && !keyword ? null : exploreFiltering ? (
          <div className="panel-loading">加载中…</div>
        ) : (
          <ArticleFeed
            articles={articles}
            profiles={profiles}
            selectedId={selected?.id}
            onSelect={openArticle}
            emptyText={emptyText}
            wrapColumn={false}
            hasMore={articlesHasMore}
            loadingMore={articlesLoadingMore}
            onLoadMore={loadMoreExplore}
            highlight={keyword}
          />
        )}
      </div>
    );
  }

  return (
    <div className={shellClass}>
      <button
        type="button"
        className="side-backdrop"
        aria-label="收起导航"
        tabIndex={narrow && sideOpen ? 0 : -1}
        onClick={() => setSideOpen(false)}
      />

      <div className="shell-body">
      <aside className="side" aria-hidden={sideExpanded ? undefined : true}>
        <div className="side-inner">
          <a href="/" className="side-brand" title="醍醐">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/app_icon.png" alt="" className="side-brand-logo" />
            <span className="side-brand-name">醍醐</span>
          </a>

          <nav className="side-nav" aria-label="主导航">
            {NAV.map(({ id, label, Icon, create }) => {
              const active = !create && !inAccountArea && nav === id;
              return (
                <button
                  key={id}
                  type="button"
                  className={`side-nav-btn${create ? " side-nav-create" : ""}${
                    active ? " active" : ""
                  }`}
                  aria-current={active ? "page" : undefined}
                  onClick={() => goNav(id)}
                >
                  <Icon filled={active} />
                  <span className="side-nav-label">{label}</span>
                </button>
              );
            })}
          </nav>

          <nav className="side-nav side-nav-account" aria-label="账号与其他">
            {isLoggedIn ? (
              <button
                type="button"
                className={`side-nav-btn side-nav-user${
                  mode === "settings" ? " active" : ""
                }`}
                title="账号设置"
                aria-current={mode === "settings" ? "page" : undefined}
                onClick={openAccountSettings}
              >
                <UserAvatar profile={profile} size="sm" />
                <span className="side-nav-label">{userDisplayName}</span>
              </button>
            ) : (
              <>
                <button
                  type="button"
                  className={`side-nav-btn${
                    mode === "auth" && authEntry.mode === "login"
                      ? " active"
                      : ""
                  }`}
                  onClick={() => openAuth("login")}
                >
                  <IconLogin />
                  <span className="side-nav-label">登录</span>
                </button>
                <button
                  type="button"
                  className={`side-nav-btn${
                    mode === "auth" && authEntry.mode === "register"
                      ? " active"
                      : ""
                  }`}
                  onClick={() => openAuth("register")}
                >
                  <IconRegister />
                  <span className="side-nav-label">注册</span>
                </button>
              </>
            )}
            <a
              className="side-nav-btn"
              href="/download"
              title={appDownloadHint() || "下载醍醐 App"}
            >
              <IconDownload />
              <span className="side-nav-label">APP</span>
            </a>
            <button
              type="button"
              className={`side-nav-btn${
                !inAccountArea && nav === "other" ? " active" : ""
              }`}
              aria-current={
                !inAccountArea && nav === "other" ? "page" : undefined
              }
              onClick={() => goNav("other")}
            >
              <IconMore />
              <span className="side-nav-label">其他</span>
            </button>
          </nav>

          <div className="side-section side-section-spacer" aria-hidden />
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
                    syncUrl({ mode: "feed", nav: "other", otherTab: "report" });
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
                    syncUrl({ mode: "feed", nav: "other", otherTab: "about" });
                  });
                }}
              >
                关于我们
              </button>
            </div>
            <div className="side-copyright">© {new Date().getFullYear()} tihu</div>
            <a
              className="side-beian"
              href="https://beian.miit.gov.cn/"
              target="_blank"
              rel="noreferrer noopener"
            >
              赣ICP备2026014289号-2
            </a>
          </div>
        </div>
      </aside>

      <main className="main">
        {mode === "reader" ? null : (
          <div className={`main-head${mode === "compose" ? " compose-head" : ""}`}>
            <div className="main-head-left">
              <button
                type="button"
                className="head-icon-btn"
                title={sideExpanded ? "收起导航" : "展开导航"}
                aria-label={sideExpanded ? "收起导航" : "展开导航"}
                aria-expanded={sideExpanded}
                onClick={toggleSide}
              >
                <IconSideToggle />
              </button>
              {canGoBack ? (
                <button
                  type="button"
                  className="head-icon-btn"
                  title="返回"
                  aria-label="返回"
                  onClick={goBack}
                >
                  <IconBack />
                </button>
              ) : null}
              {mode === "compose" ? null : <h2>{mainTitle}</h2>}
            </div>
            <div
              className={mode === "compose" ? "compose-head-actions" : undefined}
              id={mode === "compose" ? "compose-head-actions" : undefined}
              style={{ display: "flex", gap: 8, alignItems: "center" }}
            >
              {mode === "feed" && nav === "now" ? (
                <button
                  type="button"
                  className="btn ghost icon-btn"
                  title="添加践行"
                  aria-label="添加践行"
                  onClick={openPracticeCompose}
                >
                  <IconPlus />
                </button>
              ) : null}
              {mode === "feed" && nav === "explore" && !exploreSearchOpen ? (
                <button
                  type="button"
                  className="btn ghost icon-btn"
                  title="搜索文章（/）"
                  aria-label="搜索文章"
                  onClick={openExploreSearch}
                >
                  <IconSearch />
                </button>
              ) : null}
              {mode === "feed" && nav === "explore" ? (
                <button
                  type="button"
                  className="btn ghost icon-btn"
                  title="分享文章"
                  aria-label="分享文章"
                  onClick={openInsightCompose}
                >
                  <IconPlus />
                </button>
              ) : null}
              {mode === "feed" && nav === "notes" ? (
                <button
                  type="button"
                  className="btn ghost icon-btn"
                  title="新念头"
                  aria-label="新念头"
                  onClick={openThoughtCompose}
                >
                  <IconPlus />
                </button>
              ) : null}
            </div>
          </div>
        )}
        {showPageTabs ? (
          <div className="page-tabs" role="tablist" aria-label="二级菜单">
            {pageTabs.map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={activePageTab === t.id}
                className={`page-tab${activePageTab === t.id ? " active" : ""}`}
                onClick={() => selectPageTab(t.id)}
              >
                {t.label}
              </button>
            ))}
          </div>
        ) : null}
        <div
          className={`main-body${
            mode === "compose" ||
            mode === "reader" ||
            (nav === "now" && mode === "feed" && nowTab === "calendar")
              ? " main-body-flush"
              : ""
          }${mode === "reader" ? " main-body-reader" : ""}`}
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
                // 文章标题必填：念头常无标题时用正文首行预填
                if (!title && target === "insight") {
                  title = suggestNoteTitle({
                    title: "",
                    body,
                    format,
                    fallback: "文章",
                  });
                }
                const seed = {
                  title,
                  body,
                  format,
                  kind: target,
                  coverUrl: String(draft?.coverUrl || "").trim(),
                  coverFile: draft?.coverFile || null,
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
                  showToast("请先保存文章，再添加章节");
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
                if (note?.id && note?.kind === "insight" && !note?.inPool) {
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
                if (note?.id && note?.inPool) {
                  const drop = (list) => list.filter((a) => a.id !== note.id);
                  setMineArticles(drop);
                  setArticles(drop);
                  setSelected((cur) => (cur?.id === note.id ? null : cur));
                } else if (note?.id) {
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
            />
          ) : mode === "auth" ? (
            <AuthPanel
              key={authEntry.tick}
              initialMode={authEntry.mode}
              onModeChange={(m) => {
                setAuthEntry((e) => (e.mode === m ? e : { ...e, mode: m }));
                syncUrl({ mode: "auth", authMode: m });
              }}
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
              onToggleSide={toggleSide}
              onBack={goBack}
              sideExpanded={sideExpanded}
              onEdit={async () => {
                if (!selected) return;
                let full = null;
                try {
                  full = await fetchMyNote(selected.id);
                } catch (_) {}
                openCompose(
                  full || {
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
                    parentUuid: full?.parentUuid || selected.parentUuid || null,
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
                  syncUrl({ mode: "feed", nav: "other", otherTab: "report" });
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
                hasMore={authorHasMore}
                loadingMore={authorLoadingMore}
                onLoadMore={() => loadAuthorPage(authorId, { reset: false })}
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
                hasMore={notesHasMore}
                loadingMore={notesLoadingMore}
                onLoadMore={() => loadPracticeNotes({ reset: false })}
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
              <strong>文章</strong>
              <span className="sub">分享文章</span>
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
            <h3 id="leave-dialog-title">
              {composeGuardRef.current?.leaveKind?.() === "update"
                ? "有内容更改"
                : "内容可能丢失"}
            </h3>
            <p style={{ whiteSpace: "pre-line" }}>
              {composeGuardRef.current?.leaveKind?.() === "update"
                ? "有内容更改，是否更新改动？"
                : "离开当前编辑可能丢失\n是否暂存到念池？"}
            </p>
            <div className="leave-dialog-actions">
              <button
                type="button"
                className="btn"
                disabled={leaveBusy}
                onClick={async () => {
                  setLeaveBusy(true);
                  try {
                    if (composeGuardRef.current?.leaveKind?.() === "update") {
                      await composeGuardRef.current?.save?.();
                    } else {
                      await composeGuardRef.current?.stash?.();
                    }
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
                {leaveBusy
                  ? "处理中…"
                  : composeGuardRef.current?.leaveKind?.() === "update"
                    ? "更新"
                    : "暂存"}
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

function InboxLoadMore({ loading, onLoadMore }) {
  const ref = useRef(null);
  useEffect(() => {
    if (!onLoadMore) return undefined;
    const el = ref.current;
    if (!el) return undefined;
    const root = el.closest(".main-body") || null;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) onLoadMore();
      },
      { root, rootMargin: "120px", threshold: 0 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [onLoadMore, loading]);
  return (
    <div className="hub-load-more" ref={ref}>
      {loading ? "加载更多…" : "下滑加载更多"}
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
