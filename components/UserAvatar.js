"use client";

import { avatarListUrl, mediaDisplayUrl } from "../lib/media-url";

/** size: sm/md 用七牛缩略；lg/xl 用原图 */
export default function UserAvatar({ profile, name, size = "", className = "" }) {
  const label =
    (profile?.displayName || profile?.nickname || name || "?").trim() || "?";
  const preferThumb = size === "sm" || size === "" || size === "md";
  const raw = preferThumb
    ? profile?.avatarThumbUrl || profile?.avatarUrl || ""
    : profile?.avatarUrl || profile?.avatarThumbUrl || "";
  const src = preferThumb
    ? avatarListUrl(raw) || mediaDisplayUrl(raw)
    : mediaDisplayUrl(raw);
  const initial = label.slice(0, 1).toUpperCase();
  return (
    <span className={`avatar ${size} ${className}`.trim()} title={label}>
      {src ? <img src={src} alt="" /> : initial}
    </span>
  );
}
