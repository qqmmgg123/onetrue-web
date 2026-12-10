"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { deleteNote, updateNote } from "../lib/api";
import { displayTitle, excerpt, formatWhen } from "../lib/format";
import { sortThoughtsForList } from "../lib/practice-list";
import AppConfirmDialog from "./AppConfirmDialog";

function thoughtExcerpt(n) {
  return excerpt(n.body || "", 180);
}

function IconDelete() {
  return (
    <svg
      viewBox="0 0 24 24"
      width="18"
      height="18"
      aria-hidden
      focusable="false"
    >
      <path
        fill="currentColor"
        d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z"
      />
    </svg>
  );
}

export default function ThoughtPanel({
  notes = [],
  loading = false,
  isLoggedIn,
  onNeedLogin,
  onCompose,
  onEdit,
  onChanged,
  toast,
  hasMore = false,
  loadingMore = false,
  onLoadMore,
}) {
  const [busyId, setBusyId] = useState("");
  const [modalBusy, setModalBusy] = useState("");
  const [deleteAsk, setDeleteAsk] = useState(null); // note
  const [ordered, setOrdered] = useState(() => sortThoughtsForList(notes));
  const sentinelRef = useRef(null);

  useEffect(() => {
    setOrdered(sortThoughtsForList(notes));
  }, [notes]);

  const list = useMemo(() => ordered, [ordered]);

  // 滚动触底加载（监听 .middle-body 滚动容器）
  useEffect(() => {
    if (!hasMore || loadingMore || !onLoadMore) return undefined;
    const node = sentinelRef.current;
    if (!node) return undefined;
    const root =
      typeof node.closest === "function"
        ? node.closest(".middle-body")
        : null;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          onLoadMore();
        }
      },
      { root: root || null, rootMargin: "120px", threshold: 0 },
    );
    io.observe(node);
    return () => io.disconnect();
  }, [hasMore, loadingMore, onLoadMore, list.length]);

  async function withModalBusy(message, fn) {
    setModalBusy(message);
    try {
      await fn();
      if (typeof onChanged === "function") {
        await onChanged();
      }
    } finally {
      setModalBusy("");
    }
  }

  function confirmDelete(n) {
    if (!n?.id) return;
    setDeleteAsk(n);
  }

  async function runConfirmedDelete() {
    const n = deleteAsk;
    if (!n?.id) return;
    setDeleteAsk(null);
    setBusyId(n.id);
    try {
      await withModalBusy("正在删除…", async () => {
        await deleteNote(n.id);
        toast?.("已删除");
      });
    } catch (e) {
      toast?.(e.message || "删除失败");
    } finally {
      setBusyId("");
    }
  }

  async function togglePin(n) {
    const pinned = Boolean(n.pinnedAt);
    try {
      await withModalBusy(pinned ? "取消置顶…" : "置顶中…", async () => {
        await updateNote(n.id, {
          pinnedAt: pinned ? null : new Date().toISOString(),
        });
        toast?.(pinned ? "已取消置顶" : "已置顶");
      });
    } catch (e) {
      toast?.(e.message || "操作失败");
    }
  }

  if (loading) {
    return <div className="panel-loading">加载念池中…</div>;
  }

  if (!isLoggedIn) {
    return (
      <div className="empty login-cta">
        <p>登录后开始写念头</p>
        <button type="button" className="btn" onClick={() => onNeedLogin?.()}>
          去登录
        </button>
      </div>
    );
  }

  return (
    <>
    <div className="memo-grid-wrap">
      {modalBusy ? (
        <div className="memo-busy-backdrop" role="alert" aria-busy="true">
          <div className="memo-busy-dialog">
            <div className="memo-busy-spinner" />
            <span>{modalBusy}</span>
          </div>
        </div>
      ) : null}
      <div className="memo-feed-grid memo-feed-list">
        {list.map((n) => {
          const title = displayTitle(n.title, n.body, "念头", n.format);
          const pinned = Boolean(n.pinnedAt);
          return (
            <div
              key={n.id}
              className={`memo-feed-card${pinned ? " is-pinned" : ""}`}
            >
              <div className="memo-feed-card-top">
                <button
                  type="button"
                  className="memo-feed-card-main"
                  onClick={() => onEdit?.(n)}
                >
                  <div className="card-title">{title}</div>
                  <div className="card-excerpt">{thoughtExcerpt(n)}</div>
                </button>
                <div className="memo-card-more-wrap">
                  <button
                    type="button"
                    className="memo-card-more"
                    aria-label="删除"
                    title="删除"
                    disabled={busyId === n.id}
                    onClick={(e) => {
                      e.stopPropagation();
                      confirmDelete(n);
                    }}
                  >
                    <IconDelete />
                  </button>
                </div>
              </div>
              <div className="memo-card-foot-row">
                <span className="card-foot">{formatWhen(n.updatedAt)}</span>
                <div className="memo-card-actions">
                  <button
                    type="button"
                    className={`memo-pin-btn${pinned ? " on" : ""}`}
                    title={pinned ? "取消置顶" : "置顶"}
                    aria-label={pinned ? "取消置顶" : "置顶"}
                    onClick={(e) => {
                      e.stopPropagation();
                      togglePin(n);
                    }}
                  >
                    {pinned ? "📌" : "📍"}
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
      {list.length === 0 ? (
        <div className="empty" style={{ paddingTop: 8 }}>
          还没有念头。点左侧「＋ 新念头」写一条。
        </div>
      ) : null}
      {loadingMore ? (
        <div className="middle-load-more">加载更多…</div>
      ) : null}
      {hasMore ? (
        <div
          ref={sentinelRef}
          className="middle-load-more"
          aria-hidden
          style={{ height: 1, padding: 0, margin: 0, opacity: 0 }}
        />
      ) : list.length > 0 ? (
        <div className="middle-load-more">没有更多了</div>
      ) : null}
    </div>

    <AppConfirmDialog
      open={Boolean(deleteAsk)}
      title="确定要删除吗？"
      message={
        deleteAsk
          ? `删除「${displayTitle(
              deleteAsk.title,
              deleteAsk.body,
              "念头",
              deleteAsk.format,
            )}」后将无法恢复。`
          : ""
      }
      confirmLabel="确定"
      tone="danger"
      busy={Boolean(modalBusy)}
      onCancel={() => setDeleteAsk(null)}
      onConfirm={runConfirmedDelete}
    />
    </>
  );
}
