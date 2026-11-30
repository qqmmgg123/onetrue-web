"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { deleteNote, updateNote } from "../lib/api";
import { displayTitle, excerpt, formatWhen } from "../lib/format";
import {
  isRecurringFreq,
  nextOccurrenceAfter,
  remindAtFromOffset,
} from "../lib/note-recur";
import {
  PRACTICE_LIST_TODAY,
  PRACTICE_LIST_UNSCHEDULED,
  practiceEmptyHint,
  practiceFootTime,
  practiceListItems,
} from "../lib/practice-list";
import AlmanacBanner from "./AlmanacBanner";
import PracticeDetailModal from "./PracticeDetailModal";

function memoExcerpt(n) {
  return excerpt(n.body || "", 180);
}

export default function MemoPanel({
  notes = [],
  mode = PRACTICE_LIST_UNSCHEDULED,
  loading = false,
  isLoggedIn,
  onNeedLogin,
  onCompose,
  onEdit,
  onChanged,
  toast,
}) {
  const [detail, setDetail] = useState(null); // { note, occurrenceAt? }
  const [deleteAsk, setDeleteAsk] = useState(null); // { note, occurrenceAt? }
  const [busyId, setBusyId] = useState("");
  const [modalBusy, setModalBusy] = useState("");
  const [ordered, setOrdered] = useState(() => practiceListItems(notes, mode));
  const [menuId, setMenuId] = useState("");
  const menuRef = useRef(null);

  useEffect(() => {
    setOrdered(practiceListItems(notes, mode));
  }, [notes, mode]);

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

  function askDelete(n, occurrenceAt = null) {
    if (!n?.id) return;
    setMenuId("");
    const recurring =
      Boolean(n.scheduleAt) && isRecurringFreq(n.recurFreq);
    if (!recurring) {
      const title = displayTitle(n.title, n.body, "践行", n.format);
      if (!window.confirm(`确认删除「${title}」？`)) return;
      runDelete(n, occurrenceAt, "all");
      return;
    }
    setDeleteAsk({ note: n, occurrenceAt });
  }

  async function runDelete(n, occurrenceAt, delMode) {
    setDeleteAsk(null);
    setBusyId(n.id);
    try {
      await withModalBusy(
        delMode === "one" ? "正在跳过此次…" : "正在删除…",
        async () => {
          if (delMode === "one") {
            const after = occurrenceAt
              ? new Date(occurrenceAt)
              : new Date(n.scheduleAt);
            const next = nextOccurrenceAfter(n, after);
            if (!next) {
              await deleteNote(n.id);
            } else {
              const offset = Number(n.remindOffsetMin ?? 0);
              const remind = remindAtFromOffset(next, offset);
              await updateNote(n.id, {
                scheduleAt: next.toISOString(),
                remindAt: remind ? remind.toISOString() : null,
              });
            }
            toast?.(next ? "已跳过此次" : "已删除");
          } else {
            await deleteNote(n.id);
            toast?.("已删除");
          }
          if (detail?.note?.id === n.id) setDetail(null);
        },
      );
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

  async function toggleDone(n, occurrenceAt) {
    const done = Boolean(n.completedAt);
    const recurring = isRecurringFreq(n.recurFreq) && n.scheduleAt;
    try {
      await withModalBusy(done ? "取消办结…" : "办结中…", async () => {
        if (!done && recurring) {
          const after = occurrenceAt
            ? new Date(occurrenceAt)
            : new Date(n.scheduleAt);
          const next = nextOccurrenceAfter(n, after);
          if (!next) {
            await updateNote(n.id, {
              completedAt: new Date().toISOString(),
            });
            toast?.("已办结");
          } else {
            const offset = Number(n.remindOffsetMin ?? 0);
            const remind = remindAtFromOffset(next, offset);
            await updateNote(n.id, {
              scheduleAt: next.toISOString(),
              remindAt: remind ? remind.toISOString() : null,
              completedAt: null,
            });
            toast?.("已办结此次");
          }
          return;
        }
        await updateNote(n.id, {
          completedAt: done ? null : new Date().toISOString(),
        });
        toast?.(done ? "已恢复" : "已办结");
      });
    } catch (e) {
      toast?.(e.message || "操作失败");
    }
  }

  if (loading) {
    return <div className="panel-loading">加载践行中…</div>;
  }

  if (!isLoggedIn) {
    return (
      <div className="empty login-cta">
        <p>登录后开始写践行</p>
        <button type="button" className="btn" onClick={() => onNeedLogin?.()}>
          去登录
        </button>
      </div>
    );
  }

  const detailLive = detail?.note
    ? {
        note:
          list.find((x) => x.note.id === detail.note.id)?.note || detail.note,
        occurrenceAt: detail.occurrenceAt,
      }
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
      {mode === PRACTICE_LIST_TODAY ? <AlmanacBanner /> : null}
      <div className="memo-feed-grid memo-feed-list">
        {list.map((item) => {
          const n = item.note;
          const title = displayTitle(n.title, n.body, "践行", n.format);
          const done = Boolean(n.completedAt);
          const pinned = Boolean(n.pinnedAt);
          const occKey = item.occurrenceAt
            ? new Date(item.occurrenceAt).toISOString()
            : "";
          return (
            <div
              key={`${n.id}-${occKey}`}
              className={`memo-feed-card${done ? " is-done" : ""}${pinned ? " is-pinned" : ""}`}
            >
              <div className="memo-feed-card-top">
                <button
                  type="button"
                  className="memo-feed-card-main"
                  onClick={() =>
                    setDetail({ note: n, occurrenceAt: item.occurrenceAt })
                  }
                >
                  <div className={`card-title${done ? " struck" : ""}`}>
                    {title}
                  </div>
                  <div className={`card-excerpt${done ? " struck" : ""}`}>
                    {memoExcerpt(n)}
                  </div>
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
                      {!done ? (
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
                      ) : null}
                      <button
                        type="button"
                        role="menuitem"
                        disabled={busyId === n.id}
                        onClick={(e) => {
                          e.stopPropagation();
                          askDelete(n);
                        }}
                      >
                        删除
                      </button>
                    </div>
                  ) : null}
                </div>
              </div>
              <div className="memo-card-foot-row">
                <span className="card-foot">
                  {practiceFootTime(n, mode, formatWhen, item.occurrenceAt)}
                </span>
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
                  <label
                    className="memo-done-check"
                    title={done ? "取消办结" : "办结"}
                    onClick={(e) => e.stopPropagation()}
                  >
                    <input
                      type="checkbox"
                      checked={done}
                      onChange={() => toggleDone(n, item.occurrenceAt)}
                    />
                  </label>
                </div>
              </div>
            </div>
          );
        })}
      </div>
      {list.length === 0 ? (
        <div className="empty" style={{ paddingTop: 8 }}>
          {practiceEmptyHint(mode)}
        </div>
      ) : null}

      {deleteAsk ? (
        <div
          className="memo-modal-backdrop"
          role="presentation"
          onClick={() => setDeleteAsk(null)}
        >
          <div
            className="memo-modal"
            role="dialog"
            aria-modal="true"
            onClick={(e) => e.stopPropagation()}
            style={{ maxWidth: 360 }}
          >
            <h2 className="memo-modal-title">删除重复践行</h2>
            <p className="memo-modal-meta" style={{ marginBottom: 12 }}>
              「
              {displayTitle(
                deleteAsk.note.title,
                deleteAsk.note.body,
                "践行",
                deleteAsk.note.format,
              )}
              」是重复系列，要删除哪一种？
            </p>
            <div className="memo-modal-bar" style={{ borderTop: 0 }}>
              <button
                type="button"
                className="btn ghost"
                onClick={() => setDeleteAsk(null)}
              >
                取消
              </button>
              <div style={{ flex: 1 }} />
              <button
                type="button"
                className="btn ghost"
                onClick={() =>
                  runDelete(deleteAsk.note, deleteAsk.occurrenceAt, "one")
                }
              >
                仅此次
              </button>
              <button
                type="button"
                className="btn"
                onClick={() =>
                  runDelete(deleteAsk.note, deleteAsk.occurrenceAt, "all")
                }
              >
                全部重复
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {detailLive ? (
        <PracticeDetailModal
          detail={detailLive}
          onClose={() => setDetail(null)}
          onEdit={onEdit}
          onChanged={onChanged}
          toast={toast}
        />
      ) : null}
    </div>
  );
}
