"use client";

import { imageViewUrl, mediaDisplayUrl } from "../lib/media-url";

/** 按 CSS 尺寸 ×2 取七牛图（sm=28→56，md=36→72，lg=48→96，xl=160→320）。 */
function avatarEdge(size) {
  switch (size) {
    case "xs":
      return 36;
    case "sm":
    case "":
      return 56;
    case "md":
      return 72;
    case "lg":
      return 96;
    case "xl":
      return 320;
    default:
      return 56;
  }
}

export default function UserAvatar({ profile, name, size = "", className = "" }) {
  const label =
    (profile?.displayName || profile?.nickname || name || "?").trim() || "?";
  const raw =
    profile?.avatarThumbUrl || profile?.avatarUrl || profile?.avatar_url || "";
  const edge = avatarEdge(size);
  const src = raw
    ? imageViewUrl(raw, `1/w/${edge}/h/${edge}/q/80`) || mediaDisplayUrl(raw)
    : "";
  const initial = label.slice(0, 1).toUpperCase();
  return (
    <span className={`avatar ${size} ${className}`.trim()} title={label}>
      {src ? <img src={src} alt="" /> : initial}
    </span>
  );
}
