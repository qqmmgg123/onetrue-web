"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { deleteNote, updateNote } from "../lib/api";
import { displayTitle, excerpt, formatWhen } from "../lib/format";
import { sortThoughtsForList } from "../lib/practice-list";
import QuillBodyView from "./QuillBodyView";

function thoughtExcerpt(n) {
  return excerpt(n.body || "", 180);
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
  const [detail, setDetail] = useState(null);
  const [busyId, setBusyId] = useState("");
  const [modalBusy, setModalBusy] = useState("");
  const [ordered, setOrdered] = useState(() => sortThoughtsForList(notes));
  const [menuId, setMenuId] = useState("");
  const menuRef = useRef(null);

  useEffect(() => {
    setOrdered(sortThoughtsForList(notes));
  }, [notes]);

  useEffect(() => {
    if (!menuId) return undefined;
    const onDoc = (e) => {
      if (!menuRef.current?.contains(e.target)) setMenuId("");
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [menuId]);

  const list = useMemo(() => ordered, [ordered]);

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

  async function confirmDelete(n) {
    if (!n?.id) return;
    const title = displayTitle(n.title, n.body, "念头", n.format);
    if (!window.confirm(`确认删除「${title}」？`)) return;
    setBusyId(n.id);
    setMenuId("");
    try {
      await withModalBusy("正在删除…", async () => {
        await deleteNote(n.id);
        if (detail?.id === n.id) setDetail(null);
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

  const detailNote = detail
    ? list.find((x) => x.id === detail.id) || detail
    : null;

  return (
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
                  onClick={() => setDetail(n)}
                >
                  <div className="card-title">{title}</div>
                  <div className="card-excerpt">{thoughtExcerpt(n)}</div>
                </button>
                <div
                  className="memo-card-more-wrap"
                  ref={menuId === n.id ? menuRef : null}
                >
                  <button
                    type="button"
                    className="memo-card-more"
                    aria-label="更多"
                    title="更多"
                    onClick={(e) => {
                      e.stopPropagation();
                      setMenuId((id) => (id === n.id ? "" : n.id));
                    }}
                  >
                    ⋮
                  </button>
                  {menuId === n.id ? (
                    <div className="memo-card-menu" role="menu">
                      <button
                        type="button"
                        role="menuitem"
                        onClick={(e) => {
                          e.stopPropagation();
                          setMenuId("");
                          onEdit?.(n);
                        }}
                      >
                        编辑
                      </button>
                      <button
                        type="button"
                        role="menuitem"
                        disabled={busyId === n.id}
                        onClick={(e) => {
                          e.stopPropagation();
                          confirmDelete(n);
                        }}
                      >
                        删除
                      </button>
                    </div>
                  ) : null}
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
      {!loadingMore && hasMore && list.length > 0 ? (
        <button
          type="button"
          className="middle-load-more"
          style={{
            width: "100%",
            border: 0,
            background: "transparent",
            marginTop: 8,
          }}
          onClick={() => onLoadMore?.()}
        >
          点击加载更多
        </button>
      ) : null}

      {detailNote ? (
        <div
          className="memo-modal-backdrop"
          role="presentation"
          onClick={() => setDetail(null)}
        >
          <div
            className="memo-modal"
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="memo-modal-bar">
              <button
                type="button"
                className="btn ghost"
                onClick={() => setDetail(null)}
              >
                关闭
              </button>
              <div style={{ flex: 1 }} />
              <button
                type="button"
                className="btn ghost"
                onClick={() => {
                  setDetail(null);
                  onEdit?.(detailNote);
                }}
              >
                编辑
              </button>
              <button
                type="button"
                className="btn ghost"
                disabled={busyId === detailNote.id}
                onClick={() => confirmDelete(detailNote)}
              >
                删除
              </button>
            </div>
            <h2 className="memo-modal-title">
              {String(detailNote.title || "").trim() ||
                displayTitle(
                  detailNote.title,
                  detailNote.body,
                  "念头",
                  detailNote.format,
                )}
            </h2>
            <div className="memo-modal-meta">
              添加时间{" "}
              {formatWhen(detailNote.createdAt || detailNote.updatedAt)}
            </div>
            <div className="memo-modal-body">
              <QuillBodyView
                body={detailNote.body}
                format={detailNote.format}
              />
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
