"use client";

import { mediaDisplayUrl } from "../lib/media-url";
import UserAvatar from "./UserAvatar";

/** 头像全图预览；本人可「更换头像」。 */
export default function AvatarPreviewModal({
  profile,
  name = "",
  canChange = false,
  onChangeAvatar,
  onClose,
}) {
  if (!profile && !name) return null;
  const label =
    (profile?.displayName || profile?.nickname || name || "用户").trim() ||
    "用户";
  const src = mediaDisplayUrl(profile?.avatarUrl || "");

  return (
    <div
      className="avatar-preview-backdrop"
      role="presentation"
      onClick={() => onClose?.()}
    >
      <div
        className="avatar-preview-panel"
        role="dialog"
        aria-modal="true"
        aria-label="头像"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="avatar-preview-image">
          {src ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={src} alt={label} />
          ) : (
            <UserAvatar profile={profile} name={label} size="xl" />
          )}
        </div>
        <div className="avatar-preview-name">{label}</div>
        <div className="avatar-preview-actions">
          {canChange ? (
            <button
              type="button"
              className="btn"
              onClick={() => onChangeAvatar?.()}
            >
              更换头像
            </button>
          ) : null}
          <button type="button" className="btn ghost" onClick={() => onClose?.()}>
            关闭
          </button>
        </div>
      </div>
    </div>
  );
}
