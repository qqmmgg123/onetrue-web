"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  addComment,
  deleteNote,
  fetchProfiles,
  fetchSocialStatus,
  incrementArticleView,
  listComments,
  toggleFavorite,
  toggleFollow,
  toggleRecommend,
  upsertMyRead,
} from "../lib/api";
import { displayTitle, formatWhen } from "../lib/format";
import {
  classicBody,
  classicTitle,
  hasClassicOriginal,
  isHant,
} from "../lib/han-script";
import { coverDisplayUrl, mediaDisplayUrl } from "../lib/media-url";
import { upsertArticleReadLocal } from "../lib/recent-reads";
import { authorPath } from "../lib/shell-routes";
import { appDownloadHint, articleSharePath } from "../lib/site";
import { useAuth } from "./AuthProvider";
import AppConfirmDialog from "./AppConfirmDialog";
import CommentThread from "./CommentThread";
import CopyPractice from "./CopyPractice";
import {
  IconBack,
  IconComment,
  IconCopyWrite,
  IconEye,
  IconHeart,
  IconMoreVert,
  IconPinyin,
  IconShare,
  IconSideToggle,
  IconStar,
} from "./icons";
import { openImageViewer } from "./ImageViewer";
import QuillBodyView from "./QuillBodyView";
import ReadAloudButton from "./ReadAloudButton";
import UserAvatar from "./UserAvatar";

const recentViewBump = new Map();

