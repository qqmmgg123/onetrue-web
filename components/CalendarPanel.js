"use client";

/**
 * 对齐 App `lib/ui/calendar_page.dart`：
 * - 右侧：宽屏周历 / 窄屏三日，时段 06–23
 * - 左侧侧栏：迷你月历 + 当天日常（Zoom 式布局）
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  CAL_EVENT_GUTTER_PX,
  CAL_SNAP_MIN,
  applyOptimisticMoves,
  layoutCalendarEvents,
  occKey,
  resolveCalendarSnap,
} from "../lib/calendar-layout";
import {
  collectAllDayEvents,
  layoutAllDayEvents,
} from "../lib/all-day-layout";
import { displayTitle, formatWhen } from "../lib/format";
import { expandOccurrences } from "../lib/note-recur";
import { resolvePracticeStyle } from "../lib/practice-style-color";
import { occurrenceDisplaySpan } from "../lib/recur-exceptions";

const HOUR_START = 0;
const HOUR_END = 23;
const ROW_H = 48;
const ALL_DAY_LANE_H = 22;
const ALL_DAY_COLLAPSED = 2;
const WD = ["一", "二", "三", "四", "五", "六", "日"];

function isTimedSameDay(note, at) {
  const span = occurrenceDisplaySpan(note, at);
  if (span.allDay) return false;
  const startD = dateOnly(span.start);
  const endD = dateOnly(new Date(span.end.getTime() - 1));
  return endD.getTime() <= startD.getTime();
}

export function dateOnly(d) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function dateKey(d) {
  return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
}

function sameDay(a, b) {
  return dateKey(a) === dateKey(b);
}

function startOfMonth(d) {
  return new Date(d.getFullYear(), d.getMonth(), 1);
}

function addMonths(d, n) {
  return new Date(d.getFullYear(), d.getMonth() + n, 1);
}

function startOfWeek(d) {
  const x = dateOnly(d);
  const pad = (x.getDay() + 6) % 7;
  x.setDate(x.getDate() - pad);
  return x;
}

function addDays(d, n) {
  const x = dateOnly(d);
  x.setDate(x.getDate() + n);
  return x;
}

function slotAt(day, hour) {
  return new Date(day.getFullYear(), day.getMonth(), day.getDate(), hour, 0, 0);
}

/** 仅日程展开重复实例 */
function notesByDay(notes, from, to) {
  const map = {};
  const windowFrom =
    from || new Date(new Date().getFullYear() - 1, 0, 1);
  const windowTo = to || new Date(new Date().getFullYear() + 2, 11, 31);
  for (const n of notes || []) {
    if (
      (n.kind === "practice" || n.kind === "schedule") &&
      n.scheduleAt
    ) {
      const occ = expandOccurrences(n, { from: windowFrom, to: windowTo });
      for (const at of occ) {
        const k = dateKey(at);
        if (!map[k]) map[k] = [];
        map[k].push({ note: n, at });
      }
    }
  }
  for (const k of Object.keys(map)) {
    map[k].sort((a, b) => a.at - b.at);
  }
  return map;
}

function useLongPress(onLong, ms = 450) {
  const timer = useRef(null);
  const armed = useRef(false);
  const clear = () => {
    if (timer.current) {
      window.clearTimeout(timer.current);
      timer.current = null;
    }
  };
  return {
    onPointerDown(e) {
      if (e.pointerType === "mouse" && e.button !== 0) return;
      armed.current = false;
      clear();
      timer.current = window.setTimeout(() => {
        armed.current = true;
        onLong?.();
      }, ms);
    },
    onPointerUp: clear,
    onPointerLeave: clear,
    onPointerCancel: clear,
    wasLong() {
      const v = armed.current;
      armed.current = false;
      return v;
    },
  };
}

