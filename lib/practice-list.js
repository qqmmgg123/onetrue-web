import {
  expandOccurrences,
  isRecurringFreq,
  lastOccurrenceBefore,
  nextOccurrenceAfter,
  occurrenceCoversDay,
  occurrencesOnDay,
} from "./note-recur";
import {
  parseCompletedOccurrences,
  samePracticeOccurrence,
} from "./practice-completions";
import { occurrenceDisplaySpan } from "./recur-exceptions";

/** 与 App memo_sort 对齐的当下列表分栏。 */

export const PRACTICE_LIST_TODAY = "today";
/** 已排期、开始日在明日及以后 */
export const PRACTICE_LIST_NOT_STARTED = "not_started";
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

function noteCompletions(n) {
  return parseCompletedOccurrences(n?.completedOccurrences);
}

/** 跨天卡片：几号到几号，不带 00:00 */
export function formatAllDayRange(start, endExclusive, now = new Date()) {
  const a = dayOnly(start);
  const end = endExclusive instanceof Date ? endExclusive : new Date(endExclusive);
  const lastMs = end.getTime() > a.getTime() ? end.getTime() - 1 : a.getTime();
  const b = dayOnly(new Date(lastMs));
  const one = (d) =>
    d.getFullYear() === now.getFullYear()
      ? `${d.getMonth() + 1}月${d.getDate()}日`
      : `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`;
  if (a.getTime() === b.getTime()) return one(a);
  return `${one(a)} – ${one(b)}`;
}

/** 一次性排期相对今天：跨天看区间 */
function onceScheduleBucket(n, local, today) {
  const span = occurrenceDisplaySpan(n, local);
  if (span.allDay) {
    const startDay = dayOnly(span.start);
    const endEx = dayOnly(span.end);
    if (today.getTime() < startDay.getTime()) return PRACTICE_LIST_NOT_STARTED;
    if (today.getTime() >= endEx.getTime()) return PRACTICE_LIST_EXPIRED;
    return PRACTICE_LIST_TODAY;
  }
  const day = dayOnly(span.start);
  if (day.getTime() === today.getTime()) return PRACTICE_LIST_TODAY;
  if (day.getTime() > today.getTime()) return PRACTICE_LIST_NOT_STARTED;
  return PRACTICE_LIST_EXPIRED;
}

export function matchesPracticeListMode(n, mode, now = new Date()) {
  if (!isPractice(n)) return false;
  const today = dayOnly(now);
  const at = localSchedule(n);
  const occs = noteCompletions(n);
  switch (mode) {
    case PRACTICE_LIST_TODAY:
      if (n.completedAt || !at) return false;
      if (isRecurringFreq(n.recurFreq)) {
        return occurrencesOnDay(n, today).length > 0;
      }
      return onceScheduleBucket(n, at, today) === PRACTICE_LIST_TODAY;
    case PRACTICE_LIST_NOT_STARTED: {
      if (n.completedAt || !at) return false;
      if (isRecurringFreq(n.recurFreq)) {
        // 跨天进行中 → 今日，勿把明年算成未开始
        if (occurrencesOnDay(n, today).length > 0) return false;
        const anchor = new Date(today.getTime() + 24 * 3600 * 1000 - 60 * 1000);
        const next = nextOccurrenceAfter(n, anchor);
        return Boolean(next && dayOnly(next).getTime() > today.getTime());
      }
      return onceScheduleBucket(n, at, today) === PRACTICE_LIST_NOT_STARTED;
    }
    case PRACTICE_LIST_EXPIRED:
      if (n.completedAt || !at) return false;
      if (isRecurringFreq(n.recurFreq)) {
        const missed = lastOccurrenceBefore(n, today);
        if (!missed) return false;
        if (occurrenceCoversDay(n, missed, today)) return false;
        return true;
      }
      return onceScheduleBucket(n, at, today) === PRACTICE_LIST_EXPIRED;
    case PRACTICE_LIST_UNSCHEDULED:
      return !n.completedAt && !n.scheduleAt;
    case PRACTICE_LIST_COMPLETED:
      return Boolean(n.completedAt) || occs.length > 0;
    default:
      return !n.scheduleAt;
  }
}

/** 今日列表：结束时间已过 → 「已过点」（跨天按 span.end） */
export function practicePastPoint(occurrenceAt, mode, note, now = new Date()) {
  if (mode !== PRACTICE_LIST_TODAY || !occurrenceAt) return false;
  const span = occurrenceDisplaySpan(note || {}, occurrenceAt);
  return span.end.getTime() <= now.getTime();
}

/** 置顶优先，再按排期升序 */
export function comparePracticeScheduleItems(a, b) {
  const pa = Boolean(a?.note?.pinnedAt);
  const pb = Boolean(b?.note?.pinnedAt);
  if (pa !== pb) return pa ? -1 : 1;
  if (pa) {
    const c = String(b.note.pinnedAt || "").localeCompare(
      String(a.note.pinnedAt || ""),
    );
    if (c) return c;
  }
  const sa = a?.occurrenceAt ? new Date(a.occurrenceAt).getTime() : 0;
  const sb = b?.occurrenceAt ? new Date(b.occurrenceAt).getTime() : 0;
  if (sa !== sb) return sa - sb;
  return compareMemosForList(a.note, b.note);
}

function isRecurringPractice(n) {
  return isPractice(n) && n.scheduleAt && isRecurringFreq(n.recurFreq);
}

function compareCompletedItems(a, b) {
  const ca = a.itemCompletedAt
    ? new Date(a.itemCompletedAt).getTime()
    : a.note.completedAt
      ? new Date(a.note.completedAt).getTime()
      : 0;
  const cb = b.itemCompletedAt
    ? new Date(b.itemCompletedAt).getTime()
    : b.note.completedAt
      ? new Date(b.note.completedAt).getTime()
      : 0;
  if (ca !== cb) return cb - ca;
  return compareMemosForList(a.note, b.note);
}

