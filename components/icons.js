/**
 * 与 App 共用 assets/icons 的描边 SVG。
 * 数据由 share-web/lib/icon-markup.js 提供，不要在这里另画一套。
 */

import { ICON_MARKUP } from "../lib/icon-markup";

function Svg({ name, size = 20, className = "stroke-icon" }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      focusable="false"
      dangerouslySetInnerHTML={{ __html: ICON_MARKUP[name] || "" }}
    />
  );
}

function NavSvg({ name }) {
  return <Svg name={name} size={20} className="nav-icon" />;
}

export function IconNotes({ filled }) {
  return <NavSvg name={filled ? "notes_filled" : "notes"} />;
}

export function IconMemo() {
  return <NavSvg name="memo" />;
}

export function IconSelfImprove() {
  return <NavSvg name="self_improvement" />;
}

/** @deprecated 旧菜单书图标；觉照已改用 IconSelfImprove */
export function IconBook() {
  return <IconSelfImprove />;
}

/** @deprecated 保留兼容；主导航已改为笔记 */
export function IconTihu({ filled }) {
  return <IconNotes filled={filled} />;
}

export function IconExplore({ filled }) {
  return <IconBook filled={filled} />;
}

export function IconSunny({ filled }) {
  return <NavSvg name={filled ? "sunny_filled" : "sunny"} />;
}

/** @deprecated 日历图标；当下已改用 IconSunny */
export function IconCalendar({ filled }) {
  return <IconSunny filled={filled} />;
}

export function IconEdit({ filled }) {
  return <NavSvg name={filled ? "edit" : "edit"} />;
}

export function IconMore() {
  return <NavSvg name="more" />;
}

export function IconMoreVert() {
  return <Svg name="more_vert" size={20} />;
}

export function IconPinyin() {
  return <Svg name="pinyin" size={22} />;
}

export function IconSpeaker() {
  return <Svg name="speaker" size={20} />;
}

export function IconCopyWrite() {
  return <Svg name="edit" size={20} />;
}

export function IconEditStroke() {
  return <Svg name="edit_box" size={20} />;
}

export function IconTrash() {
  return <Svg name="trash" size={20} />;
}

export function IconPin({ filled }) {
  return <Svg name={filled ? "pin_filled" : "pin"} size={18} />;
}

export function IconDoneCheck({ filled }) {
  return <Svg name={filled ? "check_circle_filled" : "check_circle"} size={18} />;
}

/** 办结勾选：未办结灰圈灰勾，已办结黑底白勾（与 App DoneCheck 一致） */
export function DoneCheck({ done, onToggle, size = 22 }) {
  return (
    <button
      type="button"
      className={`done-check${done ? " on" : ""}`}
      role="checkbox"
      aria-checked={done}
      title={done ? "取消办结" : "办结"}
      aria-label={done ? "取消办结" : "办结"}
      onClick={(e) => {
        e.stopPropagation();
        onToggle?.();
      }}
    >
      <span className="done-check-dot" style={{ width: size, height: size }}>
        <Svg name="check" size={Math.round(size * 0.64)} />
      </span>
    </button>
  );
}

export function IconComment() {
  return <Svg name="comment" size={20} />;
}

export function IconShare() {
  return <Svg name="share" size={20} />;
}

export function IconPlus() {
  return <NavSvg name="plus" />;
}

export function IconMinus() {
  return <Svg name="minus" size={20} />;
}

export function IconClose() {
  return <Svg name="close" size={20} />;
}

export function IconArrowUp() {
  return <Svg name="arrow_up" size={18} />;
}

export function IconLogin() {
  return <Svg name="login" size={22} />;
}

export function IconRegister() {
  return <Svg name="register" size={22} />;
}

export function IconDownload() {
  return <Svg name="download" size={22} />;
}

export function IconSideToggle() {
  return <Svg name="side_toggle" size={22} />;
}

export function IconBack() {
  return <Svg name="back" size={22} />;
}

export function IconSearch() {
  return <Svg name="search" size={16} />;
}

export function IconHeart({ filled }) {
  return <Svg name={filled ? "heart_filled" : "heart"} size={16} />;
}

export function IconStar({ filled }) {
  return <Svg name={filled ? "star_filled" : "star"} size={16} />;
}

export function IconAi() {
  return <Svg name="ai" size={20} />;
}

export function IconEye({ off = false }) {
  return <Svg name={off ? "visibility_off" : "visibility"} size={18} />;
}

export function IconFormatAa({ size = 18 }) {
  return <Svg name="format_aa" size={size} />;
}
export function IconImage({ size = 18 }) {
  return <Svg name="image" size={size} />;
}
export function IconSend({ size = 18 }) {
  return <Svg name="send" size={size} />;
}
export function IconChapters({ size = 18 }) {
  return <Svg name="chapters" size={size} />;
}
export function IconMic({ size = 18 }) {
  return <Svg name="mic" size={size} />;
}
export function IconSchedule({ size = 18 }) {
  return <Svg name="schedule" size={size} />;
}
export function IconHeading({ size = 18 }) {
  return <Svg name="heading" size={size} />;
}
export function IconBold({ size = 18 }) {
  return <Svg name="bold" size={size} />;
}
export function IconListOrdered({ size = 18 }) {
  return <Svg name="list_ordered" size={size} />;
}
export function IconListBullet({ size = 18 }) {
  return <Svg name="list_bullet" size={size} />;
}
export function IconUnderline({ size = 18 }) {
  return <Svg name="underline" size={size} />;
}
export function IconQuote({ size = 18 }) {
  return <Svg name="quote" size={size} />;
}
export function IconDivider({ size = 18 }) {
  return <Svg name="divider" size={size} />;
}
export function IconClearFormat({ size = 18 }) {
  return <Svg name="clear_format" size={size} />;
}
