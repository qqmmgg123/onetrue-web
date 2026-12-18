"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { deleteComment, toggleCommentRecommend } from "../lib/api";
import { formatWhen } from "../lib/format";
import { IconComment, IconHeart, IconMoreVert } from "./icons";
import UserAvatar from "./UserAvatar";

function ageHours(createdAt) {
  const t = createdAt ? new Date(createdAt).getTime() : NaN;
  if (!Number.isFinite(t)) return 24 * 30;
  return Math.max(0, (Date.now() - t) / 3600000);
}

/** 与觉照文章热度同形：红心×5 + 回复数×3，再按时间衰减；回复内无子回复则 replyCount=0 */
export function commentHotScore(c, replyCount = 0) {
  const points = (c.recommendCount || 0) * 5 + (replyCount || 0) * 3 + 1;
  return points / Math.pow(ageHours(c.createdAt) + 2, 1.5);
}

function buildTree(comments) {
  const roots = [];
  const replies = new Map();
  for (const c of comments || []) {
    if (c.parentId) {
      if (!replies.has(c.parentId)) replies.set(c.parentId, []);
      replies.get(c.parentId).push(c);
    } else {
      roots.push(c);
    }
  }
  for (const list of replies.values()) {
    list.sort((a, b) => commentHotScore(b, 0) - commentHotScore(a, 0));
  }
  roots.sort(
    (a, b) =>
      commentHotScore(b, (replies.get(b.id) || []).filter((x) => !x.deleted).length) -
      commentHotScore(a, (replies.get(a.id) || []).filter((x) => !x.deleted).length),
  );
  return { roots, replies };
}

function MoreMenu({ open, onClose, onDelete }) {
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const onDoc = (e) => {
      if (ref.current && !ref.current.contains(e.target)) onClose?.();
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="comment-more-menu" ref={ref} role="menu">
      <button type="button" role="menuitem" onClick={onDelete}>
        删除
      </button>
    </div>
  );
}

