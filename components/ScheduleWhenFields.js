"use client";

/**
 * 公共日期/时间选择（黑白灰风格）。
 * 非全天 = 单日 + 起止时刻；全天 = 起止日期（可跨天）。
 * 功能参考常见日历，配色跟项目统一，勿用品牌蓝。
 */

import { useEffect, useMemo, useRef, useState } from "react";

const WD = ["日", "一", "二", "三", "四", "五", "六"];

function pad(n) {
  return String(n).padStart(2, "0");
}

function toDateInput(d) {
  if (!(d instanceof Date) || Number.isNaN(d.getTime())) return "";
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function parseDateInput(s) {
  if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
}

function formatDateLabel(d) {
  if (!(d instanceof Date) || Number.isNaN(d.getTime())) return "选择日期";
  return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日 (星期${WD[d.getDay()]})`;
}

function formatTimeLabel(d) {
  if (!(d instanceof Date) || Number.isNaN(d.getTime())) return "选择时间";
  const h = d.getHours();
  const m = d.getMinutes();
  const ap = h < 12 ? "上午" : "下午";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${ap}${h12}:${pad(m)}`;
}

function buildTimeOptions(step = 15) {
  const out = [];
  for (let mins = 0; mins < 24 * 60; mins += step) {
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    const d = new Date(2000, 0, 1, h, m);
    out.push({ mins, label: formatTimeLabel(d), h, m });
  }
  return out;
}

const TIME_OPTS = buildTimeOptions(15);

function MonthGrid({ value, onPick, onClose }) {
  const base = value instanceof Date && !Number.isNaN(value.getTime())
    ? value
    : new Date();
  const [cursor, setCursor] = useState(
    () => new Date(base.getFullYear(), base.getMonth(), 1),
  );
  const ref = useRef(null);

  useEffect(() => {
    function onDoc(e) {
      if (ref.current && !ref.current.contains(e.target)) onClose?.();
    }
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [onClose]);

  const cells = useMemo(() => {
    const first = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
    const padDays = (first.getDay() + 6) % 7; // 周一开头
    const start = new Date(first);
    start.setDate(1 - padDays);
    return Array.from({ length: 42 }, (_, i) => {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      return d;
    });
  }, [cursor]);

  return (
    <div className="gcal-pop gcal-month" ref={ref}>
      <div className="gcal-month-head">
        <button
          type="button"
          className="gcal-nav"
          onClick={() =>
            setCursor(new Date(cursor.getFullYear(), cursor.getMonth() - 1, 1))
          }
        >
          ‹
        </button>
        <strong>
          {cursor.getFullYear()}年{cursor.getMonth() + 1}月
        </strong>
        <button
          type="button"
          className="gcal-nav"
          onClick={() =>
            setCursor(new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1))
          }
        >
          ›
        </button>
      </div>
      <div className="gcal-month-wd">
        {["一", "二", "三", "四", "五", "六", "日"].map((w) => (
          <span key={w}>{w}</span>
        ))}
      </div>
      <div className="gcal-month-grid">
        {cells.map((d) => {
          const muted = d.getMonth() !== cursor.getMonth();
          const sel =
            value &&
            d.getFullYear() === value.getFullYear() &&
            d.getMonth() === value.getMonth() &&
            d.getDate() === value.getDate();
          return (
            <button
              key={toDateInput(d)}
              type="button"
              className={`gcal-day${muted ? " muted" : ""}${sel ? " on" : ""}`}
              onClick={() => {
                onPick?.(d);
                onClose?.();
              }}
            >
              {d.getDate()}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function TimeMenu({ value, onPick, onClose }) {
  const ref = useRef(null);
  const listRef = useRef(null);
  const curMins =
    value instanceof Date && !Number.isNaN(value.getTime())
      ? value.getHours() * 60 + value.getMinutes()
      : 9 * 60;

  useEffect(() => {
    function onDoc(e) {
      if (ref.current && !ref.current.contains(e.target)) onClose?.();
    }
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [onClose]);

  useEffect(() => {
    const el = listRef.current?.querySelector("[data-active='1']");
    el?.scrollIntoView?.({ block: "center" });
  }, []);

  return (
    <div className="gcal-pop gcal-time" ref={ref}>
      <div className="gcal-time-list" ref={listRef}>
        {TIME_OPTS.map((o) => {
          const active = Math.abs(o.mins - curMins) < 8;
          return (
            <button
              key={o.mins}
              type="button"
              data-active={active ? "1" : "0"}
              className={`gcal-time-item${active ? " on" : ""}`}
              onClick={() => {
                onPick?.(o.h, o.m);
                onClose?.();
              }}
            >
              {o.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/**
 * @param {{
 *   allDay: boolean,
 *   start: Date|null,
 *   end: Date|null,
 *   disabled?: boolean,
 *   onChange: (next: { start: Date, end: Date, allDay: boolean }) => void,
 * }} props
 */
export default function ScheduleWhenFields({
  allDay,
  start,
  end,
  disabled,
  onChange,
}) {
  const [open, setOpen] = useState(null); // 'date' | 'startDate' | 'endDate' | 'startTime' | 'endTime'

  const startSafe =
    start instanceof Date && !Number.isNaN(start.getTime())
      ? start
      : new Date(Date.now() + 5 * 60000);
  const endSafe =
    end instanceof Date && !Number.isNaN(end.getTime())
      ? end
      : new Date(startSafe.getTime() + 60 * 60000);

  function emit(nextStart, nextEnd, nextAllDay = allDay) {
    onChange?.({ start: nextStart, end: nextEnd, allDay: nextAllDay });
  }

  function setDayKeepTime(day) {
    const nextStart = new Date(
      day.getFullYear(),
      day.getMonth(),
      day.getDate(),
      startSafe.getHours(),
      startSafe.getMinutes(),
    );
    const nextEnd = new Date(
      day.getFullYear(),
      day.getMonth(),
      day.getDate(),
      endSafe.getHours(),
      endSafe.getMinutes(),
    );
    if (nextEnd <= nextStart) {
      nextEnd.setTime(nextStart.getTime() + 60 * 60000);
    }
    emit(nextStart, nextEnd, false);
  }

  function setStartTime(h, m) {
    const nextStart = new Date(
      startSafe.getFullYear(),
      startSafe.getMonth(),
      startSafe.getDate(),
      h,
      m,
    );
    let nextEnd = new Date(
      startSafe.getFullYear(),
      startSafe.getMonth(),
      startSafe.getDate(),
      endSafe.getHours(),
      endSafe.getMinutes(),
    );
    if (nextEnd <= nextStart) {
      nextEnd = new Date(nextStart.getTime() + 60 * 60000);
    }
    emit(nextStart, nextEnd, false);
  }

  function setEndTime(h, m) {
    const nextEnd = new Date(
      startSafe.getFullYear(),
      startSafe.getMonth(),
      startSafe.getDate(),
      h,
      m,
    );
    let nextStart = startSafe;
    if (nextEnd <= nextStart) {
      nextStart = new Date(nextEnd.getTime() - 60 * 60000);
      // 仍锁同一天
      nextStart = new Date(
        startSafe.getFullYear(),
        startSafe.getMonth(),
        startSafe.getDate(),
        nextStart.getHours(),
        nextStart.getMinutes(),
      );
      if (nextEnd <= nextStart) {
        nextStart = new Date(
          startSafe.getFullYear(),
          startSafe.getMonth(),
          startSafe.getDate(),
          Math.max(0, h - 1),
          m,
        );
      }
    }
    emit(nextStart, nextEnd, false);
  }

  function setAllDayStart(day) {
    const s = new Date(day.getFullYear(), day.getMonth(), day.getDate());
    let eDay = new Date(
      endSafe.getFullYear(),
      endSafe.getMonth(),
      endSafe.getDate(),
    );
    // end 存的是 exclusive 次日 0 点时，展示日 = end - 1ms
    if (end && end.getHours() === 0 && end.getMinutes() === 0) {
      eDay = new Date(end.getTime() - 1);
      eDay = new Date(eDay.getFullYear(), eDay.getMonth(), eDay.getDate());
    }
    if (eDay < s) eDay = s;
    const exclusive = new Date(eDay.getTime() + 24 * 3600 * 1000);
    emit(s, exclusive, true);
  }

  function setAllDayEnd(day) {
    const eDay = new Date(day.getFullYear(), day.getMonth(), day.getDate());
    let s = new Date(
      startSafe.getFullYear(),
      startSafe.getMonth(),
      startSafe.getDate(),
    );
    if (eDay < s) s = eDay;
    const exclusive = new Date(eDay.getTime() + 24 * 3600 * 1000);
    emit(s, exclusive, true);
  }

  const endDisplayDay =
    allDay && endSafe
      ? new Date(endSafe.getTime() - 1)
      : endSafe;

  if (allDay) {
    return (
      <div className={`gcal-when${disabled ? " disabled" : ""}`}>
        <div className="gcal-when-row">
          <div className="gcal-field-wrap">
            <button
              type="button"
              className={`gcal-chip${open === "startDate" ? " active" : ""}`}
              disabled={disabled}
              onClick={() =>
                setOpen((v) => (v === "startDate" ? null : "startDate"))
              }
            >
              {formatDateLabel(startSafe)}
            </button>
            {open === "startDate" ? (
              <MonthGrid
                value={startSafe}
                onPick={setAllDayStart}
                onClose={() => setOpen(null)}
              />
            ) : null}
          </div>
          <span className="gcal-dash">–</span>
          <div className="gcal-field-wrap">
            <button
              type="button"
              className={`gcal-chip${open === "endDate" ? " active" : ""}`}
              disabled={disabled}
              onClick={() =>
                setOpen((v) => (v === "endDate" ? null : "endDate"))
              }
            >
              {formatDateLabel(endDisplayDay)}
            </button>
            {open === "endDate" ? (
              <MonthGrid
                value={endDisplayDay}
                onPick={setAllDayEnd}
                onClose={() => setOpen(null)}
              />
            ) : null}
          </div>
        </div>
        <input type="hidden" value={toDateInput(startSafe)} readOnly />
      </div>
    );
  }

  return (
    <div className={`gcal-when${disabled ? " disabled" : ""}`}>
      <div className="gcal-when-row">
        <div className="gcal-field-wrap">
          <button
            type="button"
            className={`gcal-chip${open === "date" ? " active" : ""}`}
            disabled={disabled}
            onClick={() => setOpen((v) => (v === "date" ? null : "date"))}
          >
            {formatDateLabel(startSafe)}
          </button>
          {open === "date" ? (
            <MonthGrid
              value={startSafe}
              onPick={setDayKeepTime}
              onClose={() => setOpen(null)}
            />
          ) : null}
        </div>
        <div className="gcal-field-wrap">
          <button
            type="button"
            className={`gcal-chip${open === "startTime" ? " active" : ""}`}
            disabled={disabled}
            onClick={() =>
              setOpen((v) => (v === "startTime" ? null : "startTime"))
            }
          >
            {formatTimeLabel(startSafe)}
          </button>
          {open === "startTime" ? (
            <TimeMenu
              value={startSafe}
              onPick={setStartTime}
              onClose={() => setOpen(null)}
            />
          ) : null}
        </div>
        <span className="gcal-dash">–</span>
        <div className="gcal-field-wrap">
          <button
            type="button"
            className={`gcal-chip${open === "endTime" ? " active" : ""}`}
            disabled={disabled}
            onClick={() =>
              setOpen((v) => (v === "endTime" ? null : "endTime"))
            }
          >
            {formatTimeLabel(endSafe)}
          </button>
          {open === "endTime" ? (
            <TimeMenu
              value={endSafe}
              onPick={setEndTime}
              onClose={() => setOpen(null)}
            />
          ) : null}
        </div>
      </div>
    </div>
  );
}

export { parseDateInput, toDateInput, formatDateLabel, formatTimeLabel };