function EventChip({
  laid,
  fading,
  onTapNote,
  onDragPointerDown,
  onDragPointerMove,
  onDragPointerUp,
  onDragPointerCancel,
}) {
  const { data, startMin, endMin, leftFrac, widthFrac } = laid;
  const { note, at } = data;
  const top = (startMin / 60 - HOUR_START) * ROW_H;
  const maxH = (HOUR_END - HOUR_START + 1) * ROW_H;
  const height = Math.min(
    maxH,
    Math.max(22, ((endMin - startMin) / 60) * ROW_H - 4),
  );
  const gutter = CAL_EVENT_GUTTER_PX;

  const tok = resolvePracticeStyle(note?.styleColor);
  const style = {
    top,
    height,
    left: `calc((100% - ${gutter}px) * ${leftFrac} + 2px)`,
    width: `calc((100% - ${gutter}px) * ${widthFrac} - 4px)`,
    right: "auto",
    opacity: fading ? 0.28 : undefined,
    background: tok.calFill,
    color: tok.calText,
    border: `1px solid ${tok.calBorder}`,
  };

  return (
    <button
      type="button"
      className={`cal-event-chip${fading ? " dragging" : ""}`}
      style={style}
      title={displayTitle(note.title, note.body)}
      onPointerDown={(e) => onDragPointerDown?.(e, { note, at, startMin, endMin })}
      onPointerMove={(e) => onDragPointerMove?.(e)}
      onPointerUp={(e) => onDragPointerUp?.(e, { note, at })}
      onPointerCancel={(e) => onDragPointerCancel?.(e)}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
    >
      {displayTitle(note.title, note.body)}
    </button>
  );
}

function DayColumn({
  day,
  today,
  now,
  events,
  preview,
  dragOccKey,
  onTapSlot,
  onLongPressSlot,
  onTapNote,
  onDragPointerDown,
  onDragPointerMove,
  onDragPointerUp,
  onDragPointerCancel,
}) {
  const hours = [];
  for (let h = HOUR_START; h <= HOUR_END; h++) hours.push(h);
  const maxH = hours.length * ROW_H;

  const visible = (events || []).filter(({ note, at }) => {
    if (!isTimedSameDay(note, at)) return false;
    const span = occurrenceDisplaySpan(note, at);
    const h = span.start.getHours();
    return h >= HOUR_START && h <= HOUR_END;
  });
  const laid = layoutCalendarEvents(visible, {
    startMinuteOf: (e) => {
      const span = occurrenceDisplaySpan(e.note, e.at);
      return span.start.getHours() * 60 + span.start.getMinutes();
    },
    durationMinuteOf: (e) => {
      const span = occurrenceDisplaySpan(e.note, e.at);
      const mins = Math.round((span.end - span.start) / 60000);
      return Math.max(15, Math.min(24 * 60, mins || 60));
    },
  });

  const showPreview =
    preview && preview.dayKey === dateKey(day) && preview.startMin != null;
  const previewTop = showPreview
    ? (preview.startMin / 60 - HOUR_START) * ROW_H
    : 0;
  const previewH = showPreview
    ? Math.min(
        maxH,
        Math.max(22, ((preview.durationMin || 60) / 60) * ROW_H - 4),
      )
    : 0;

  const isToday = sameDay(day, today);
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const showNow =
    isToday && nowMin >= HOUR_START * 60 && nowMin <= HOUR_END * 60 + 59;

  return (
    <div className="cal-day-col" data-day={day.toISOString()}>
      {hours.map((h) => (
        <HourCell
          key={h}
          day={day}
          hour={h}
          onTapSlot={onTapSlot}
          onLongPressSlot={onLongPressSlot}
        />
      ))}
      {laid.map((item) => {
        const key = occKey(item.data.note.id, item.data.at);
        return (
          <EventChip
            key={key}
            laid={item}
            fading={dragOccKey === key}
            onTapNote={onTapNote}
            onDragPointerDown={onDragPointerDown}
            onDragPointerMove={onDragPointerMove}
            onDragPointerUp={onDragPointerUp}
            onDragPointerCancel={onDragPointerCancel}
          />
        );
      })}
      {showPreview ? (
        <div
          className="cal-event-chip cal-event-preview"
          style={{
            top: previewTop,
            height: previewH,
            left: 2,
            right: CAL_EVENT_GUTTER_PX,
            width: "auto",
          }}
        >
          {preview.title}
        </div>
      ) : null}
      {showNow ? (
        <div
          className="cal-now-line"
          style={{ top: (nowMin / 60 - HOUR_START) * ROW_H - 4 }}
          aria-hidden
        >
          <i className="cal-now-dot" />
          <span className="cal-now-bar" />
        </div>
      ) : null}
    </div>
  );
}