export default function ArticleReader({
  article,
  highlightCommentId = "",
  onNeedLogin,
  onOpenAuthor,
  onOpenArticle,
  onEdit,
  onDeleted,
  onReadRecorded,
  onReport,
  onToggleSide,
  onBack,
  sideExpanded = true,
  toast,
}) {
  const { user, profile, isLoggedIn } = useAuth();
  const [author, setAuthor] = useState(null);
  const [comments, setComments] = useState([]);
  const [commentsHasMore, setCommentsHasMore] = useState(false);
  const [commentsNextOffset, setCommentsNextOffset] = useState(0);
  const [commentsRootTotal, setCommentsRootTotal] = useState(0);
  const [commentsLoadingMore, setCommentsLoadingMore] = useState(false);
  const [recommended, setRecommended] = useState(false);
  const [favorited, setFavorited] = useState(false);
  const [following, setFollowing] = useState(false);
  const [recCount, setRecCount] = useState(article?.recommendCount || 0);
  const [viewCount, setViewCount] = useState(article?.viewCount || 0);
  const [commentText, setCommentText] = useState("");
  const [replyTo, setReplyTo] = useState(null);
  const [composerOpen, setComposerOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [tocOpen, setTocOpen] = useState(false);
  const [showPinyin, setShowPinyin] = useState(false);
  const [copyMode, setCopyMode] = useState(false);
  const [hant, setHant] = useState(false);
  const [deleteAsk, setDeleteAsk] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const inputRef = useRef(null);
  const commentRefs = useRef({});
  const commentsAnchorRef = useRef(null);
  const moreRef = useRef(null);
  const commentsLoadingRef = useRef(false);

  const chapters = Array.isArray(article?.chapters) ? article.chapters : [];
  const hasChapters = chapters.length > 0;
  const isChapter = Boolean(article?.parentUuid);
  const chapterIndex = article?.chapterIndex || null;
  const chapterTotal = article?.chapterTotal || chapters.length || 0;

  useEffect(() => {
    setHant(isHant());
  }, [article?.id]);

  useEffect(() => {
    const orig = hasClassicOriginal(article, hant);
    if (!orig) {
      delete document.documentElement.dataset.hansTitle;
      return undefined;
    }
    const shown = displayTitle(
      classicTitle(article, hant),
      classicBody(article, hant),
    );
    document.title = `${shown} · 醍醐`;
    document.documentElement.dataset.hansTitle = "1";
    return () => {
      delete document.documentElement.dataset.hansTitle;
    };
  }, [article, hant]);

  useEffect(() => {
    if (!article?.id) return;
    let alive = true;
    (async () => {
      try {
        const profiles = await fetchProfiles([article.ownerId]);
        if (alive) setAuthor(profiles[article.ownerId] || null);
        const page = await listComments(article.id, {
          offset: 0,
          limit: 20,
          highlightId: highlightCommentId || "",
        });
        if (alive) {
          setComments(page.comments || []);
          setCommentsHasMore(Boolean(page.hasMore));
          setCommentsNextOffset(page.nextOffset || 20);
          setCommentsRootTotal(page.rootTotal || 0);
        }
        if (isLoggedIn) {
          const st = await fetchSocialStatus({
            noteId: article.id,
            ownerId: article.ownerId,
          });
          if (alive) {
            setRecommended(Boolean(st?.recommended));
            setFavorited(Boolean(st?.favorited));
            setFollowing(Boolean(st?.following));
          }
        } else if (alive) {
          setRecommended(false);
          setFavorited(false);
          setFollowing(false);
        }
      } catch (e) {
        toast?.(e.message || "加载失败");
      }
    })();
    setRecCount(article.recommendCount || 0);
    setViewCount(article.viewCount || 0);
    setReplyTo(null);
    setCommentText("");
    setComposerOpen(false);
    setCopyMode(false);
    setMoreOpen(false);
    setTocOpen(false);
    setCommentsHasMore(false);
    setCommentsNextOffset(0);
    setCommentsRootTotal(0);

    try {
      const uid = isLoggedIn ? user?.id || "" : "";
      if (uid) {
        upsertArticleReadLocal(article, uid);
        onReadRecorded?.();
        upsertMyRead(article).catch(() => {});
      }
    } catch (_) {}
    const last = recentViewBump.get(article.id) || 0;
    if (Date.now() - last > 4000) {
      recentViewBump.set(article.id, Date.now());
      incrementArticleView(article.id)
        .then((r) => {
          if (!alive || r?.skipped || r?.viewCount == null) return;
          setViewCount(r.viewCount);
        })
        .catch(() => {});
    }

    return () => {
      alive = false;
    };
  }, [article?.id, article?.ownerId, isLoggedIn, user?.id, highlightCommentId]);

  const loadMoreComments = useCallback(async () => {
    if (!article?.id || !commentsHasMore || commentsLoadingRef.current) return;
    commentsLoadingRef.current = true;
    setCommentsLoadingMore(true);
    try {
      const page = await listComments(article.id, {
        offset: commentsNextOffset,
        limit: 20,
      });
      setComments((prev) => {
        const seen = new Set((prev || []).map((c) => c.id));
        const merged = [...(prev || [])];
        for (const c of page.comments || []) {
          if (!seen.has(c.id)) {
            seen.add(c.id);
            merged.push(c);
          }
        }
        return merged;
      });
      setCommentsHasMore(Boolean(page.hasMore));
      setCommentsNextOffset(page.nextOffset || commentsNextOffset + 20);
      if (page.rootTotal) setCommentsRootTotal(page.rootTotal);
    } catch (e) {
      toast?.(e.message || "加载留言失败");
    } finally {
      commentsLoadingRef.current = false;
      setCommentsLoadingMore(false);
    }
  }, [
    article?.id,
    commentsHasMore,
    commentsNextOffset,
    toast,
  ]);

  useEffect(() => {
    const hid = String(highlightCommentId || "").trim();
    if (!hid || !comments.length) return;
    const t = window.setTimeout(() => {
      const el = commentRefs.current[hid];
      if (el?.scrollIntoView) {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    }, 80);
    return () => window.clearTimeout(t);
  }, [highlightCommentId, comments, article?.id]);

  useEffect(() => {
    if (!moreOpen) return undefined;
    const onDoc = (e) => {
      if (moreRef.current && !moreRef.current.contains(e.target)) {
        setMoreOpen(false);
      }
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [moreOpen]);

  useEffect(() => {
    if (!composerOpen) return;
    const t = window.setTimeout(() => inputRef.current?.focus(), 40);
    return () => window.clearTimeout(t);
  }, [composerOpen, replyTo]);

  if (!article) {
    return <div className="empty">选择一篇文章开始阅读</div>;
  }

  const original = hasClassicOriginal(article, hant);
  const body = classicBody(article, hant);
  const title = displayTitle(classicTitle(article, hant), body);
  const isMine = user?.id && user.id === article.ownerId;
  const showMoreMenu = Boolean(isMine || onReport);

  function goChapter(id) {
    if (!id || !onOpenArticle) return;
    onOpenArticle({ id });
  }

  function chapterHref(id) {
    return id ? articleSharePath(id) : undefined;
  }

  function onChapterClick(e, id) {
    if (!id) return;
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
      return;
    }
    e.preventDefault();
    goChapter(id);
  }

  async function guard(fn) {
    if (!isLoggedIn) {
      onNeedLogin?.();
      return;
    }
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      toast?.(e.message || "操作失败");
    } finally {
      setBusy(false);
    }
  }

  function openComposer(reply = null) {
    if (!isLoggedIn) {
      onNeedLogin?.();
      return;
    }
    if (reply) {
      // 两级扁平：回复挂在根留言下；点回复时仍 @ 被回的人
      const rootId = reply.parentId || reply.id;
      setReplyTo({
        id: rootId,
        authorId: reply.authorId,
        authorNickname: reply.authorNickname || "用户",
      });
    } else {
      setReplyTo(null);
    }
    setComposerOpen(true);
  }

  function closeComposer() {
    setComposerOpen(false);
    setReplyTo(null);
    setCommentText("");
  }

  async function submitComment() {
    const body = commentText.trim();
    if (!body) return;
    await guard(async () => {
      const c = await addComment({
        noteId: article.id,
        body,
        noteOwnerId: article.ownerId,
        parentId: replyTo?.id || undefined,
        replyToUserId: replyTo?.authorId || undefined,
      });
      if (c && replyTo && !c.replyToNickname) {
        c.replyToNickname = replyTo.authorNickname;
      }
      setComments((prev) => [...prev, c]);
      if (!replyTo) {
        setCommentsRootTotal((n) => (n > 0 ? n + 1 : 1));
      }
      toast?.(replyTo ? "回复已发送" : "留言已发送");
      closeComposer();
      window.setTimeout(() => {
        commentsAnchorRef.current?.scrollIntoView({
          behavior: "smooth",
          block: "start",
        });
      }, 80);
    });
  }

  const cover = isChapter
    ? ""
    : String(article.coverUrl || article.coverThumbUrl || "").trim();

  const dockInner = "reader-dock-inner";

  return (
    <>
      <div className="reader-page">
        <header className="reader-chrome-top">
          <div className={dockInner}>
            <div className="reader-top-row">
              <div className="reader-top-left">
                {onToggleSide ? (
                  <button
                    type="button"
                    className="head-icon-btn"
                    title={sideExpanded ? "收起导航" : "展开导航"}
                    aria-label={sideExpanded ? "收起导航" : "展开导航"}
                    aria-expanded={sideExpanded}
                    onClick={onToggleSide}
                  >
                    <IconSideToggle />
                  </button>
                ) : null}
                {onBack ? (
                  <button
                    type="button"
                    className="head-icon-btn"
                    title="返回"
                    aria-label="返回"
                    onClick={onBack}
                  >
                    <IconBack />
                  </button>
                ) : null}
              </div>
              <div className="reader-top-right">
                <button
                  type="button"
                  className={`head-icon-btn${showPinyin ? " on" : ""}`}
                  title={showPinyin ? "关闭注音" : "注音"}
                  aria-label={showPinyin ? "关闭注音" : "注音"}
                  aria-pressed={showPinyin}
                  onClick={() => setShowPinyin((v) => !v)}
                >
                  <IconPinyin />
                </button>
                <ReadAloudButton
                  title={title}
                  body={body}
                  format={article.format}
                  iconOnly
                  className="head-icon-btn"
                />
                <button
                  type="button"
                  className={`head-icon-btn${copyMode ? " on" : ""}`}
                  title={copyMode ? "退出抄写" : "抄写"}
                  aria-label={copyMode ? "退出抄写" : "抄写"}
                  aria-pressed={copyMode}
                  onClick={() => setCopyMode((v) => !v)}
                >
                  <IconCopyWrite />
                </button>
                {showMoreMenu ? (
                  <div className="reader-more" ref={moreRef}>
                    <button
                      type="button"
                      className="head-icon-btn"
                      title="更多"
                      aria-label="更多"
                      aria-expanded={moreOpen}
                      onClick={() => setMoreOpen((v) => !v)}
                    >
                      <IconMoreVert />
                    </button>
                    {moreOpen ? (
                      <div className="reader-more-menu" role="menu">
                        {isMine && onEdit ? (
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setMoreOpen(false);
                              onEdit();
                            }}
                          >
                            编辑
                          </button>
                        ) : null}
                        {isMine ? (
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setMoreOpen(false);
                              setDeleteAsk(true);
                            }}
                          >
                            删除
                          </button>
                        ) : null}
                        {!isMine && onReport ? (
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              setMoreOpen(false);
                              const url = `${window.location.origin}${articleSharePath(article.id)}`;
                              onReport(url);
                            }}
                          >
                            举报
                          </button>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </div>
            </div>
          </div>
          <div className="reader-chrome-rule" aria-hidden />
          <div className={dockInner}>
            <div className="reader-author-row">
              {article.ownerId ? (
                <a
                  className="reader-author-hit"
                  href={authorPath(article.ownerId)}
                  onClick={(e) => {
                    if (
                      e.metaKey ||
                      e.ctrlKey ||
                      e.shiftKey ||
                      e.altKey ||
                      e.button !== 0
                    ) {
                      return;
                    }
                    e.preventDefault();
                    onOpenAuthor?.(article.ownerId);
                  }}
                >
                  <UserAvatar profile={author} size="sm" />
                  <div className="reader-author-text">
                    <span className="name">
                      {author?.displayName || "作者"}
                    </span>
                    <span className="when">{formatWhen(article.listedAt)}</span>
                  </div>
                </a>
              ) : (
                <div className="reader-author-hit">
                  <UserAvatar profile={author} size="sm" />
                  <div className="reader-author-text">
                    <span className="name">作者</span>
                  </div>
                </div>
              )}
              {!isMine && article.ownerId ? (
                <button
                  type="button"
                  className={`btn ghost reader-follow-btn${following ? " on" : ""}`}
                  disabled={busy}
                  onClick={() =>
                    guard(async () => {
                      const next = await toggleFollow(article.ownerId);
                      setFollowing(next);
                      toast?.(next ? "已留意" : "已取消留意");
                    })
                  }
                >
                  {following ? "已留意" : "留意"}
                </button>
              ) : null}
            </div>
          </div>
        </header>

        <div className="reader-scroll">
          <article className="reader">
            {cover ? (
              <div className="reader-cover">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={coverDisplayUrl(cover)}
                  alt=""
                  className="zoomable-img"
                  onClick={() =>
                    openImageViewer(
                      String(article.coverUrl || "").trim() || cover,
                    )
                  }
                  onError={(e) => {
                    const thumb = String(article.coverThumbUrl || "").trim();
                    const full = String(article.coverUrl || "").trim();
                    const alt =
                      full && cover !== full
                        ? full
                        : thumb && cover !== thumb
                          ? thumb
                          : "";
                    if (alt && e.currentTarget.src !== coverDisplayUrl(alt)) {
                      e.currentTarget.onerror = null;
                      e.currentTarget.src =
                        coverDisplayUrl(alt) || mediaDisplayUrl(alt);
                      return;
                    }
                    e.currentTarget.closest(".reader-cover")?.remove();
                  }}
                />
              </div>
            ) : null}
            {showPinyin ? (
              <span
                key={original ? "orig" : "simp"}
                data-hans={original ? "" : undefined}
              >
                <PinyinTitle title={title} />
              </span>
            ) : (
              <h1
                key={original ? "orig" : "simp"}
                className="reader-title"
                data-hans={original ? "" : undefined}
              >
                {title}
              </h1>
            )}

            <div className="reader-body">
              {copyMode ? (
                <div data-hans={original ? "" : undefined}>
                  <CopyPractice
                    body={body}
                    format={article.format}
                    showPinyin={showPinyin}
                    onExit={() => setCopyMode(false)}
                  />
                </div>
              ) : (
                <QuillBodyView
                  body={body}
                  format={article.format}
                  showPinyin={showPinyin}
                  skipConvert={original}
                  zoomable
                />
              )}
            </div>

            <div className="comments" ref={commentsAnchorRef}>
              <CommentThread
                comments={comments}
                articleOwnerId={article.ownerId}
                currentUserId={user?.id || ""}
                highlightCommentId={highlightCommentId}
                rootTotal={commentsRootTotal}
                hasMore={commentsHasMore}
                loadingMore={commentsLoadingMore}
                onLoadMore={loadMoreComments}
                busy={busy}
                onOpenAuthor={onOpenAuthor}
                onReply={openComposer}
                onNeedLogin={onNeedLogin}
                onCommentsChange={setComments}
                toast={toast}
                commentRefs={commentRefs}
              />
            </div>
          </article>
        </div>

        <footer className="reader-chrome-bottom">
          {composerOpen ? (
            <div className="reader-chrome-bottom-solid">
              <div className={`${dockInner} reader-composer`}>
                {replyTo ? (
                  <div className="reader-composer-hint">
                    回复 <strong>{replyTo.authorNickname}</strong>
                  </div>
                ) : (
                  <div className="reader-composer-hint">写留言</div>
                )}
                <div className="reader-composer-row">
                  <UserAvatar profile={profile} size="sm" />
                  <input
                    ref={inputRef}
                    value={commentText}
                    onChange={(e) => setCommentText(e.target.value)}
                    placeholder={
                      replyTo
                        ? `回复 ${replyTo.authorNickname}…`
                        : "写一条留言…"
                    }
                    disabled={busy}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault();
                        submitComment();
                      }
                    }}
                  />
                </div>
                <div className="reader-composer-actions">
                  <button
                    type="button"
                    className="btn ghost"
                    disabled={busy}
                    onClick={closeComposer}
                  >
                    取消
                  </button>
                  <button
                    type="button"
                    className="btn"
                    disabled={busy || !commentText.trim()}
                    onClick={submitComment}
                  >
                    发送
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <>
              <div className="reader-app-cta-wrap">
                <a
                  className="reader-app-cta"
                  href="/download"
                  title={appDownloadHint()}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src="/app_icon.png" alt="" />
                  <span>APP 中阅读</span>
                </a>
              </div>
              <div className="reader-chrome-bottom-solid">
              {hasChapters ? (
                <div className={`${dockInner} reader-chapter-dock`}>
                  <div className="reader-chapter-nav reader-chapter-nav-dock">
                    {isChapter ? (
                      <>
                        {article.prevChapterId ? (
                          <a
                            className="btn ghost"
                            href={chapterHref(article.prevChapterId)}
                            onClick={(e) =>
                              onChapterClick(e, article.prevChapterId)
                            }
                          >
                            上一章
                          </a>
                        ) : (
                          <button type="button" className="btn ghost" disabled>
                            上一章
                          </button>
                        )}
                        <span className="progress">
                          第 {chapterIndex || "?"} / {chapterTotal} 章
                        </span>
                        {article.nextChapterId ? (
                          <a
                            className="btn ghost"
                            href={chapterHref(article.nextChapterId)}
                            onClick={(e) =>
                              onChapterClick(e, article.nextChapterId)
                            }
                          >
                            下一章
                          </a>
                        ) : (
                          <button type="button" className="btn ghost" disabled>
                            下一章
                          </button>
                        )}
                      </>
                    ) : (
                      <>
                        <span className="progress" style={{ textAlign: "left" }}>
                          共 {chapterTotal} 章
                        </span>
                        <a
                          className="btn ghost"
                          href={chapterHref(
                            article.nextChapterId || chapters[0]?.id,
                          )}
                          onClick={(e) =>
                            onChapterClick(
                              e,
                              article.nextChapterId || chapters[0]?.id,
                            )
                          }
                        >
                          阅读第 1 章
                        </a>
                      </>
                    )}
                    <button
                      type="button"
                      className="btn ghost"
                      onClick={() => setTocOpen((v) => !v)}
                    >
                      {tocOpen ? "收起目录" : "目录"}
                    </button>
                  </div>
                  {tocOpen ? (
                    <ol className="insight-chapter-toc reader-toc-panel reader-toc-dock">
                      {!isChapter ? (
                        <li>
                          <button
                            type="button"
                            className="insight-chapter-toc-item"
                            onClick={() => setTocOpen(false)}
                          >
                            <span className="idx">序</span>
                            <span className="ttl">简介 / 序言（当前）</span>
                          </button>
                        </li>
                      ) : (
                        <li>
                          <a
                            className="insight-chapter-toc-item"
                            href={chapterHref(
                              article.rootId || article.parentUuid,
                            )}
                            onClick={(e) =>
                              onChapterClick(
                                e,
                                article.rootId || article.parentUuid,
                              )
                            }
                          >
                            <span className="idx">序</span>
                            <span className="ttl">返回简介 / 序言</span>
                          </a>
                        </li>
                      )}
                      {chapters.map((c, i) => (
                        <li key={c.id}>
                          {c.id === article.id ? (
                            <span className="insight-chapter-toc-item">
                              <span className="idx">{i + 1}</span>
                              <span className="ttl">
                                <span
                                  key={hant && c.titleHant ? "orig" : "simp"}
                                  data-hans={hant && c.titleHant ? "" : undefined}
                                >
                                  {hant && c.titleHant ? c.titleHant : c.title}
                                </span>
                                （当前）
                              </span>
                            </span>
                          ) : (
                            <a
                              className="insight-chapter-toc-item"
                              href={chapterHref(c.id)}
                              onClick={(e) => onChapterClick(e, c.id)}
                            >
                              <span className="idx">{i + 1}</span>
                              <span
                                key={hant && c.titleHant ? "orig" : "simp"}
                                className="ttl"
                                data-hans={hant && c.titleHant ? "" : undefined}
                              >
                                {hant && c.titleHant ? c.titleHant : c.title}
                              </span>
                            </a>
                          )}
                        </li>
                      ))}
                    </ol>
                  ) : null}
                </div>
              ) : null}
              {hasChapters ? (
                <div className="reader-chrome-rule" aria-hidden />
              ) : null}
              <div className={`${dockInner} reader-engage-dock`}>
                <button
                  type="button"
                  className="reader-engage-input"
                  onClick={() => openComposer(null)}
                >
                  <UserAvatar profile={profile} size="sm" />
                  <span>留言…</span>
                </button>
                <div className="reader-engage-stats">
                  <span className="reader-stat" title="阅读">
                    <IconEye />
                    <em>{viewCount || 0}</em>
                  </span>
                  <button
                    type="button"
                    className={`reader-stat${recommended ? " on" : ""}`}
                    title="推荐"
                    disabled={busy || isMine}
                    onClick={() =>
                      guard(async () => {
                        const res = await toggleRecommend(
                          article.id,
                          article.ownerId,
                        );
                        setRecommended(res.recommended);
                        setRecCount(res.count);
                      })
                    }
                  >
                    <IconHeart filled={recommended} />
                    <em>{recCount || 0}</em>
                  </button>
                  <button
                    type="button"
                    className={`reader-stat${favorited ? " on" : ""}`}
                    title={favorited ? "取消收藏" : "收藏"}
                    aria-label={favorited ? "取消收藏" : "收藏"}
                    disabled={busy}
                    onClick={() =>
                      guard(async () => {
                        const next = await toggleFavorite(article.id);
                        setFavorited(next);
                        toast?.(next ? "已收藏" : "已取消收藏");
                      })
                    }
                  >
                    <IconStar filled={favorited} />
                  </button>
                  <button
                    type="button"
                    className="reader-stat"
                    title="留言"
                    onClick={() => openComposer(null)}
                  >
                    <IconComment />
                    <em>
                      {commentsRootTotal ||
                        comments.filter((c) => !c.parentId && !c.deleted)
                          .length ||
                        article.commentCount ||
                        0}
                    </em>
                  </button>
                  <button
                    type="button"
                    className="reader-stat"
                    title="分享"
                    onClick={async () => {
                      const url = `${window.location.origin}${articleSharePath(article.id)}`;
                      try {
                        await navigator.clipboard.writeText(url);
                        toast?.("链接已复制");
                      } catch (_) {
                        toast?.(url);
                      }
                    }}
                  >
                    <IconShare />
                  </button>
                </div>
              </div>
              </div>
            </>
          )}
        </footer>
      </div>

      <AppConfirmDialog
        open={deleteAsk}
        title="确定要删除吗？"
        message={`删除「${displayTitle(
          article?.title,
          article?.body,
          "文章",
        )}」后将无法恢复。`}
        confirmLabel="确定"
        tone="danger"
        busy={busy}
        onCancel={() => setDeleteAsk(false)}
        onConfirm={() =>
          guard(async () => {
            setDeleteAsk(false);
            await deleteNote(article.id);
            toast?.("已删除");
            onDeleted?.(article);
          })
        }
      />
    </>
  );
}

function PinyinTitle({ title }) {
  const [html, setHtml] = useState("");
  useEffect(() => {
    let alive = true;
    import("../lib/pinyin-ruby")
      .then(({ pinyinRubyHtml }) => {
        if (alive) setHtml(pinyinRubyHtml(title));
      })
      .catch(() => {
        if (alive) setHtml("");
      });
    return () => {
      alive = false;
    };
  }, [title]);
  if (!html) return <h1 className="reader-title">{title}</h1>;
  return (
    <h1
      className="reader-title reader-title-pinyin"
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}
