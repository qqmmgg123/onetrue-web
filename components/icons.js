/**
 * 与 App Material Icons 对齐的内联 SVG（不依赖外网字体）。
 * 主导航：wb_sunny / self_improvement / edit_note / more_horiz / add
 */

function NavSvg({ children }) {
  return (
    <svg
      className="nav-icon"
      viewBox="0 0 24 24"
      width="20"
      height="20"
      aria-hidden
      focusable="false"
    >
      {children}
    </svg>
  );
}

/** 笔记 — Icons.edit_note / edit_note_outlined */
export function IconNotes({ filled }) {
  return (
    <NavSvg>
      {filled ? (
        <path
          fill="currentColor"
          d="M3 10h11v2H3v-2zm0-2h11V6H3v2zm0 8h7v-2H3v2zm15.01-3.13.71-.71-2.12-2.12-.71.71v3.04h3.04zM13 21v-2.13l6.56-6.56 2.12 2.12L15.12 21H13z"
        />
      ) : (
        <path
          fill="currentColor"
          d="M14 21v-2.13l6.56-6.56c.22-.22.47-.39.75-.51.28-.12.58-.19.89-.19.31 0 .61.07.89.19.28.12.53.29.75.51l.71.71c.22.22.39.47.51.75.12.28.19.58.19.89s-.07.61-.19.89c-.12.28-.29.53-.51.75L16.13 21H14zm6.56-7.98-.71-.71-2.12 2.12.71.71 2.12-2.12zM3 6v2h11V6H3zm0 4v2h11v-2H3zm0 4v2h7v-2H3z"
        />
      )}
    </NavSvg>
  );
}

/** 备忘 — Icons.sticky_note_2 / sticky_note_2_outlined */
export function IconMemo({ filled }) {
  return (
    <NavSvg>
      {filled ? (
        <path
          fill="currentColor"
          d="M19 3H4.99C3.89 3 3 3.9 3 5l.01 14c0 1.1.89 2 1.99 2h10l6-6V5c0-1.1-.9-2-2-2zM7 8h10v2H7V8zm5 6H7v-2h5v2zm2 5.5V14h5.5L14 19.5z"
        />
      ) : (
        <path
          fill="currentColor"
          d="M19 5v6.17L16.17 14H5V5h14m0-2H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h10l6-6V5c0-1.1-.9-2-2-2zm-7 11H7v-2h5v2zm5-4H7V8h10v2z"
        />
      )}
    </NavSvg>
  );
}

/** 觉照 — Icons.self_improvement */
export function IconSelfImprove() {
  return (
    <NavSvg>
      <circle cx="12" cy="6" r="2" fill="currentColor" />
      <path
        fill="currentColor"
        d="M21 16v-2c-2.24 0-4.16-.96-5.6-2.68l-1.34-1.6A1.98 1.98 0 0 0 12.53 9h-1.05c-.59 0-1.15.26-1.53.72l-1.34 1.6C7.16 13.04 5.24 14 3 14v2c2.77 0 5.19-1.17 7-3.25V15l-3.88 1.55c-.67.27-1.12.93-1.12 1.66C5 19.2 5.8 20 6.79 20H9v-.5a2.5 2.5 0 0 1 2.5-2.5h3c.28 0 .5.22.5.5s-.22.5-.5.5h-3c-.83 0-1.5.67-1.5 1.5v.5h7.21c.99 0 1.79-.8 1.79-1.79 0-.73-.45-1.39-1.12-1.66L14 15v-2.25c1.81 2.08 4.23 3.25 7 3.25z"
      />
    </NavSvg>
  );
}

/** @deprecated 旧菜单书图标；觉照已改用 IconSelfImprove */
export function IconBook({ filled }) {
  return <IconSelfImprove filled={filled} />;
}

/** @deprecated 保留兼容；主导航已改为笔记 */
export function IconTihu({ filled }) {
  return <IconNotes filled={filled} />;
}

export function IconExplore({ filled }) {
  return <IconBook filled={filled} />;
}

/** 当下 — Icons.wb_sunny / wb_sunny_outlined */
export function IconSunny({ filled }) {
  return (
    <NavSvg>
      <>
        <path
          fill="currentColor"
          d="M6.76 4.84l-1.8-1.79-1.41 1.41 1.79 1.79 1.42-1.41zM4 10.5H1v2h3v-2zm9-9.95h-2V3.5h2V.55zm7.45 3.91l-1.41-1.41-1.79 1.79 1.41 1.41 1.79-1.79zm-3.21 13.7l1.79 1.8 1.41-1.41-1.8-1.79-1.4 1.4zM20 10.5v2h3v-2h-3zm-1 6.95h2V19.5h-2v2.95zm-7.45-3.91l1.41 1.41 1.79-1.8-1.41-1.41-1.79 1.8z"
        />
        <path
          fill="currentColor"
          d={
            filled
              ? "M12 5.5c-3.31 0-6 2.69-6 6s2.69 6 6 6 6-2.69 6-6-2.69-6-6-6z"
              : "M12 5.5c-3.31 0-6 2.69-6 6s2.69 6 6 6 6-2.69 6-6-2.69-6-6-6zm0 10c-2.21 0-4-1.79-4-4s1.79-4 4-4 4 1.79 4 4-1.79 4-4 4z"
          }
        />
      </>
    </NavSvg>
  );
}