function HourCell({ day, hour, onTapSlot, onLongPressSlot }) {
  const lp = useLongPress(() => onLongPressSlot?.(slotAt(day, hour)));
  return (
    <div
      className="cal-hour-cell"
      style={{ height: ROW_H }}
      {...lp}
      onClick={() => {
        if (lp.wasLong()) return;
        onTapSlot?.(slotAt(day, hour));
      }}
      onContextMenu={(e) => {
        e.preventDefault();
        onLongPressSlot?.(slotAt(day, hour));
      }}
    />
  );
}

function WeekTimeline({
  days,
  selected,
  today,
  notes = [],
  byDay,
  onSelectDay,
  onTapSlot,
  onLongPressSlot,
  onTapNote,
  onCommitMove,
}) {
  const hours = [];
  for (let h = HOUR_START; h <= HOUR_END; h++) hours.push(h);
  const gridH = hours.length * ROW_H;
  const bodyRef = useRef(null);
  const dragRef = useRef(null);
  const [preview, setPreview] = useState(null);
  const [allDayExpanded, setAllDayExpanded] = useState(false);
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 60000);
    return () => window.clearInterval(id);
  }, []);

  // 宽屏周历 ↔ 窄屏三日切换时收起，避免 lane 错位
  useEffect(() => {
    setAllDayExpanded(false);
  }, [days.length, days[0]?.getTime?.()]);

  const allDayEvents = useMemo(
    () => collectAllDayEvents(notes, days),
    [notes, days],
  );
  const allDayLaid = useMemo(
    () =>
      layoutAllDayEvents(
        allDayEvents,
        days,
        allDayExpanded ? null : ALL_DAY_COLLAPSED,
      ),
    [allDayEvents, days, allDayExpanded],
  );
  const canToggleAllDay =
    allDayLaid.totalLanes > ALL_DAY_COLLAPSED || allDayExpanded;
  const showOverflow =
    !allDayExpanded && allDayLaid.overflowByDay.some((n) => n > 0);
  const laneCount = allDayExpanded
    ? allDayLaid.totalLanes
    : Math.min(ALL_DAY_COLLAPSED, allDayLaid.totalLanes);
  const allDayContentH =
    allDayEvents.length === 0 && !canToggleAllDay
      ? 0
      : Math.max(laneCount, 1) * ALL_DAY_LANE_H + (showOverflow ? 16 : 0) + 4;

  const snapFromPointer = useCallback((clientX, clientY) => {
    const cols = bodyRef.current?.querySelectorAll(".cal-day-col[data-day]");
    return resolveCalendarSnap({
      clientX,
      clientY,
      colEls: cols,
      rowH: ROW_H,
      hourStart: HOUR_START,
      hourEnd: HOUR_END,
      snapMin: CAL_SNAP_MIN,
    });
  }, []);

  const onDragPointerDown = useCallback((e, meta) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    dragRef.current = {
      x: e.clientX,
      y: e.clientY,
      moved: false,
      note: meta.note,
      at: meta.at,
      startMin: meta.startMin,
      durationMin: Math.max(15, (meta.endMin || meta.startMin + 60) - meta.startMin),
      lastDayKey: null,
      lastStartMin: null,
      title: displayTitle(meta.note.title, meta.note.body),
    };
  }, []);

  const onDragPointerMove = useCallback(
    (e) => {
      const s = dragRef.current;
      if (!s) return;
      const dx = e.clientX - s.x;
      const dy = e.clientY - s.y;
      if (!s.moved && dx * dx + dy * dy < 36) return;
      s.moved = true;
      const snap = snapFromPointer(e.clientX, e.clientY);
      if (!snap) return;
      // 仅日列变化或 15 分钟格变化时更新预览
      if (
        s.lastDayKey === snap.dayKey &&
        s.lastStartMin === snap.startMin
      ) {
        return;
      }
      s.lastDayKey = snap.dayKey;
      s.lastStartMin = snap.startMin;
      s.lastAt = snap.at;
      setPreview({
        dayKey: snap.dayKey,
        startMin: snap.startMin,
        durationMin: s.durationMin,
        title: s.title,
        noteId: s.note.id,
        fromAt: s.at,
        toAt: snap.at,
      });
    },
    [snapFromPointer],
  );

  const finishDrag = useCallback(
    async (e, { note, at }, cancelled) => {
      const s = dragRef.current;
      dragRef.current = null;
      if (!s) return;
      if (!s.moved) {
        setPreview(null);
        if (!cancelled) onTapNote?.(note, at);
        return;
      }
      const toAt =
        s.lastAt ||
        snapFromPointer(e.clientX, e.clientY)?.at ||
        null;
      setPreview(null);
      if (cancelled || !toAt) return;
      if (toAt.getTime() === at.getTime()) return;
      await onCommitMove?.(note, at, toAt);
    },
    [onCommitMove, onTapNote, snapFromPointer],
  );

  const onDragPointerUp = useCallback(
    (e, meta) => {
      finishDrag(e, meta, false);
    },
    [finishDrag],
  );

  const onDragPointerCancel = useCallback(
    (e) => {
      const s = dragRef.current;
      if (!s) return;
      finishDrag(e, { note: s.note, at: s.at }, true);
    },
    [finishDrag],
  );

  const dragOccKey = preview
    ? occKey(preview.noteId, preview.fromAt)
    : dragRef.current?.moved
      ? occKey(dragRef.current.note.id, dragRef.current.at)
      : "";

  return (
    <div className="cal-timeline" style={{ ["--cal-cols"]: days.length }}>
      <div className="cal-timeline-head">
        <div className="cal-gutter" />
        {days.map((d) => {
          const sel = sameDay(d, selected);
          const isToday = sameDay(d, today);
          return (
            <button
              key={dateKey(d)}
              type="button"
              className={`cal-day-head ${sel ? "selected" : ""} ${isToday ? "today" : ""}`}
              onClick={() => onSelectDay(d)}
            >
              <span>{WD[(d.getDay() + 6) % 7]}</span>
              <strong>{d.getDate()}</strong>
            </button>
          );
        })}
      </div>
      {allDayContentH > 0 ? (
        <div
          className={`cal-all-day${allDayExpanded ? " expanded" : ""}`}
          style={{ ["--cal-cols"]: days.length }}
        >
          <div className="cal-gutter cal-all-day-toggle">
            {canToggleAllDay ? (
              <button
                type="button"
                className="cal-all-day-chevron"
                aria-label={allDayExpanded ? "收起跨天" : "展开跨天"}
                onClick={() => setAllDayExpanded((v) => !v)}
              >
                {allDayExpanded ? "▴" : "▾"}
              </button>
            ) : null}
          </div>
          <div
            className="cal-all-day-grid"
            style={
              allDayExpanded ? undefined : { height: allDayContentH }
            }
          >
            {allDayLaid.visible.map((item) => {
              const colSpan = item.endCol - item.startCol + 1;
              const tok = resolvePracticeStyle(item.event.note?.styleColor);
              return (
                <button
                  key={`${item.event.note.id}-${item.event.seriesAt.getTime()}-${item.lane}`}
                  type="button"
                  className="cal-all-day-bar"
                  style={{
                    gridColumn: `${item.startCol + 1} / span ${colSpan}`,
                    gridRow: item.lane + 1,
                    background: tok.calFill,
                    color: tok.calText,
                    border: `1px solid ${tok.calBorder}`,
                  }}
                  title={item.event.title}
                  onClick={() =>
                    onTapNote?.(item.event.note, item.event.seriesAt)
                  }
                >
                  {item.event.title}
                </button>
              );
            })}
            {showOverflow
              ? days.map((d, i) => {
                  const n = allDayLaid.overflowByDay[i] || 0;
                  if (n <= 0) return null;
                  return (
                    <button
                      key={`more-${dateKey(d)}`}
                      type="button"
                      className="cal-all-day-more"
                      style={{
                        gridColumn: i + 1,
                        gridRow: laneCount + 1,
                      }}
                      onClick={() => setAllDayExpanded(true)}
                    >
                      另外 {n} 项
                    </button>
                  );
                })
              : null}
          </div>
        </div>
      ) : null}
      <div className="cal-timeline-scroll">
        <div
          className="cal-timeline-body"
          style={{ height: gridH }}
          ref={bodyRef}
        >
          <div className="cal-gutter cal-gutter-hours">
            {hours.map((h) => (
              <div key={h} className="cal-hour-label" style={{ height: ROW_H }}>
                {String(h).padStart(2, "0")}
              </div>
            ))}
          </div>
          {days.map((d) => (
            <DayColumn
              key={dateKey(d)}
              day={d}
              today={today}
              now={now}
              events={byDay[dateKey(d)] || []}
              preview={preview}
              dragOccKey={dragOccKey}
              onTapSlot={onTapSlot}
              onLongPressSlot={onLongPressSlot}
              onTapNote={onTapNote}
              onDragPointerDown={onDragPointerDown}
              onDragPointerMove={onDragPointerMove}
              onDragPointerUp={onDragPointerUp}
              onDragPointerCancel={onDragPointerCancel}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

/** 侧栏迷你月历 + 当天日常列表 */
export function CalendarSidebar({
  notes = [],
  selected,
  onSelect,
  onOpenNote,
  onCreateSchedule,
}) {
  const today = useMemo(() => dateOnly(new Date()), []);
  const selectedDay = selected ? dateOnly(selected) : today;
  const [month, setMonth] = useState(() => startOfMonth(selectedDay));

  useEffect(() => {
    setMonth(startOfMonth(selectedDay));
  }, [selectedDay]);

  const byDay = useMemo(() => {
    const from = addMonths(month, -1);
    const to = addMonths(month, 2);
    to.setHours(23, 59, 59, 999);
    return notesByDay(notes, from, to);
  }, [notes, month]);

  const monthCells = useMemo(() => {
    const first = startOfMonth(month);
    const pad = (first.getDay() + 6) % 7;
    const start = addDays(first, -pad);
    return Array.from({ length: 42 }, (_, i) => addDays(start, i));
  }, [month]);

  const dayNotes = byDay[dateKey(selectedDay)] || [];

  function pickDay(d) {
    onSelect?.(dateOnly(d));
  }

  return (
    <div className="cal-side">
      <div className="cal-mini">
        <div className="cal-mini-head">
          <button
            type="button"
            className="cal-mini-nav"
            aria-label="上一年"
            onClick={() => setMonth(addMonths(month, -12))}
          >
            «
          </button>
          <button
            type="button"
            className="cal-mini-nav"
            aria-label="上一月"
            onClick={() => setMonth(addMonths(month, -1))}
          >
            ‹
          </button>
          <div className="cal-mini-title">
            {month.getFullYear()}年{month.getMonth() + 1}月
          </div>
          <button
            type="button"
            className="cal-mini-nav"
            aria-label="下一月"
            onClick={() => setMonth(addMonths(month, 1))}
          >
            ›
          </button>
          <button
            type="button"
            className="cal-mini-nav"
            aria-label="下一年"
            onClick={() => setMonth(addMonths(month, 12))}
          >
            »
          </button>
        </div>
        <div className="cal-mini-wd">
          {WD.map((w) => (
            <span key={w}>{w}</span>
          ))}
        </div>
        <div className="cal-mini-grid">
          {monthCells.map((d) => {
            const muted = d.getMonth() !== month.getMonth();
            const isSel = sameDay(d, selectedDay);
            const isToday = sameDay(d, today);
            const has = (byDay[dateKey(d)] || []).length > 0;
            return (
              <button
                key={dateKey(d)}
                type="button"
                className={[
                  "cal-mini-cell",
                  muted ? "muted" : "",
                  isToday ? "today" : "",
                  isSel ? "selected" : "",
                ]
                  .filter(Boolean)
                  .join(" ")}
                onClick={() => pickDay(d)}
              >
                <span>{d.getDate()}</span>
                {has ? <i className="cal-mini-dot" aria-hidden /> : null}
              </button>
            );
          })}
        </div>
      </div>

      <div className="cal-side-day">
        <div className="cal-side-day-head">
          <strong>
            {selectedDay.getMonth() + 1}月{selectedDay.getDate()}日 · 当天日常
          </strong>
          <button
            type="button"
            className="btn ghost cal-side-add-btn"
            onClick={() => onCreateSchedule?.(slotAt(selectedDay, 9))}
          >
            <span className="cal-side-add-plus" aria-hidden>
              ＋
            </span>
            安排
          </button>
        </div>
        <div className="cal-side-day-list">
          {dayNotes.length === 0 ? (
            <div className="side-hint">这一天暂无日常</div>
          ) : (
            dayNotes.map(({ note, at }) => (
              <div key={`${note.id}-${at.getTime()}`} className="hub-row">
                <button
                  type="button"
                  className="hub-row-main"
                  onClick={() => onOpenNote?.(note, at)}
                >
                  <div className="row-top">
                    <span className="label">
                      {displayTitle(note.title, note.body)}
                    </span>
                    <span className="action">{formatWhen(at)}</span>
                  </div>
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

export default function CalendarPanel({
  notes = [],
  selected: selectedProp,
  onSelect,
  onOpenNote,
  onCreateSchedule,
  onMoveNote,
}) {
  const today = useMemo(() => dateOnly(new Date()), []);
  const controlled = selectedProp != null && typeof onSelect === "function";
  const [innerSelected, setInnerSelected] = useState(() => today);
  const [moveBusy, setMoveBusy] = useState(false);
  const [optimistic, setOptimistic] = useState({});
  const selected = controlled ? dateOnly(selectedProp) : innerSelected;

  const setSelected = useCallback(
    (d) => {
      const day = dateOnly(d);
      if (controlled) onSelect(day);
      else setInnerSelected(day);
    },
    [controlled, onSelect],
  );

  const [weekStart, setWeekStart] = useState(() => startOfWeek(today));
  const [narrow, setNarrow] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return undefined;
    const mq = window.matchMedia("(max-width: 860px)");
    const apply = () => setNarrow(mq.matches);
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, []);

  // 选中日变化时，宽屏周历定位到该周
  useEffect(() => {
    if (!narrow) setWeekStart(startOfWeek(selected));
  }, [selected, narrow]);

  const dayCount = narrow ? 3 : 7;
  const rangeStart = useMemo(() => {
    if (!narrow) return weekStart;
    return addDays(selected, -1);
  }, [narrow, weekStart, selected]);

  const byDayRaw = useMemo(() => {
    const anchor = narrow ? selected : weekStart;
    const from = addMonths(startOfMonth(anchor), -2);
    const to = addMonths(startOfMonth(anchor), 4);
    to.setHours(23, 59, 59, 999);
    return notesByDay(notes, from, to);
  }, [notes, weekStart, selected, narrow]);

  const byDay = useMemo(
    () => applyOptimisticMoves(byDayRaw, optimistic),
    [byDayRaw, optimistic],
  );

  const viewDays = useMemo(
    () => Array.from({ length: dayCount }, (_, i) => addDays(rangeStart, i)),
    [dayCount, rangeStart],
  );

  const rangeEnd = addDays(rangeStart, dayCount - 1);
  const rangeLabel = `${rangeStart.getMonth() + 1}/${rangeStart.getDate()} – ${rangeEnd.getMonth() + 1}/${rangeEnd.getDate()}`;

  const onTapSlot = useCallback(
    (at) => {
      setSelected(dateOnly(at));
      onCreateSchedule?.(at);
    },
    [onCreateSchedule, setSelected],
  );
  const onLongPressSlot = useCallback(
    (at) => {
      setSelected(dateOnly(at));
      onCreateSchedule?.(at);
    },
    [onCreateSchedule, setSelected],
  );

  const handleCommitMove = useCallback(
    async (note, fromAt, toAt) => {
      if (!note || !toAt) return;
      if (fromAt && toAt.getTime() === fromAt.getTime()) return;
      if (moveBusy) return;
      const key = occKey(note.id, fromAt);
      // 松开立刻留在新格；失败再回滚
      setOptimistic((prev) => ({ ...prev, [key]: toAt }));
      setSelected(dateOnly(toAt));
      setMoveBusy(true);
      try {
        await onMoveNote?.(note, fromAt, toAt);
        setOptimistic((prev) => {
          const next = { ...prev };
          delete next[key];
          return next;
        });
      } catch (err) {
        setOptimistic((prev) => {
          const next = { ...prev };
          delete next[key];
          return next;
        });
        throw err;
      } finally {
        setMoveBusy(false);
      }
    },
    [onMoveNote, setSelected, moveBusy],
  );

  function shiftRange(dir) {
    const step = dayCount * dir;
    if (narrow) {
      setSelected(addDays(selected, step));
      return;
    }
    const next = addDays(weekStart, step);
    setWeekStart(next);
    setSelected(next);
  }

  return (
    <div className={`cal-root${narrow ? " cal-narrow" : ""}`}>
      {moveBusy ? (
        <div className="memo-busy-backdrop" role="alert" aria-busy="true">
          <div className="memo-busy-dialog">
            <div className="memo-busy-spinner" />
            <span>时间重新设置中…</span>
          </div>
        </div>
      ) : null}
      <div className="cal-head">
        <button
          type="button"
          className="btn ghost"
          onClick={() => shiftRange(-1)}
        >
          {narrow ? "上一段" : "上周"}
        </button>
        <div style={{ textAlign: "center" }}>
          <strong>
            {rangeStart.getFullYear()} · {rangeLabel}
            {narrow ? " · 三日" : ""}
          </strong>
        </div>
        <button
          type="button"
          className="btn ghost"
          onClick={() => shiftRange(1)}
        >
          {narrow ? "下一段" : "下周"}
        </button>
      </div>

      <p className="cal-hint">
        {narrow
          ? "左右换三日；点空白叠卡；拖拽卡片改时间。"
          : "左右换周；点空白叠卡；拖拽卡片改时间。"}
      </p>

      <WeekTimeline
        days={viewDays}
        selected={selected}
        today={today}
        notes={notes}
        byDay={byDay}
        onSelectDay={setSelected}
        onTapSlot={onTapSlot}
        onLongPressSlot={onLongPressSlot}
        onTapNote={onOpenNote}
        onCommitMove={handleCommitMove}
      />
    </div>
  );
}
