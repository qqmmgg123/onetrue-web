/** 与 App memo_sort 对齐的当下列表分栏。 */

export const PRACTICE_LIST_TODAY = "today";
export const PRACTICE_LIST_EXPIRED = "expired";
export const PRACTICE_LIST_UNSCHEDULED = "unscheduled";
export const PRACTICE_LIST_COMPLETED = "completed";

function isPractice(n) {
  const k = n?.kind;
  return k === "practice" || k === "memo" || k === "schedule";
}

function dayOnly(d) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function localSchedule(n) {
  if (!n?.scheduleAt) return null;
  const t = new Date(n.scheduleAt);
  return Number.isNaN(t.getTime()) ? null : t;
}

function memoGroup(n) {
  if (n.completedAt) return 2;
  if (n.pinnedAt) return 0;
  return 1;
}

export function compareMemosForList(a, b) {
  const ga = memoGroup(a);
  const gb = memoGroup(b);
  if (ga !== gb) return ga - gb;
  if (ga === 0) {
    const c = String(b.pinnedAt || "").localeCompare(String(a.pinnedAt || ""));
    if (c) return c;
  } else if (ga === 2) {
    const c = String(a.completedAt || "").localeCompare(
      String(b.completedAt || ""),
    );
    if (c) return c;
  }
  const u = String(b.updatedAt || "").localeCompare(String(a.updatedAt || ""));
  if (u) return u;
  return String(b.id || "").localeCompare(String(a.id || ""));
}

function compareByScheduleAt(a, b) {
  const sa = localSchedule(a);
  const sb = localSchedule(b);
  if (sa && sb) {
    const c = sa.getTime() - sb.getTime();
    if (c) return c;
  }
  return compareMemosForList(a, b);
}

export function matchesPracticeListMode(n, mode, now = new Date()) {
  if (!isPractice(n)) return false;
  const today = dayOnly(now);
  const at = localSchedule(n);
  switch (mode) {
    case PRACTICE_LIST_TODAY:
      if (n.completedAt || !at) return false;
      return dayOnly(at).getTime() === today.getTime();
    case PRACTICE_LIST_EXPIRED:
      if (n.completedAt || !at) return false;
      return dayOnly(at).getTime() < today.getTime();
    case PRACTICE_LIST_UNSCHEDULED:
      return !n.completedAt && !n.scheduleAt;
    case PRACTICE_LIST_COMPLETED:
      return Boolean(n.completedAt);
    default:
      return !n.scheduleAt;
  }
}

export function sortPracticeList(notes, mode, now = new Date()) {
  const list = (notes || []).filter((n) =>
    matchesPracticeListMode(n, mode, now),
  );
  if (mode === PRACTICE_LIST_TODAY || mode === PRACTICE_LIST_EXPIRED) {
    list.sort(compareByScheduleAt);
  } else {
    list.sort(compareMemosForList);
  }
  return list;
}

export function practiceFootTime(n, mode, formatWhen) {
  const showSchedule =
    mode === PRACTICE_LIST_TODAY ||
    mode === PRACTICE_LIST_EXPIRED ||
    (mode === PRACTICE_LIST_COMPLETED && n.scheduleAt);
  if (showSchedule && n.scheduleAt) return formatWhen(n.scheduleAt);
  if (mode === PRACTICE_LIST_COMPLETED && n.completedAt) {
    return `办结 ${formatWhen(n.completedAt)}`;
  }
  return formatWhen(n.updatedAt);
}

export function practiceEmptyHint(mode) {
  switch (mode) {
    case PRACTICE_LIST_TODAY:
      return "今日暂无排期践行";
    case PRACTICE_LIST_EXPIRED:
      return "没有已过期的践行";
    case PRACTICE_LIST_COMPLETED:
      return "还没有已办结的践行";
    default:
      return "还没有未排期的践行。点左侧「＋ 添加践行」新建一条。";
  }
}

function isThought(n) {
  return n?.kind === "thought";
}

/** 念池：置顶优先，其余按更新时间；无办结分组。 */
export function compareThoughtsForList(a, b) {
  const pa = Boolean(a?.pinnedAt);
  const pb = Boolean(b?.pinnedAt);
  if (pa !== pb) return pa ? -1 : 1;
  if (pa) {
    const c = String(b.pinnedAt || "").localeCompare(String(a.pinnedAt || ""));
    if (c) return c;
  }
  const u = String(b.updatedAt || "").localeCompare(String(a.updatedAt || ""));
  if (u) return u;
  return String(b.id || "").localeCompare(String(a.id || ""));
}

export function sortThoughtsForList(notes) {
  const list = (notes || []).filter(isThought);
  list.sort(compareThoughtsForList);
  return list;
}
