"use client";

/**
 * 重复践行作用域：此活动 / 此活动及后续 / 所有活动。
 * onPick(scope: 'thisOnly' | 'thisAndFollowing' | 'all')
 */
export default function PracticeScopeDialog({
  open,
  title,
  message,
  busy = false,
  onPick,
  onCancel,
}) {
  if (!open) return null;
  return (
    <div
      className="app-confirm-backdrop"
      role="presentation"
      onClick={() => {
        if (!busy) onCancel?.();
      }}
    >
      <div
        className="app-confirm-dialog app-scope-dialog"
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
      >
        <h2 className="app-confirm-title left">{title}</h2>
        {message ? (
          <p className="app-confirm-msg left">{message}</p>
        ) : null}
        <div className="app-scope-options">
          <button
            type="button"
            className="app-scope-option"
            onClick={() => onPick?.("thisOnly")}
          >
            <strong>此活动</strong>
            <span>只影响这一次</span>
          </button>
          <button
            type="button"
            className="app-scope-option"
            onClick={() => onPick?.("thisAndFollowing")}
          >
            <strong>此活动及后续</strong>
            <span>从这一次起向后</span>
          </button>
          <button
            type="button"
            className="app-scope-option primary"
            onClick={() => onPick?.("all")}
          >
            <strong>所有活动</strong>
            <span>整个重复系列</span>
          </button>
        </div>
        <button
          type="button"
          className="app-scope-cancel"
          onClick={() => onCancel?.()}
        >
          取消
        </button>
      </div>
    </div>
  );
}