/** @deprecated 日历图标；当下已改用 IconSunny */
export function IconCalendar({ filled }) {
  return <IconSunny filled={filled} />;
}

export function IconEdit({ filled }) {
  return (
    <NavSvg>
      <path
        fill="currentColor"
        d={
          filled
            ? "M3 17.25V21h3.75L17.81 9.94l-3.75-3.75L3 17.25zM20.71 7.04c.39-.39.39-1.02 0-1.41l-2.34-2.34a.9959.9959 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z"
            : "M14.06 9.02l.92.92L5.92 19H5v-.92l9.06-9.06M17.66 3c-.25 0-.51.1-.7.29l-1.83 1.83 3.75 3.75 1.83-1.83c.39-.39.39-1.02 0-1.41l-2.34-2.34c-.2-.2-.45-.29-.71-.29zm-3.6 3.19L3 17.25V21h3.75L17.81 9.94l-3.75-3.75z"
        }
      />
    </NavSvg>
  );
}

/** 其他 — Icons.more_horiz */
export function IconMore() {
  return (
    <NavSvg>
      <path
        fill="currentColor"
        d="M6 10c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm12 0c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2zm-6 0c-1.1 0-2 .9-2 2s.9 2 2 2 2-.9 2-2-.9-2-2-2z"
      />
    </NavSvg>
  );
}

/** 竖三点 — more_vert（阅读页更多菜单） */
export function IconMoreVert() {
  return (
    <StrokeSvg size={20}>
      <circle cx="12" cy="5" r="1.2" fill="currentColor" stroke="none" />
      <circle cx="12" cy="12" r="1.2" fill="currentColor" stroke="none" />
      <circle cx="12" cy="19" r="1.2" fill="currentColor" stroke="none" />
    </StrokeSvg>
  );
}

/** 注音 — 圆圈「拼」 */
export function IconPinyin() {
  return (
    <svg
      className="stroke-icon"
      viewBox="0 0 24 24"
      width="22"
      height="22"
      aria-hidden
      focusable="false"
    >
      <circle
        cx="12"
        cy="12"
        r="9"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
      />
      <text
        x="12"
        y="12.5"
        textAnchor="middle"
        dominantBaseline="middle"
        fontSize="10"
        fontWeight="600"
        fill="currentColor"
        stroke="none"
      >
        拼
      </text>
    </svg>
  );
}

/** 朗读 */
export function IconSpeaker() {
  return (
    <StrokeSvg size={20}>
      <path d="M4 9.5v5h3.2L12 18.5v-13L7.2 9.5H4z" />
      <path d="M15.2 9.2a3.2 3.2 0 0 1 0 5.6" />
      <path d="M17.4 7a5.5 5.5 0 0 1 0 10" />
    </StrokeSvg>
  );
}

/** 抄写 — 铅笔 */
export function IconCopyWrite() {
  return (
    <StrokeSvg size={20}>
      <path d="M4 20h4.2L18.5 9.7l-4.2-4.2L4 15.8V20z" />
      <path d="m13.2 6.6 4.2 4.2" />
    </StrokeSvg>
  );
}

/** 编辑 — 方框 + 笔 */
export function IconEditStroke() {
  return (
    <StrokeSvg size={20}>
      <path d="M11 4.5H6A1.5 1.5 0 0 0 4.5 6v12A1.5 1.5 0 0 0 6 19.5h12a1.5 1.5 0 0 0 1.5-1.5v-5" />
      <path d="M17.6 3.9a1.8 1.8 0 0 1 2.5 2.5L12 14.5l-3.3.8.8-3.3 8.1-8.1z" />
    </StrokeSvg>
  );
}

/** 删除 — 垃圾桶 */
export function IconTrash() {
  return (
    <StrokeSvg size={20}>
      <path d="M4.5 6.5h15" />
      <path d="M9.5 6.5V4.8c0-.4.3-.8.8-.8h3.4c.5 0 .8.4.8.8v1.7" />
      <path d="M6.5 6.5l.9 12.1c.1.8.7 1.4 1.5 1.4h6.2c.8 0 1.4-.6 1.5-1.4l.9-12.1" />
      <path d="M10 10.5v6M14 10.5v6" />
    </StrokeSvg>
  );
}

