"use client";

import { useState } from "react";
import { deleteNote, updateNote } from "../lib/api";
import { displayTitle, formatWhen } from "../lib/format";
import {
  isRecurringFreq,
  nextOccurrenceAfter,
  remindAtFromOffset,
} from "../lib/note-recur";
import QuillBodyView from "./QuillBodyView";

/**
 * 践行详情弹层：编辑 / 删除；重复系列可选「仅此次」或「全部重复」。
 * detail: { note, occurrenceAt? } | null
 */
export default function PracticeDetailModal({
  detail,
  onClose,
  onEdit,
  onChanged,
  toast,
}) {
  const [deleteAsk, setDeleteAsk] = useState(null);
  const [busy, setBusy] = useState(false);
  const [modalBusy, setModalBusy] = useState("");

  if (!detail?.note) return null;

  const note = detail.note;
  const occurrenceAt = detail.occurrenceAt || null;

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
    if (!recurring) {
      const title = displayTitle(note.title, note.body, "践行", note.format);
      if (!window.confirm(`确认删除「${title}」？`)) return;
      runDelete("all");
      return;
    }
    setDeleteAsk(true);
  }

  async function runDelete(mode) {
    setDeleteAsk(null);
    try {
      await withBusy(
        mode === "one" ? "正在跳过此次…" : "正在删除…",
        async () => {
          if (mode === "one") {
            const after = occurrenceAt
              ? new Date(occurrenceAt)
              : new Date(note.scheduleAt);
            const next = nextOccurrenceAfter(note, after);
            if (!next) {
              await deleteNote(note.id);
            } else {
              const offset = Number(note.remindOffsetMin ?? 0);
              const remind = remindAtFromOffset(next, offset);
              await updateNote(note.id, {
                scheduleAt: next.toISOString(),
                remindAt: remind ? remind.toISOString() : null,
              });
            }
            toast?.(next ? "已跳过此次" : "已删除");
          } else {
            await deleteNote(note.id);
            toast?.("已删除");
          }
          onClose?.();
        },
      );
    } catch (e) {
      toast?.(e.message || "删除失败");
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
        onClick={() => (deleteAsk ? setDeleteAsk(null) : onClose?.())}
      >
        <div
          className="memo-modal"
          role="dialog"
          aria-modal="true"
          onClick={(e) => e.stopPropagation()}
          style={deleteAsk ? { maxWidth: 360 } : undefined}
        >
          {deleteAsk ? (
            <>
              <h2 className="memo-modal-title">删除重复践行</h2>
              <p className="memo-modal-meta" style={{ marginBottom: 12 }}>
                「
                {displayTitle(note.title, note.body, "践行", note.format)}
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
                  disabled={busy}
                  onClick={() => runDelete("one")}
                >
                  仅此次
                </button>
                <button
                  type="button"
                  className="btn"
                  disabled={busy}
                  onClick={() => runDelete("all")}
                >
                  全部重复
                </button>
              </div>
            </>
          ) : (
            <>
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
                {String(note.title || "").trim() ||
                  displayTitle(note.title, note.body, "践行", note.format)}
              </h2>
              <div className="memo-modal-meta">
                {occurrenceAt || note.scheduleAt
                  ? `排期 ${formatWhen(occurrenceAt || note.scheduleAt)}`
                  : `添加时间 ${formatWhen(note.createdAt || note.updatedAt)}`}
              </div>
              <div className="memo-modal-body">
                <QuillBodyView body={note.body} format={note.format} />
              </div>
            </>
          )}
        </div>
      </div>
    </>
  );
}
