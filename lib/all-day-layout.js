import { expandOccurrences, isRecurringFreq } from "./note-recur";
import {
  noteScheduleDuration,
  occurrenceDisplaySpan,
  overrideFor,
} from "./recur-exceptions";

function dayOnly(t) {
  const d = t instanceof Date ? t : new Date(t);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function beforeDay(a, b) {
  return dayOnly(a).getTime() < dayOnly(b).getTime();
}

function afterDay(a, b) {
  return dayOnly(a).getTime() > dayOnly(b).getTime();
}

function sameDay(a, b) {
  return dayOnly(a).getTime() === dayOnly(b).getTime();
}

function tryAddAllDay(out, n, seriesAt, from, to) {
  const span = occurrenceDisplaySpan(n, seriesAt);
  const startD = dayOnly(span.start);
  let endD = dayOnly(new Date(span.end.getTime() - 1));
  if (beforeDay(endD, startD)) endD = startD;
  const crosses = afterDay(endD, startD);
  if (!span.allDay && !crosses) return;
  // 与可见窗相交（起点在窗外、尾巴仍盖住本屏的也要保留）
  if (afterDay(startD, to) || beforeDay(endD, from)) return;
  const ov = overrideFor(n.recurExceptions, seriesAt);
  const title =
    (ov?.title && String(ov.title).trim()) ||
    String(n.title || "").trim() ||
    "践行";
  out.push({
    note: n,
    seriesAt,
    startDay: startD,
    endDay: endD,
    title,
  });
}

/**
 * @returns {{ note, seriesAt, startDay, endDay, title }[]}
 */
export function collectAllDayEvents(notes, days) {
  if (!days?.length) return [];
  const from = dayOnly(days[0]);
  const to = dayOnly(days[days.length - 1]);
  const expandTo = new Date(
    to.getFullYear(),
    to.getMonth(),
    to.getDate(),
    23,
    59,
    59,
  );
  const out = [];
  for (const n of notes || []) {
    const k = n?.kind;
    if ((k !== "practice" && k !== "schedule") || !n.scheduleAt) continue;
    const start = new Date(n.scheduleAt);
    if (Number.isNaN(start.getTime())) continue;

    // 一次性：不依赖展开窗，避免跨天事件起点已滑出屏幕就丢条
    if (!isRecurringFreq(n.recurFreq)) {
      tryAddAllDay(out, n, start, from, to);
      continue;
    }

    const durMs = noteScheduleDuration(n);
    const spanDays = Math.max(1, Math.round(durMs / 86400000));
    const expandFrom = new Date(from.getTime() - (spanDays + 1) * 86400000);
    const occ = expandOccurrences(n, { from: expandFrom, to: expandTo });
    for (const seriesAt of occ) {
      tryAddAllDay(out, n, seriesAt, from, to);
    }
  }
  out.sort(
    (a, b) => a.startDay - b.startDay || a.endDay - b.endDay,
  );
  return out;
}

/**
 * @param {number|null|undefined} maxLanes
 */
export function layoutAllDayEvents(events, days, maxLanes) {
  if (!days?.length) {
    return { visible: [], overflowByDay: [], totalLanes: 0 };
  }
  const n = days.length;
  const laneEnds = [];
  const laid = [];
  for (const e of events || []) {
    let sc = 0;
    while (sc < n && beforeDay(days[sc], e.startDay)) sc += 1;
    if (sc >= n) continue;
    if (beforeDay(e.startDay, days[0])) sc = 0;
    let ec = n - 1;
    for (let i = n - 1; i >= 0; i--) {
      if (!afterDay(days[i], e.endDay)) {
        ec = i;
        break;
      }
    }
    if (ec < sc) continue;
    let lane = -1;
    for (let i = 0; i < laneEnds.length; i++) {
      if (laneEnds[i] <= sc) {
        lane = i;
        laneEnds[i] = ec + 1;
        break;
      }
    }
    if (lane < 0) {
      lane = laneEnds.length;
      laneEnds.push(ec + 1);
    }
    laid.push({ event: e, lane, startCol: sc, endCol: ec });
  }
  const overflowByDay = Array.from({ length: n }, () => 0);
  const visible = [];
  for (const item of laid) {
    if (maxLanes != null && item.lane >= maxLanes) {
      for (let c = item.startCol; c <= item.endCol; c++) overflowByDay[c] += 1;
    } else {
      visible.push(item);
    }
  }
  return { visible, overflowByDay, totalLanes: laneEnds.length };
}

export { dayOnly, sameDay };
