import { samePracticeOccurrence } from "./practice-completions";

export function parseRecurExceptions(raw) {
  if (!raw || typeof raw !== "object") {
    return { exdates: [], overrides: [] };
  }
  return {
    exdates: Array.isArray(raw.exdates) ? raw.exdates : [],
    overrides: Array.isArray(raw.overrides) ? raw.overrides : [],
  };
}

export function isExcluded(exceptions, at) {
  const ex = parseRecurExceptions(exceptions);
  return ex.exdates.some((e) => samePracticeOccurrence(e, at));
}

export function overrideFor(exceptions, at) {
  const ex = parseRecurExceptions(exceptions);
  return (
    ex.overrides.find((o) =>
      samePracticeOccurrence(o.occurrenceAt || o.occurrence_at, at),
    ) || null
  );
}

export function withExdate(exceptions, at) {
  const ex = parseRecurExceptions(exceptions);
  const iso = new Date(at).toISOString();
  if (ex.exdates.some((e) => samePracticeOccurrence(e, at))) return ex;
  return {
    exdates: [...ex.exdates, iso],
    overrides: ex.overrides.filter(
      (o) => !samePracticeOccurrence(o.occurrenceAt || o.occurrence_at, at),
    ),
  };
}

export function withOverride(exceptions, override) {
  const ex = parseRecurExceptions(exceptions);
  const at = override.occurrenceAt;
  return {
    exdates: ex.exdates.filter((e) => !samePracticeOccurrence(e, at)),
    overrides: [
      ...ex.overrides.filter(
        (o) => !samePracticeOccurrence(o.occurrenceAt || o.occurrence_at, at),
      ),
      override,
    ],
  };
}

export function truncatedBefore(exceptions, from) {
  const ex = parseRecurExceptions(exceptions);
  const t = new Date(from).getTime();
  return {
    exdates: ex.exdates.filter((e) => new Date(e).getTime() < t),
    overrides: ex.overrides.filter(
      (o) => new Date(o.occurrenceAt || o.occurrence_at).getTime() < t,
    ),
  };
}

export function normalizeAllDayStart(day) {
  const d = day instanceof Date ? day : new Date(day);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

export function normalizeAllDayEndExclusive(startDay, dayCount = 1) {
  const s = normalizeAllDayStart(startDay);
  const n = Math.max(1, dayCount);
  return new Date(s.getTime() + n * 24 * 3600 * 1000);
}

export function noteScheduleDuration(note) {
  const start = note?.scheduleAt ? new Date(note.scheduleAt) : null;
  const end = note?.scheduleEndAt ? new Date(note.scheduleEndAt) : null;
  if (start && end && end > start) return end.getTime() - start.getTime();
  if (note?.allDay) return 24 * 3600 * 1000;
  return 60 * 60 * 1000;
}

export function occurrenceDisplaySpan(note, seriesAt) {
  const ov = overrideFor(note?.recurExceptions, seriesAt);
  const allDay = ov?.allDay ?? Boolean(note?.allDay);
  const start = new Date(ov?.scheduleAt || seriesAt);
  if (ov?.scheduleEndAt) {
    const end = new Date(ov.scheduleEndAt);
    if (end > start) return { start, end, allDay };
  }
  const end = new Date(start.getTime() + noteScheduleDuration(note));
  return { start, end, allDay };
}

/** @typedef {'thisOnly'|'thisAndFollowing'|'all'} PracticeEditScope */
