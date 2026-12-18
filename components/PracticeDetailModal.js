"use client";

import { useState } from "react";
import { deleteNote, updateNote } from "../lib/api";
import { displayTitle, formatWhen } from "../lib/format";
import {
  PRACTICE_LIST_COMPLETED,
  PRACTICE_LIST_TODAY,
  practiceFootTime,
  practicePastPoint,
} from "../lib/practice-list";
import {
  practiceItemDone,
  togglePracticeDone,
  togglePracticePin,
} from "../lib/practice-actions";
import { isRecurringFreq } from "../lib/note-recur";
import {
  truncatedBefore,
  withExdate,
} from "../lib/recur-exceptions";
import { coverDisplayUrl, mediaDisplayUrl } from "../lib/media-url";
import AppConfirmDialog from "./AppConfirmDialog";
import {
  IconBack,
  IconDoneCheck,
  IconEditStroke,
  IconPin,
  IconTrash,
} from "./icons";
import { openImageViewer } from "./ImageViewer";
import PracticeScopeDialog from "./PracticeScopeDialog";
import QuillBodyView from "./QuillBodyView";
import ReadAloudButton from "./ReadAloudButton";

/**
 * 践行详情弹层：对齐文章详情（顶栏 + 时间栏悬浮、封面铺满、底部置顶/办结悬浮）。
 * detail: { note, occurrenceAt?, itemCompletedAt?, seriesEnded? } | null
 * mode: 来源列表 Tab；日历等入口不传时按笔记状态推断。
 */
