"use client";

import { useState } from "react";
import { deleteNote, updateNote } from "../lib/api";
import { displayTitle, formatWhen } from "../lib/format";
import { formatAllDayRange } from "../lib/practice-list";
import { occurrenceDisplaySpan } from "../lib/recur-exceptions";
import { isRecurringFreq } from "../lib/note-recur";
import {
  truncatedBefore,
  withExdate,
} from "../lib/recur-exceptions";
import AppConfirmDialog from "./AppConfirmDialog";
import PracticeScopeDialog from "./PracticeScopeDialog";
import QuillBodyView from "./QuillBodyView";

/**
 * 践行详情弹层：编辑 / 删除；重复系列用统一作用域弹窗。
 * detail: { note, occurrenceAt? } | null
 */
export default function PracticeDetailModal({
  detail,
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
          className="memo-modal"
          role="dialog"
          aria-modal="true"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="memo-modal-bar">
            <button
              type="button"
              className="btn ghost"
              onClick={() => onClose?.()}
            >
              关闭
            </button>
            <div style={{ flex: 1 }} />
            <button
              type="button"
              className="btn ghost"
              onClick={() => {
                onClose?.();
                onEdit?.(note);
              }}
            >
              编辑
            </button>
            <button
              type="button"
              className="btn ghost"
              disabled={busy}
              onClick={askDelete}
            >
              删除
            </button>
          </div>
          <h2 className="memo-modal-title">
            {String(note.title || "").trim() || title}
          </h2>
          <div className="memo-modal-meta">
            {(() => {
              const seriesAt = occurrenceAt || note.scheduleAt;
              if (!seriesAt) {
                return `添加时间 ${formatWhen(note.createdAt || note.updatedAt)}`;
              }
              const span = occurrenceDisplaySpan(note, seriesAt);
              if (span.allDay) {
                return `排期 ${formatAllDayRange(span.start, span.end)}`;
              }
              return `排期 ${formatWhen(seriesAt)}`;
            })()}
          </div>
          <div className="memo-modal-body">
            <QuillBodyView body={note.body} format={note.format} />
          </div>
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
