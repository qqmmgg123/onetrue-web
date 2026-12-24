"use client";

import { IconTrash } from "./icons";

/**
 * 全站统一确认弹窗（对齐 App `app_confirm_dialog.dart`）。
 * tone: "neutral" | "danger"
 */

export default function AppConfirmDialog({
  open,
  title,
  message,
  confirmLabel = "确定",
  cancelLabel = "取消",
  tone = "neutral",
  busy = false,
  onConfirm,
  onCancel,
}) {
  if (!open) return null;
  const danger = tone === "danger";
  return (
    <div
      className="app-confirm-backdrop"
      role="presentation"
      onClick={() => {
        if (!busy) onCancel?.();
      }}
    >
      <div
        className="app-confirm-dialog"
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
      >
        {danger ? (
          <div className="app-confirm-icon" aria-hidden>
            <IconTrash />
          </div>
        ) : null}
        <h2 className="app-confirm-title">{title}</h2>
        {message ? <p className="app-confirm-msg">{message}</p> : null}
        <div className="app-confirm-actions">
          <button
            type="button"
            className="app-confirm-btn ghost"
            disabled={busy}
            onClick={() => onCancel?.()}
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            className={`app-confirm-btn primary${danger ? " danger" : ""}`}
            disabled={busy}
            onClick={() => onConfirm?.()}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