export default function PracticeDetailModal({
  detail,
  mode,
  onClose,
  onEdit,
  onChanged,
  toast,
}) {
  const [deleteMode, setDeleteMode] = useState(null); // 'simple' | 'scope'
  const [busy, setBusy] = useState(false);
  const [modalBusy, setModalBusy] = useState("");

  if (!detail?.note) return null;

  const note = detail.note;
  const occurrenceAt = detail.occurrenceAt || null;
  const title = displayTitle(note.title, note.body, "践行", note.format);
  const listMode =
    mode ||
    (note.completedAt ? PRACTICE_LIST_COMPLETED : PRACTICE_LIST_TODAY);

  async function withBusy(message, fn) {
    setModalBusy(message);
    setBusy(true);
    try {
      await fn();
      if (typeof onChanged === "function") await onChanged();
    } finally {
      setModalBusy("");
      setBusy(false);
    }
  }

  function askDelete() {
    const recurring =
      Boolean(note.scheduleAt) && isRecurringFreq(note.recurFreq);
    setDeleteMode(recurring ? "scope" : "simple");
  }

  async function runDelete(delMode) {
    setDeleteMode(null);
    try {
      await withBusy("正在删除…", async () => {
        const at = occurrenceAt
          ? new Date(occurrenceAt)
          : new Date(note.scheduleAt);
        if (delMode === "all" || !isRecurringFreq(note.recurFreq)) {
          await deleteNote(note.id);
        } else if (delMode === "one") {
          await updateNote(note.id, {
            recurExceptions: withExdate(note.recurExceptions, at),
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
          const start = note.scheduleAt ? new Date(note.scheduleAt) : null;
          if (start && start.getTime() >= at.getTime()) {
            await deleteNote(note.id);
          } else {
            await updateNote(note.id, {
              recurUntil: untilDay.toISOString(),
              recurCount: null,
              recurExceptions: truncatedBefore(note.recurExceptions, at),
            });
          }
        }
        toast?.("已删除");
        onClose?.();
      });
    } catch (e) {
      toast?.(e.message || "删除失败");
    }
  }

  function mapScopeToDelMode(scope) {
    if (scope === "thisOnly") return "one";
    if (scope === "thisAndFollowing") return "following";
    return "all";
  }

  const done = practiceItemDone(note, listMode);
  const pinned = Boolean(note.pinnedAt);
  const coverRaw = String(note.coverUrl || note.coverThumbUrl || "").trim();
  const coverFull = String(note.coverUrl || "").trim() || coverRaw;
  const footTime = practiceFootTime(
    note,
    listMode,
    formatWhen,
    occurrenceAt,
    detail,
  );
  const pastPoint = practicePastPoint(
    occurrenceAt || note.scheduleAt,
    listMode,
    note,
  );

  async function runPin() {
    try {
      await withBusy(pinned ? "取消置顶…" : "置顶中…", async () => {
        toast?.(await togglePracticePin(note));
      });
    } catch (e) {
      toast?.(e.message || "操作失败");
    }
  }

  async function runDone() {
    try {
      await withBusy(done ? "取消办结…" : "办结中…", async () => {
        toast?.(await togglePracticeDone({ ...detail, note }, listMode));
      });
    } catch (e) {
      toast?.(e.message || "操作失败");
    }
  }

  return (
    <>
      {modalBusy ? (
        <div className="memo-busy-backdrop" role="alert" aria-busy="true">
          <div className="memo-busy-dialog">
            <div className="memo-busy-spinner" />
            <span>{modalBusy}</span>
          </div>
        </div>
      ) : null}

      <div
        className="memo-modal-backdrop"
        role="presentation"
        onClick={() => onClose?.()}
      >
        <div
          className="memo-modal practice-reader"
          role="dialog"
          aria-modal="true"
          aria-label={title}
          onClick={(e) => e.stopPropagation()}
        >
          <header className="practice-reader-top">
            <div className="reader-top-row practice-reader-row">
              <button
                type="button"
                className="head-icon-btn"
                title="返回"
                aria-label="返回"
                onClick={() => onClose?.()}
              >
                <IconBack />
              </button>
              <div className="reader-top-right">
                <ReadAloudButton
                  title={title}
                  body={note.body}
                  format={note.format}
                  iconOnly
                  className="head-icon-btn"
                />
                {!done ? (
                  <button
                    type="button"
                    className="head-icon-btn"
                    title="编辑"
                    aria-label="编辑"
                    onClick={() => {
                      onClose?.();
                      onEdit?.(note);
                    }}
                  >
                    <IconEditStroke />
                  </button>
                ) : null}
                <button
                  type="button"
                  className="head-icon-btn"
                  title="删除"
                  aria-label="删除"
                  disabled={busy}
                  onClick={askDelete}
                >
                  <IconTrash />
                </button>
              </div>
            </div>
            <div className="reader-chrome-rule" aria-hidden />
            <div className="practice-reader-when">
              {footTime}
              {pastPoint ? (
                <span className="card-foot-past"> · 已过点</span>
              ) : null}
            </div>
          </header>

          <div className="practice-reader-scroll">
            {coverRaw ? (
              <div className="memo-modal-cover">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={coverDisplayUrl(coverRaw)}
                  alt=""
                  className="memo-modal-cover-img zoomable-img"
                  onClick={() => openImageViewer(coverFull)}
                  onError={(e) => {
                    const full = String(note.coverUrl || "").trim();
                    if (full && !e.currentTarget.dataset.fallback) {
                      e.currentTarget.dataset.fallback = "1";
                      e.currentTarget.src = mediaDisplayUrl(full);
                      return;
                    }
                    e.currentTarget.closest(".memo-modal-cover")?.remove();
                  }}
                />
              </div>
            ) : null}
            <h2 className={`memo-modal-title${done ? " struck" : ""}`}>
              {String(note.title || "").trim() || title}
            </h2>
            <div className="memo-modal-body">
              <QuillBodyView body={note.body} format={note.format} zoomable />
            </div>
          </div>

          <footer className="practice-reader-bottom">
            <button
              type="button"
              className={`practice-action-btn${pinned ? " on" : ""}`}
              disabled={busy || done}
              onClick={runPin}
            >
              <IconPin filled={pinned} />
              <span>{pinned ? "取消置顶" : "置顶"}</span>
            </button>
            <button
              type="button"
              className={`practice-action-btn${done ? " on" : ""}`}
              disabled={busy}
              onClick={runDone}
            >
              <IconDoneCheck filled={done} />
              <span>{done ? "取消办结" : "标记已办结"}</span>
            </button>
          </footer>
        </div>
      </div>

      <AppConfirmDialog
        open={deleteMode === "simple"}
        title="确定要删除吗？"
        message={`删除「${title}」后将无法恢复。`}
        confirmLabel="确定"
        tone="danger"
        busy={busy}
        onCancel={() => setDeleteMode(null)}
        onConfirm={() => runDelete("all")}
      />

      <PracticeScopeDialog
        open={deleteMode === "scope"}
        title="删除周期践行"
        message={`「${title}」是周期系列，要删除哪一种？`}
        busy={busy}
        onCancel={() => setDeleteMode(null)}
        onPick={(scope) => runDelete(mapScopeToDelMode(scope))}
      />
    </>
  );
}
