"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { deleteNote, updateNote } from "../lib/api";
import { displayTitle, excerpt, formatWhen } from "../lib/format";
import { imageUrlsFromBody } from "../lib/quill-body";
import { bodyThumbUrl, coverListUrl, mediaDisplayUrl } from "../lib/media-url";
import {
  isRecurringFreq,
  nextOccurrenceAfter,
  remindAtFromOffset,
} from "../lib/note-recur";
import {
  truncatedBefore,
  withExdate,
} from "../lib/recur-exceptions";
import {
  appendPracticeCompletion,
  encodeCompletedOccurrences,
  parseCompletedOccurrences,
  removePracticeCompletion,
} from "../lib/practice-completions";
import {
  PRACTICE_LIST_COMPLETED,
  PRACTICE_LIST_TODAY,
  practiceEmptyHint,
  practiceFootTime,
  practiceListItems,
  practicePastPoint,
} from "../lib/practice-list";
import { resolvePracticeStyle } from "../lib/practice-style-color";
import AlmanacBanner from "./AlmanacBanner";
import AppConfirmDialog from "./AppConfirmDialog";
import PracticeDetailModal from "./PracticeDetailModal";
import PracticeScopeDialog from "./PracticeScopeDialog";

function memoExcerpt(n) {
  return excerpt(n.body || "", 180);
}

