"use client";

import { useEffect, useRef, useState } from "react";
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
import { coverDisplayUrl, mediaDisplayUrl } from "../lib/media-url";
import { upsertArticleReadLocal } from "../lib/recent-reads";
import { articleSharePath } from "../lib/site";
import { useAuth } from "./AuthProvider";
import { IconHeart, IconStar } from "./icons";
import { pinyinRubyHtml } from "../lib/pinyin-ruby";
import AppConfirmDialog from "./AppConfirmDialog";
import CopyPractice from "./CopyPractice";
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
  toast,
}) {
  const { user, isLoggedIn } = useAuth();
  const [author, setAuthor] = useState(null);
  const [comments, setComments] = useState([]);
  const [recommended, setRecommended] = useState(false);
  const [favorited, setFavorited] = useState(false);
  const [following, setFollowing] = useState(false);
  const [recCount, setRecCount] = useState(article?.recommendCount || 0);
  const [viewCount, setViewCount] = useState(article?.viewCount || 0);
  const [commentText, setCommentText] = useState("");
  const [replyTo, setReplyTo] = useState(null);
  const [busy, setBusy] = useState(false);
  const [tocOpen, setTocOpen] = useState(false);
  const [showPinyin, setShowPinyin] = useState(false);
  const [copyMode, setCopyMode] = useState(false);
  const [deleteAsk, setDeleteAsk] = useState(false);
  const inputRef = useRef(null);
  const commentRefs = useRef({});

  const chapters = Array.isArray(article?.chapters) ? article.chapters : [];
  const hasChapters = chapters.length > 0;
  const isChapter = Boolean(article?.parentUuid);
  const chapterIndex = article?.chapterIndex || null;
  const chapterTotal = article?.chapterTotal || chapters.length || 0;

  useEffect(() => {
    if (!article?.id) return;
    let alive = true;
    (async () => {
      try {
        const profiles = await fetchProfiles([article.ownerId]);
        if (alive) setAuthor(profiles[article.ownerId] || null);
        const cs = await listComments(article.id);
        if (alive) setComments(cs);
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
    setCopyMode(false);

    // 近期阅读：仅登录用户（本机缓存 + 云端）；游客不记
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
  }, [article?.id, article?.ownerId, isLoggedIn, user?.id]);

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

  if (!article) {
    return <div className="empty">选择一篇文章开始阅读</div>;
  }

  const title = displayTitle(article.title, article.body);
  const isMine = user?.id && user.id === article.ownerId;

  function goChapter(id) {
    if (!id || !onOpenArticle) return;
    onOpenArticle({ id });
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

  function startReply(c) {
    if (!isLoggedIn) {
      onNeedLogin?.();
      return;
    }
    setReplyTo({
      id: c.id,
      authorId: c.authorId,
      authorNickname: c.authorNickname || "用户",
    });
    requestAnimationFrame(() => inputRef.current?.focus());
  }

  const cover = isChapter
    ? ""
    : String(article.coverUrl || article.coverThumbUrl || "").trim();

  return (
    <>
    <article className="reader">
      {cover ? (
        <div className="reader-cover">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={coverDisplayUrl(cover)}
            alt=""
            onError={(e) => {
              const thumb = String(article.coverThumbUrl || "").trim();
              const full = String(article.coverUrl || "").trim();
              const alt = full && cover !== full ? full : thumb && cover !== thumb ? thumb : "";
              if (alt && e.currentTarget.src !== coverDisplayUrl(alt)) {
                e.currentTarget.onerror = null;
                e.currentTarget.src = coverDisplayUrl(alt) || mediaDisplayUrl(alt);
                return;
              }
              e.currentTarget.closest(".reader-cover")?.remove();
            }}
          />
        </div>
      ) : null}
      {showPinyin ? (
        <h1
          className="reader-title reader-title-pinyin"
          dangerouslySetInnerHTML={{ __html: pinyinRubyHtml(title) }}
        />
      ) : (
        <h1 className="reader-title">{title}</h1>
      )}
      {isChapter && chapterTotal > 0 ? (
        <div
          className="reader-chapter-nav"
          style={{ borderTop: 0, marginTop: 0 }}
        >
          <button
            type="button"
            className="btn ghost"
            disabled={!article.prevChapterId}
            onClick={() => goChapter(article.prevChapterId)}
          >
            上一章
          </button>
          <span className="progress">
            第 {chapterIndex || "?"} / {chapterTotal} 章
          </span>
          <button
            type="button"
            className="btn ghost"
            disabled={!article.nextChapterId}
            onClick={() => goChapter(article.nextChapterId)}
          >
            下一章
          </button>
        </div>
      ) : null}
      <div className="reader-meta">
        <button
          type="button"
          className="reader-author-hit"
          onClick={() => onOpenAuthor?.(article.ownerId)}
          disabled={!onOpenAuthor || !article.ownerId}
          style={{
            display: "flex",
            alignItems: "center",
            gap: 10,
            border: 0,
            background: "transparent",
            padding: 0,
            cursor: onOpenAuthor && article.ownerId ? "pointer" : "default",
            textAlign: "left",
          }}
        >
          <UserAvatar profile={author} />
          <div>
            <div className="name">
              {author?.displayName || "作者"}
              {article.city ? (
                <span className="sub"> · {article.city}</span>
              ) : null}
            </div>
            <div className="sub">
              {formatWhen(article.listedAt)}
              {viewCount != null ? ` · ${viewCount} 阅读` : ""}
              {` · ${recCount} 推荐 · ${article.commentCount || comments.length} 留言`}
            </div>
          </div>
        </button>
        <div style={{ flex: 1 }} />
        <button
          type="button"
          className={`btn ghost${showPinyin ? " on" : ""}`}
          aria-pressed={showPinyin}
          onClick={() => setShowPinyin((v) => !v)}
        >
          {showPinyin ? "关注音" : "注音"}
        </button>
        <ReadAloudButton
          title={title}
          body={article.body}
          format={article.format}
        />
        <button
          type="button"
          className={`btn ghost${copyMode ? " on" : ""}`}
          aria-pressed={copyMode}
          onClick={() => setCopyMode((v) => !v)}
        >
          {copyMode ? "在抄写" : "抄写"}
        </button>
        {!isMine && article.ownerId ? (
          <button
            className={`btn ghost ${following ? "on" : ""}`}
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
        {isMine && onEdit ? (
          <button className="btn ghost" onClick={onEdit}>
            编辑
          </button>
        ) : null}
        {isMine ? (
          <button
            className="btn ghost"
            disabled={busy}
            onClick={() => setDeleteAsk(true)}
          >
            删除
          </button>
        ) : null}
      </div>

      <div className="reader-body">
        {copyMode ? (
          <CopyPractice
            body={article.body}
            format={article.format}
            showPinyin={showPinyin}
            onExit={() => setCopyMode(false)}
          />
        ) : (
          <QuillBodyView
            body={article.body}
            format={article.format}
            showPinyin={showPinyin}
          />
        )}
      </div>

      {hasChapters ? (
        <div className="reader-chapter-block">
          <div className="reader-chapter-nav">
            {isChapter ? (
              <>
                <button
                  type="button"
                  className="btn ghost"
                  disabled={!article.prevChapterId}
                  onClick={() => goChapter(article.prevChapterId)}
                >
                  上一章
                </button>
                <span className="progress">
                  第 {chapterIndex || "?"} / {chapterTotal} 章
                </span>
                <button
                  type="button"
                  className="btn ghost"
                  disabled={!article.nextChapterId}
                  onClick={() => goChapter(article.nextChapterId)}
                >
                  下一章
                </button>
              </>
            ) : (
              <>
                <span className="progress" style={{ textAlign: "left" }}>
                  共 {chapterTotal} 章
                </span>
                <button
                  type="button"
                  className="btn ghost"
                  onClick={() => goChapter(article.nextChapterId || chapters[0]?.id)}
                >
                  阅读第 1 章
                </button>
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
            <ol className="insight-chapter-toc reader-toc-panel">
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
                  <button
                    type="button"
                    className="insight-chapter-toc-item"
                    onClick={() => goChapter(article.rootId || article.parentUuid)}
                  >
                    <span className="idx">序</span>
                    <span className="ttl">返回简介 / 序言</span>
                  </button>
                </li>
              )}
              {chapters.map((c, i) => (
                <li key={c.id}>
                  <button
                    type="button"
                    className="insight-chapter-toc-item"
                    disabled={c.id === article.id}
                    onClick={() => goChapter(c.id)}
                  >
                    <span className="idx">{i + 1}</span>
                    <span className="ttl">
                      {c.title}
                      {c.id === article.id ? "（当前）" : ""}
                    </span>
                  </button>
                </li>
              ))}
            </ol>
          ) : null}
        </div>
      ) : null}

      <div className="reader-actions">
        <button
          className={`btn ghost ${recommended ? "on" : ""}`}
          disabled={busy || isMine}
          onClick={() =>
            guard(async () => {
              const res = await toggleRecommend(article.id, article.ownerId);
              setRecommended(res.recommended);
              setRecCount(res.count);
            })
          }
        >
          <IconHeart filled={recommended} />
          推荐 {recCount}
        </button>
        <button
          className={`btn ghost ${favorited ? "on" : ""}`}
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
          收藏
        </button>
        <button
          className="btn ghost"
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
          分享链接
        </button>
        {!isMine && onReport ? (
          <button
            className="btn ghost"
            type="button"
            onClick={() => {
              const url = `${window.location.origin}${articleSharePath(article.id)}`;
              onReport(url);
            }}
          >
            举报
          </button>
        ) : null}
      </div>

      <div className="comments">
        <h3>留言</h3>
        {comments.length === 0 ? (
          <div className="empty" style={{ padding: "16px 0" }}>
            还没有留言
          </div>
        ) : (
          comments.map((c) => (
            <div
              className={`comment${
                highlightCommentId && highlightCommentId === c.id
                  ? " comment-highlight"
                  : ""
              }`}
              key={c.id}
              ref={(el) => {
                if (el) commentRefs.current[c.id] = el;
                else delete commentRefs.current[c.id];
              }}
            >
              <button
                type="button"
                className="comment-avatar-hit"
                title="查看作者"
                aria-label="查看作者"
                disabled={!onOpenAuthor || !c.authorId}
                onClick={() => {
                  if (c.authorId) onOpenAuthor?.(c.authorId);
                }}
              >
                <UserAvatar
                  size="sm"
                  name={c.authorNickname}
                  profile={{
                    displayName: c.authorNickname,
                    avatarUrl: c.authorAvatarUrl,
                  }}
                />
              </button>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div className="who">
                  <button
                    type="button"
                    className="comment-author-hit"
                    disabled={!onOpenAuthor || !c.authorId}
                    onClick={() => {
                      if (c.authorId) onOpenAuthor?.(c.authorId);
                    }}
                  >
                    {c.authorNickname || "用户"}
                  </button>
                  <span className="when">{formatWhen(c.createdAt)}</span>
                </div>
                <div className="text">
                  {c.replyToNickname ? `回复 ${c.replyToNickname}：` : ""}
                  {c.body}
                </div>
                <button
                  type="button"
                  className="comment-reply-btn"
                  disabled={busy}
                  onClick={() => startReply(c)}
                >
                  回复
                </button>
              </div>
            </div>
          ))
        )}
        <form
          className="comment-form"
          onSubmit={(e) => {
            e.preventDefault();
            guard(async () => {
              const c = await addComment({
                noteId: article.id,
                body: commentText,
                noteOwnerId: article.ownerId,
                parentId: replyTo?.id || undefined,
                replyToUserId: replyTo?.authorId || undefined,
              });
              if (c && replyTo && !c.replyToNickname) {
                c.replyToNickname = replyTo.authorNickname;
              }
              setComments((prev) => [...prev, c]);
              setCommentText("");
              setReplyTo(null);
            });
          }}
        >
          {replyTo ? (
            <div
              style={{
                flex: "1 0 100%",
                display: "flex",
                alignItems: "center",
                gap: 8,
                fontSize: 13,
                color: "#555",
              }}
            >
              <span>
                回复 <strong>{replyTo.authorNickname}</strong>
              </span>
              <button
                type="button"
                className="btn ghost"
                style={{ fontSize: 12, padding: "2px 8px" }}
                onClick={() => setReplyTo(null)}
              >
                取消
              </button>
            </div>
          ) : null}
          <input
            ref={inputRef}
            value={commentText}
            onChange={(e) => setCommentText(e.target.value)}
            placeholder={
              !isLoggedIn
                ? "登录后留言"
                : replyTo
                  ? `回复 ${replyTo.authorNickname}…`
                  : "写一条留言…"
            }
            disabled={!isLoggedIn || busy}
          />
          <button className="btn" type="submit" disabled={!isLoggedIn || busy}>
            发送
          </button>
        </form>
      </div>
    </article>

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
