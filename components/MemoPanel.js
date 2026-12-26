"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { deleteNote, updateNote } from "../lib/api";
import { displayTitle, excerpt, formatWhen } from "../lib/format";
import { imageUrlsFromBody } from "../lib/quill-body";
import { bodyThumbUrl, coverListUrl, mediaDisplayUrl } from "../lib/media-url";
import { isRecurringFreq } from "../lib/note-recur";
import {
  truncatedBefore,
  withExdate,
} from "../lib/recur-exceptions";
import {
  practiceItemDone,
  togglePracticeDone,
  togglePracticePin,
} from "../lib/practice-actions";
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
import { DoneCheck, IconPin, IconTrash } from "./icons";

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
  hasMore = false,
  loadingMore = false,
  onLoadMore,
}) {
  const [detail, setDetail] = useState(null); // { note, occurrenceAt? }
  const [deleteAsk, setDeleteAsk] = useState(null); // { note, occurrenceAt?, mode: 'simple'|'scope' }
  const [busyId, setBusyId] = useState("");
  const [modalBusy, setModalBusy] = useState("");
  const [ordered, setOrdered] = useState(() => practiceListItems(notes, mode));
  const [menuId, setMenuId] = useState("");
  const menuRef = useRef(null);
  const sentinelRef = useRef(null);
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
        toast?.(await togglePracticePin(n));
      });
    } catch (e) {
      toast?.(e.message || "操作失败");
    }
  }

  async function toggleDone(item) {
    try {
      await withModalBusy(
        practiceItemDone(item.note, mode) ? "取消办结…" : "办结中…",
        async () => {
          toast?.(await togglePracticeDone(item, mode));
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
        ...detail,
        note:
          notes.find((x) => String(x.id) === String(detail.note.id)) ||
          detail.note,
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
          const thumbs = bodyImages.slice(0, 5);
          const moreImages = bodyImages.length - thumbs.length;
          const summary = memoExcerpt(n);
          const openDetail = () =>
            setDetail({
              note: n,
              occurrenceAt: item.occurrenceAt,
              itemCompletedAt: item.itemCompletedAt,
              seriesEnded: item.seriesEnded,
            });
          return (
            <div
              key={menuKey}
              className={`memo-feed-card${done ? " is-done" : ""}${pinned ? " is-pinned" : ""}${
                hasCover ? " has-cover" : ""
              }${styleTok.isDefault ? "" : " has-style"}${
                menuId === menuKey ? " menu-open" : ""
              }`}
              style={styleTok.isDefault ? undefined : styleTok.cssVars}
            >
              <div className="memo-feed-card-row">
                <div className="memo-feed-card-body">
                  <div className="memo-feed-card-top">
                    <button
                      type="button"
                      className={`memo-feed-card-title card-title${done ? " struck" : ""}`}
                      onClick={openDetail}
                    >
                      {title}
                    </button>
                    {mode === PRACTICE_LIST_COMPLETED ? (
                      <div className="memo-card-more-wrap">
                        <button
                          type="button"
                          className="memo-card-more memo-card-delete"
                          aria-label="删除"
                          title="删除"
                          disabled={busyId === n.id}
                          onClick={(e) => {
                            e.stopPropagation();
                            askDelete(n, item.occurrenceAt);
                          }}
                        >
                          <IconTrash />
                        </button>
                      </div>
                    ) : (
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
                    )}
                  </div>
                  {hasCover || summary ? (
                    <button
                      type="button"
                      className="memo-feed-card-media"
                      onClick={openDetail}
                    >
                      {hasCover ? (
                        <span className="memo-cover">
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
                        </span>
                      ) : null}
                      {summary ? (
                        <span className={`card-excerpt${done ? " struck" : ""}`}>
                          {summary}
                        </span>
                      ) : null}
                    </button>
                  ) : null}
                  {thumbs.length > 0 ? (
                    <button
                      type="button"
                      className="memo-feed-card-thumbs card-thumbs"
                      onClick={openDetail}
                    >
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
                      {moreImages > 0 ? (
                        <span className="card-thumbs-more">
                          还有{moreImages}张
                        </span>
                      ) : null}
                    </button>
                  ) : null}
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
                          <IconPin filled={pinned} />
                        </button>
                      ) : null}
                      <DoneCheck done={done} onToggle={() => toggleDone(item)} />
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
          mode={mode}
          onClose={() => setDetail(null)}
          onEdit={onEdit}
          onChanged={onChanged}
          toast={toast}
        />
      ) : null}
    </div>
  );
}