export default function MemoPanel({
  notes = [],
  mode = PRACTICE_LIST_TODAY,
  loading = false,
  isLoggedIn,
  onNeedLogin,
  onCompose,
  onEdit,
  onChanged,
  toast,
}) {
  const [detail, setDetail] = useState(null); // { note, occurrenceAt? }
  const [deleteAsk, setDeleteAsk] = useState(null); // { note, occurrenceAt?, mode: 'simple'|'scope' }
  const [busyId, setBusyId] = useState("");
  const [modalBusy, setModalBusy] = useState("");
  const [ordered, setOrdered] = useState(() => practiceListItems(notes, mode));
  const [menuId, setMenuId] = useState("");
  const menuRef = useRef(null);
  const needAlmanac = mode === PRACTICE_LIST_TODAY;
  const [almanacReady, setAlmanacReady] = useState(!needAlmanac);

  useEffect(() => {
    setOrdered(practiceListItems(notes, mode));
  }, [notes, mode]);

  useEffect(() => {
    setAlmanacReady(!needAlmanac);
  }, [needAlmanac]);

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
    setDeleteAsk({
      note: n,
      occurrenceAt,
      mode: recurring ? "scope" : "simple",
    });
  }

  function mapScopeToDelMode(scope) {
    if (scope === "thisOnly") return "one";
    if (scope === "thisAndFollowing") return "following";
    return "all";
  }

  async function runDelete(n, occurrenceAt, delMode) {
    setDeleteAsk(null);
    setBusyId(n.id);
    try {
      await withModalBusy("正在删除…", async () => {
        const at = occurrenceAt
          ? new Date(occurrenceAt)
          : new Date(n.scheduleAt);
        if (delMode === "all" || !isRecurringFreq(n.recurFreq)) {
          await deleteNote(n.id);
        } else if (delMode === "one") {
          await updateNote(n.id, {
            recurExceptions: withExdate(n.recurExceptions, at),
          });
        } else if (delMode === "following") {
          const untilDay = new Date(
            at.getFullYear(),
            at.getMonth(),
            at.getDate() - 1,
            23,
            59,
            59,
            999,
          );
          const start = n.scheduleAt ? new Date(n.scheduleAt) : null;
          if (start && start.getTime() >= at.getTime()) {
            await deleteNote(n.id);
          } else {
            await updateNote(n.id, {
              recurUntil: untilDay.toISOString(),
              recurCount: null,
              recurExceptions: truncatedBefore(n.recurExceptions, at),
            });
          }
        }
        toast?.("已删除");
        if (detail?.note?.id === n.id) setDetail(null);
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

  async function toggleDone(item) {
    const n = item.note;
    const occurrenceAt = item.occurrenceAt;
    const recurring = isRecurringFreq(n.recurFreq) && n.scheduleAt;
    try {
      await withModalBusy(
        mode === PRACTICE_LIST_COMPLETED || n.completedAt
          ? "取消办结…"
          : "办结中…",
        async () => {
          if (mode === PRACTICE_LIST_COMPLETED) {
            if (item.seriesEnded) {
              await updateNote(n.id, { completedAt: null });
              toast?.("已恢复系列");
              return;
            }
            if (occurrenceAt) {
              const history = removePracticeCompletion(
                parseCompletedOccurrences(n.completedOccurrences),
                occurrenceAt,
              );
              await updateNote(n.id, {
                completedOccurrences: encodeCompletedOccurrences(history),
              });
              toast?.("已取消此次办结");
              return;
            }
            await updateNote(n.id, { completedAt: null });
            toast?.("已恢复");
            return;
          }

          if (!n.completedAt && recurring) {
            const after = occurrenceAt
              ? new Date(occurrenceAt)
              : new Date(n.scheduleAt);
            const history = appendPracticeCompletion(
              parseCompletedOccurrences(n.completedOccurrences),
              after,
            );
            const encoded = encodeCompletedOccurrences(history);
            const next = nextOccurrenceAfter(n, after);
            if (!next) {
              await updateNote(n.id, {
                completedOccurrences: encoded,
                completedAt: new Date().toISOString(),
              });
              toast?.("已办结");
            } else {
              const offset = Number(n.remindOffsetMin ?? 0);
              const remind = remindAtFromOffset(next, offset);
              await updateNote(n.id, {
                completedOccurrences: encoded,
                scheduleAt: next.toISOString(),
                remindAt: remind ? remind.toISOString() : null,
                completedAt: null,
              });
              toast?.("已办结此次");
            }
            return;
          }

          const done = Boolean(n.completedAt);
          await updateNote(n.id, {
            completedAt: done ? null : new Date().toISOString(),
          });
          toast?.(done ? "已恢复" : "已办结");
        },
      );
    } catch (e) {
      toast?.(e.message || "操作失败");
    }
  }

  async function endSeries(n) {
    if (!n?.id) return;
    setMenuId("");
    setDeleteAsk({ note: n, occurrenceAt: null, mode: "endSeries" });
  }

  async function runEndSeries(n) {
    setDeleteAsk(null);
    try {
      await withModalBusy("结束中…", async () => {
        await updateNote(n.id, {
          completedAt: new Date().toISOString(),
        });
        toast?.("已结束周期");
      });
    } catch (e) {
      toast?.(e.message || "操作失败");
    }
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

  const pageReady = !loading && almanacReady;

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
      {/* 与践行并行拉取黄历；都好了再一起显示 */}
      {needAlmanac ? (
        <AlmanacBanner
          hidden={!pageReady}
          onReady={() => setAlmanacReady(true)}
        />
      ) : null}
      {!pageReady ? (
        <div className="panel-loading">加载中…</div>
      ) : (
        <>
      <div className="memo-feed-grid memo-feed-list">
        {list.map((item) => {
          const n = item.note;
          const title = displayTitle(n.title, n.body, "践行", n.format);
          const done =
            mode === PRACTICE_LIST_COMPLETED || Boolean(n.completedAt);
          const recurringActive =
            !n.completedAt &&
            Boolean(n.scheduleAt) &&
            isRecurringFreq(n.recurFreq);
          const pinned = Boolean(n.pinnedAt);
          const occKey = item.occurrenceAt
            ? new Date(item.occurrenceAt).toISOString()
            : item.seriesEnded
              ? "series"
              : "";
          const menuKey = `${n.id}-${occKey}`;
          const styleTok = resolvePracticeStyle(n.styleColor, { done });
          const coverRaw = String(n.coverUrl || n.coverThumbUrl || "").trim();
          const coverSrc = coverRaw ? coverListUrl(coverRaw) : "";
          const hasCover = Boolean(coverSrc);
          const bodyImages = imageUrlsFromBody(n.body, n.format);
          const thumbs = bodyImages.slice(0, 3);
          const moreImages = bodyImages.length - thumbs.length;
          return (
            <div
              key={menuKey}
              className={`memo-feed-card${done ? " is-done" : ""}${pinned ? " is-pinned" : ""}${
                hasCover ? " has-cover" : ""
              }${styleTok.isDefault ? "" : " has-style"}`}
              style={styleTok.isDefault ? undefined : styleTok.cssVars}
            >
              <div className="memo-feed-card-row">
                {hasCover ? (
                  <button
                    type="button"
                    className="memo-cover"
                    aria-label={title}
                    onClick={() =>
                      setDetail({ note: n, occurrenceAt: item.occurrenceAt })
                    }
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={coverSrc}
                      alt=""
                      className="memo-cover-img"
                      onError={(e) => {
                        const full = String(n.coverUrl || "").trim();
                        if (full && !e.currentTarget.dataset.fallback) {
                          e.currentTarget.dataset.fallback = "1";
                          e.currentTarget.src = mediaDisplayUrl(full);
                          return;
                        }
                        e.currentTarget.closest(".memo-cover")?.remove();
                      }}
                    />
                  </button>
                ) : null}
                <div className="memo-feed-card-body">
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
                      {thumbs.length > 0 ? (
                        <>
                          <div className="card-thumbs">
                            {thumbs.map((u) => (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                key={u}
                                className="card-thumb"
                                src={bodyThumbUrl(u)}
                                alt=""
                                loading="lazy"
                              />
                            ))}
                          </div>
                          {moreImages > 0 ? (
                            <div className="card-thumbs-more">
                              还有{moreImages}张
                            </div>
                          ) : null}
                        </>
                      ) : null}
                    </button>
                    <div
                      className="memo-card-more-wrap"
                      ref={menuId === menuKey ? menuRef : null}
                    >
                      <button
                        type="button"
                        className="memo-card-more"
                        aria-label="更多"
                        title="更多"
                        onClick={(e) => {
                          e.stopPropagation();
                          setMenuId((id) => (id === menuKey ? "" : menuKey));
                        }}
                      >
                        ⋮
                      </button>
                      {menuId === menuKey ? (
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
                          {recurringActive ? (
                            <button
                              type="button"
                              role="menuitem"
                              onClick={(e) => {
                                e.stopPropagation();
                                endSeries(n);
                              }}
                            >
                              结束周期
                            </button>
                          ) : null}
                          <button
                            type="button"
                            role="menuitem"
                            disabled={busyId === n.id}
                            onClick={(e) => {
                              e.stopPropagation();
                              askDelete(n, item.occurrenceAt);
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
                      {practiceFootTime(
                        n,
                        mode,
                        formatWhen,
                        item.occurrenceAt,
                        item,
                      )}
                      {practicePastPoint(
                        item.occurrenceAt || n.scheduleAt,
                        mode,
                        n,
                      ) ? (
                        <span className="card-foot-past"> · 已过点</span>
                      ) : null}
                    </span>
                    <div className="memo-card-actions">
                      {mode !== PRACTICE_LIST_COMPLETED ? (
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
                      ) : null}
                      <label
                        className="memo-done-check"
                        title={done ? "取消办结" : "办结"}
                        onClick={(e) => e.stopPropagation()}
                      >
                        <input
                          type="checkbox"
                          checked={done}
                          onChange={() => toggleDone(item)}
                        />
                      </label>
                    </div>
                  </div>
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
        </>
      )}

      <AppConfirmDialog
        open={deleteAsk?.mode === "simple" || deleteAsk?.mode === "endSeries"}
        title={
          deleteAsk?.mode === "endSeries" ? "结束周期？" : "确定要删除吗？"
        }
        message={
          deleteAsk
            ? deleteAsk.mode === "endSeries"
              ? `「${displayTitle(
                  deleteAsk.note.title,
                  deleteAsk.note.body,
                  "践行",
                  deleteAsk.note.format,
                )}」将整条系列办结，不再出现在今日/日历。`
              : `删除「${displayTitle(
                  deleteAsk.note.title,
                  deleteAsk.note.body,
                  "践行",
                  deleteAsk.note.format,
                )}」后将无法恢复。`
            : ""
        }
        confirmLabel={deleteAsk?.mode === "endSeries" ? "结束周期" : "确定"}
        tone={deleteAsk?.mode === "endSeries" ? "neutral" : "danger"}
        busy={Boolean(modalBusy)}
        onCancel={() => setDeleteAsk(null)}
        onConfirm={() => {
          if (deleteAsk?.mode === "endSeries") {
            runEndSeries(deleteAsk.note);
          } else {
            runDelete(deleteAsk.note, deleteAsk.occurrenceAt, "all");
          }
        }}
      />

      <PracticeScopeDialog
        open={deleteAsk?.mode === "scope"}
        title="删除周期践行"
        message={
          deleteAsk
            ? `「${displayTitle(
                deleteAsk.note.title,
                deleteAsk.note.body,
                "践行",
                deleteAsk.note.format,
              )}」是周期系列，要删除哪一种？`
            : ""
        }
        busy={Boolean(modalBusy)}
        onCancel={() => setDeleteAsk(null)}
        onPick={(scope) =>
          runDelete(
            deleteAsk.note,
            deleteAsk.occurrenceAt,
            mapScopeToDelMode(scope),
          )
        }
      />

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