/** 置顶 — 图钉 */
export function IconPin({ filled }) {
  return (
    <svg
      className="stroke-icon"
      viewBox="0 0 24 24"
      width="18"
      height="18"
      fill={filled ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      focusable="false"
    >
      <path d="M9 3.5h6l-1 5.5 3.5 3.5v1.5h-11v-1.5L10 9 9 3.5z" />
      <path d="M12 14v6.5" fill="none" />
    </svg>
  );
}

/** 办结 — 圆圈里打勾；filled 为实心黑底白勾 */
export function IconDoneCheck({ filled }) {
  return (
    <svg
      className="stroke-icon"
      viewBox="0 0 24 24"
      width="18"
      height="18"
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      focusable="false"
    >
      <circle
        cx="12"
        cy="12"
        r="8.5"
        stroke="currentColor"
        strokeWidth="1.7"
        fill={filled ? "currentColor" : "none"}
      />
      <path
        d="m8.3 12.2 2.6 2.6 4.9-5.3"
        stroke={filled ? "#fff" : "currentColor"}
        strokeWidth="1.9"
      />
    </svg>
  );
}

/** 留言气泡 */
export function IconComment() {
  return (
    <StrokeSvg size={20}>
      <path d="M5 6.5h14a1.5 1.5 0 0 1 1.5 1.5v7a1.5 1.5 0 0 1-1.5 1.5H11l-4 3v-3H5A1.5 1.5 0 0 1 3.5 15V8A1.5 1.5 0 0 1 5 6.5z" />
    </StrokeSvg>
  );
}

/** 分享 */
export function IconShare() {
  return (
    <StrokeSvg size={20}>
      <circle cx="18" cy="5.5" r="2.2" />
      <circle cx="6" cy="12" r="2.2" />
      <circle cx="18" cy="18.5" r="2.2" />
      <path d="m8 11 8-4.5M8 13l8 4.5" />
    </StrokeSvg>
  );
}

/** 记持 / 新建 — Icons.add */
export function IconPlus() {
  return (
    <NavSvg>
      <path
        fill="currentColor"
        d="M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z"
      />
    </NavSvg>
  );
}

/**
 * 描边图标（侧栏 / 内容区顶栏）。暂用占位造型，后续可整体替换为自有设计。
 */
function StrokeSvg({ children, size = 22 }) {
  return (
    <svg
      className="stroke-icon"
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
    >
      {children}
    </svg>
  );
}

/** 登录 — 圆圈人像 */
export function IconLogin() {
  return (
    <StrokeSvg>
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="10" r="3" />
      <path d="M6.2 18.6c1.3-2.2 3.4-3.6 5.8-3.6s4.5 1.4 5.8 3.6" />
    </StrokeSvg>
  );
}

/** 注册 — 人像 + 加号 */
export function IconRegister() {
  return (
    <StrokeSvg>
      <circle cx="10" cy="8" r="3.5" />
      <path d="M3.5 19.5c.8-3.3 3.4-5.5 6.5-5.5s5.7 2.2 6.5 5.5" />
      <path d="M19 7.5v6M16 10.5h6" />
    </StrokeSvg>
  );
}

/** 下载 App — 向下箭头入托盘 */
export function IconDownload() {
  return (
    <StrokeSvg>
      <path d="M12 4v11" />
      <path d="m7.5 10.5 4.5 4.5 4.5-4.5" />
      <path d="M5 19.5h14" />
    </StrokeSvg>
  );
}

/** 侧栏展开 / 收起 — 两道横杠 */
export function IconSideToggle() {
  return (
    <StrokeSvg>
      <path d="M5 9h14" />
      <path d="M5 15h8" />
    </StrokeSvg>
  );
}

/** 返回 — 回转箭头 */
export function IconBack() {
  return (
    <StrokeSvg>
      <path d="m10 6-6 6 6 6" />
      <path d="M4 12h9a7 7 0 0 1 7 7" />
    </StrokeSvg>
  );
}

export function IconSearch() {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16">
      <circle cx="11" cy="11" r="6" stroke="currentColor" fill="none" strokeWidth="1.7" />
      <path
        d="m16 16 4 4"
        stroke="currentColor"
        fill="none"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
    </svg>
  );
}

export function IconHeart({ filled }) {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16">
      <path
        d="M12 20s-7-4.4-7-9a4 4 0 0 1 7-2.5A4 4 0 0 1 19 11c0 4.6-7 9-7 9z"
        fill={filled ? "currentColor" : "none"}
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function IconStar({ filled }) {
  return (
    <svg viewBox="0 0 24 24" width="16" height="16">
      <path
        d="m12 3 2.4 5.4 5.9.6-4.5 3.9 1.4 5.7L12 15.8 6.8 18.6l1.4-5.7L3.7 9l5.9-.6L12 3z"
        fill={filled ? "currentColor" : "none"}
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function IconAi() {
  return (
    <svg viewBox="0 0 24 24">
      <path d="M12 3v3M12 18v3M3 12h3M18 12h3" />
      <circle cx="12" cy="12" r="5" />
    </svg>
  );
}

export function IconEye({ off = false }) {
  if (off) {
    return (
      <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden>
        <path
          d="M3 3l18 18"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
        />
        <path
          d="M10.6 10.6a2 2 0 0 0 2.8 2.8"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
        />
        <path
          d="M9.9 5.1A10.5 10.5 0 0 1 12 5c5 0 9.3 3.1 11 7-0.5 1.2-1.3 2.4-2.3 3.4M6.1 6.1C4.2 7.4 2.7 9.1 2 12c1.7 3.9 6 7 10 7 1.4 0 2.8-.3 4-.8"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
        />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden>
      <path
        d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
      <circle
        cx="12"
        cy="12"
        r="3"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
      />
    </svg>
  );
}