/** { note, occurrenceAt, itemCompletedAt?, seriesEnded? } */
export function practiceListItems(notes, mode, now = new Date()) {
  const today = dayOnly(now);
  const items = [];
  for (const n of notes || []) {
    if (!isPractice(n)) continue;
    const occs = noteCompletions(n);
    if (mode === PRACTICE_LIST_COMPLETED) {
      for (const c of occs) {
        items.push({
          note: n,
          occurrenceAt: c.occurrenceAt,
          itemCompletedAt: c.completedAt,
          seriesEnded: false,
        });
      }
      if (n.completedAt) {
        const recurring = isRecurringFreq(n.recurFreq);
        if (!recurring || occs.length === 0) {
          items.push({
            note: n,
            occurrenceAt: n.scheduleAt ? new Date(n.scheduleAt) : null,
            itemCompletedAt: new Date(n.completedAt),
            seriesEnded: recurring,
          });
        } else {
          items.push({
            note: n,
            occurrenceAt: null,
            itemCompletedAt: new Date(n.completedAt),
            seriesEnded: true,
          });
        }
      }
      continue;
    }
    if (mode === PRACTICE_LIST_UNSCHEDULED) {
      if (!n.completedAt && !n.scheduleAt) {
        items.push({ note: n, occurrenceAt: null });
      }
      continue;
    }
    if (n.completedAt || !n.scheduleAt) continue;
    if (!isRecurringPractice(n)) {
      const at = localSchedule(n);
      if (!at) continue;
      if (onceScheduleBucket(n, at, today) === mode) {
        items.push({ note: n, occurrenceAt: at });
      }
      continue;
    }
    if (mode === PRACTICE_LIST_TODAY) {
      const occ = occurrencesOnDay(n, today);
      for (const at of occ) {
        if (occs.some((c) => samePracticeOccurrence(c.occurrenceAt, at))) {
          continue;
        }
        items.push({ note: n, occurrenceAt: at });
      }
    } else if (mode === PRACTICE_LIST_NOT_STARTED) {
      if (occurrencesOnDay(n, today).length > 0) continue;
      const anchor = new Date(today.getTime() + 24 * 3600 * 1000 - 60 * 1000);
      const next = nextOccurrenceAfter(n, anchor);
      if (
        next &&
        dayOnly(next).getTime() > today.getTime() &&
        !occs.some((c) => samePracticeOccurrence(c.occurrenceAt, next))
      ) {
        items.push({ note: n, occurrenceAt: next });
      }
    } else if (mode === PRACTICE_LIST_EXPIRED) {
      const missed = lastOccurrenceBefore(n, today);
      if (
        missed &&
        !occurrenceCoversDay(n, missed, today) &&
        !occs.some((c) => samePracticeOccurrence(c.occurrenceAt, missed))
      ) {
        items.push({ note: n, occurrenceAt: missed });
      }
    }
  }
  if (mode === PRACTICE_LIST_COMPLETED) {
    items.sort(compareCompletedItems);
  } else if (
    mode === PRACTICE_LIST_TODAY ||
    mode === PRACTICE_LIST_NOT_STARTED ||
    mode === PRACTICE_LIST_EXPIRED
  ) {
    items.sort(comparePracticeScheduleItems);
  } else {
    items.sort((a, b) => compareMemosForList(a.note, b.note));
  }
  return items;
}

export function sortPracticeList(notes, mode, now = new Date()) {
  return practiceListItems(notes, mode, now).map((item) => item.note);
}

export function practiceFootTime(n, mode, formatWhen, occurrenceAt, item) {
  if (mode === PRACTICE_LIST_COMPLETED) {
    const doneAt = item?.itemCompletedAt || n.completedAt;
    if (item?.seriesEnded && doneAt) {
      return `结束周期 ${formatWhen(doneAt)}`;
    }
    if (occurrenceAt && doneAt) {
      return `${formatWhen(occurrenceAt)} · 已办结`;
    }
    if (doneAt) return `办结 ${formatWhen(doneAt)}`;
  }
  const showSchedule =
    mode === PRACTICE_LIST_TODAY ||
    mode === PRACTICE_LIST_NOT_STARTED ||
    mode === PRACTICE_LIST_EXPIRED;
  const seriesAt = occurrenceAt || n.scheduleAt;
  if (showSchedule && seriesAt) {
    const span = occurrenceDisplaySpan(n, seriesAt);
    if (span.allDay) return formatAllDayRange(span.start, span.end);
    const mins = (span.end.getTime() - span.start.getTime()) / 60000;
    if (mins >= 1) return `${formatWhen(span.start)} – ${formatWhen(span.end)}`;
    return formatWhen(span.start);
  }
  return formatWhen(n.updatedAt);
}

export function practiceEmptyHint(mode) {
  switch (mode) {
    case PRACTICE_LIST_TODAY:
      return "今日暂无排期践行";
    case PRACTICE_LIST_NOT_STARTED:
      return "没有未开始的践行";
    case PRACTICE_LIST_EXPIRED:
      return "没有已过期的践行";
    case PRACTICE_LIST_COMPLETED:
      return "还没有已办结的践行";
    default:
      return "暂无践行。点「＋ 添加践行」新建（须排期）。";
  }
}

function isThought(n) {
  return n?.kind === "thought";
}

/** 念池：念头，以及放入念池的文章/践行。 */
function inPoolList(n) {
  return isThought(n) || Boolean(n?.inPool);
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
  const list = (notes || []).filter(inPoolList);
  list.sort(compareThoughtsForList);
  return list;
}