function CommentItem({
  c,
  isReply,
  articleOwnerId,
  currentUserId,
  highlightId,
  busy,
  onOpenAuthor,
  onReply,
  onNeedLogin,
  onChanged,
  toast,
  commentRefs,
}) {
  const [moreOpen, setMoreOpen] = useState(false);
  const isAuthor = Boolean(articleOwnerId && c.authorId === articleOwnerId);
  const canDelete =
    Boolean(currentUserId) &&
    !c.deleted &&
    (c.authorId === currentUserId || articleOwnerId === currentUserId);
  const highlight = highlightId && highlightId === c.id;

  async function onRecommend() {
    if (!currentUserId) {
      onNeedLogin?.();
      return;
    }
    if (c.deleted) return;
    if (c.authorId === currentUserId) {
      toast?.("不能推荐自己的留言");
      return;
    }
    try {
      const r = await toggleCommentRecommend(c.id);
      onChanged?.({
        ...c,
        recommended: Boolean(r?.recommended),
        recommendCount: Number(r?.count) || 0,
      });
    } catch (e) {
      toast?.(e.message || "推荐失败");
    }
  }

  async function onDelete() {
    setMoreOpen(false);
    if (!window.confirm("删除这条留言？删除后无法恢复。")) return;
    try {
      await deleteComment(c.id);
      onChanged?.({ ...c, deleted: true, body: "" });
      toast?.("已删除");
    } catch (e) {
      toast?.(e.message || "删除失败");
    }
  }

  return (
    <div
      className={`comment${isReply ? " comment-reply" : ""}${
        highlight ? " comment-highlight" : ""
      }${c.deleted ? " comment-deleted" : ""}`}
      ref={(el) => {
        if (!commentRefs) return;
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
          size={isReply ? "xs" : "sm"}
          name={c.authorNickname}
          profile={{
            displayName: c.authorNickname,
            avatarUrl: c.authorAvatarUrl,
          }}
        />
      </button>
      <div className="comment-body">
        <div className="comment-head">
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
            {isAuthor ? <span className="comment-author-badge">作者</span> : null}
          </div>
          {canDelete ? (
            <div className="comment-more-wrap">
              <button
                type="button"
                className="comment-more-btn"
                title="更多"
                aria-label="更多"
                aria-expanded={moreOpen}
                disabled={busy}
                onClick={() => setMoreOpen((v) => !v)}
              >
                <IconMoreVert />
              </button>
              <MoreMenu
                open={moreOpen}
                onClose={() => setMoreOpen(false)}
                onDelete={onDelete}
              />
            </div>
          ) : null}
        </div>
        <div className={`text${c.deleted ? " text-deleted" : ""}`}>
          {c.deleted
            ? isReply
              ? "该回复已删除"
              : "该留言已删除"
            : `${c.replyToNickname ? `回复 ${c.replyToNickname}：` : ""}${c.body}`}
        </div>
        <div className="comment-meta">
          <span className="when">{formatWhen(c.createdAt)}</span>
        </div>
        {!c.deleted ? (
          <div className="comment-actions">
            <button
              type="button"
              className={`comment-act${c.recommended ? " on" : ""}`}
              disabled={busy}
              onClick={onRecommend}
              title="推荐"
            >
              <IconHeart filled={c.recommended} />
              <span>{c.recommendCount > 0 ? c.recommendCount : "赞"}</span>
            </button>
            <button
              type="button"
              className="comment-act"
              disabled={busy}
              onClick={() => onReply?.(c)}
              title="回复"
            >
              <IconComment />
              <span>回复</span>
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
}

const PREVIEW_REPLIES = 1;

export default function CommentThread({
  comments,
  articleOwnerId,
  currentUserId,
  highlightCommentId = "",
  rootTotal = 0,
  hasMore = false,
  loadingMore = false,
  onLoadMore,
  busy,
  onOpenAuthor,
  onReply,
  onNeedLogin,
  onCommentsChange,
  toast,
  commentRefs,
}) {
  const { roots, replies } = useMemo(() => buildTree(comments), [comments]);
  const [expanded, setExpanded] = useState(() => new Set());
  const sentinelRef = useRef(null);

  useEffect(() => {
    const hid = String(highlightCommentId || "").trim();
    if (!hid) return;
    const hit = (comments || []).find((c) => c.id === hid);
    if (hit?.parentId) {
      setExpanded((prev) => {
        if (prev.has(hit.parentId)) return prev;
        const next = new Set(prev);
        next.add(hit.parentId);
        return next;
      });
    }
  }, [highlightCommentId, comments]);

  useEffect(() => {
    if (!hasMore || !onLoadMore) return undefined;
    const el = sentinelRef.current;
    if (!el) return undefined;
    const root = el.closest(".reader-scroll") || null;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) onLoadMore();
      },
      { root, rootMargin: "120px", threshold: 0 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [hasMore, onLoadMore, roots.length]);

  function patchComment(next) {
    onCommentsChange?.((prev) => {
      const list = prev || [];
      // 根留言删除且无存活回复 → 整枝移除；否则标 deleted
      if (next.deleted && !next.parentId) {
        const kids = list.filter((x) => x.parentId === next.id && !x.deleted);
        if (kids.length === 0) {
          return list.filter((x) => x.id !== next.id && x.parentId !== next.id);
        }
      }
      if (next.deleted && next.parentId) {
        return list.map((x) => (x.id === next.id ? { ...x, ...next } : x));
      }
      return list.map((x) => (x.id === next.id ? { ...x, ...next } : x));
    });
  }

  if (!roots.length && !loadingMore) {
    return (
      <div className="empty" style={{ padding: "16px 0" }}>
        还没有留言
      </div>
    );
  }

  const totalLabel =
    rootTotal > 0
      ? rootTotal
      : roots.filter((r) => !r.deleted).length;

  return (
    <div className="comment-thread">
      <h3>共 {totalLabel} 条留言</h3>
      {roots.map((root) => {
        const allReplies = (replies.get(root.id) || []).filter(
          (r) => !r.deleted || r.id === highlightCommentId,
        );
        const liveReplies = allReplies.filter((r) => !r.deleted);
        const isOpen = expanded.has(root.id) || liveReplies.length <= PREVIEW_REPLIES;
        const shown = isOpen
          ? allReplies
          : allReplies.slice(0, PREVIEW_REPLIES);
        const hiddenCount = Math.max(0, liveReplies.length - PREVIEW_REPLIES);
        return (
          <div className="comment-block" key={root.id}>
            <CommentItem
              c={root}
              isReply={false}
              articleOwnerId={articleOwnerId}
              currentUserId={currentUserId}
              highlightId={highlightCommentId}
              busy={busy}
              onOpenAuthor={onOpenAuthor}
              onReply={onReply}
              onNeedLogin={onNeedLogin}
              onChanged={patchComment}
              toast={toast}
              commentRefs={commentRefs}
            />
            {shown.map((r) => (
              <CommentItem
                key={r.id}
                c={r}
                isReply
                articleOwnerId={articleOwnerId}
                currentUserId={currentUserId}
                highlightId={highlightCommentId}
                busy={busy}
                onOpenAuthor={onOpenAuthor}
                onReply={onReply}
                onNeedLogin={onNeedLogin}
                onChanged={patchComment}
                toast={toast}
                commentRefs={commentRefs}
              />
            ))}
            {!isOpen && hiddenCount > 0 ? (
              <button
                type="button"
                className="comment-expand"
                onClick={() =>
                  setExpanded((prev) => {
                    const next = new Set(prev);
                    next.add(root.id);
                    return next;
                  })
                }
              >
                展开 {hiddenCount} 条回复
              </button>
            ) : null}
          </div>
        );
      })}
      {hasMore || loadingMore ? (
        <div className="comment-load-more" ref={sentinelRef}>
          {loadingMore ? "加载更多…" : "下滑加载更多"}
        </div>
      ) : null}
    </div>
  );
}
