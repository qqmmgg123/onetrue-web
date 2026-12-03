/** 重复践行「办结这一次」记录（notes.completed_occurrences）。 */

function occKey(d) {
  const t = d instanceof Date ? d : new Date(d);
  if (Number.isNaN(t.getTime())) return "";
  return `${t.getFullYear()}-${t.getMonth()}-${t.getDate()}-${t.getHours()}-${t.getMinutes()}`;
}

export function samePracticeOccurrence(a, b) {
  return occKey(a) === occKey(b) && occKey(a) !== "";
}

export function parseCompletedOccurrences(raw) {
  let decoded = raw;
  if (raw == null) return [];
  if (typeof raw === "string") {
    const s = raw.trim();
    if (!s) return [];
    try {
      decoded = JSON.parse(s);
    } catch (_) {
      return [];
    }
  }
  if (!Array.isArray(decoded)) return [];
  const out = [];
  for (const e of decoded) {
    if (!e || typeof e !== "object") continue;
    const oa = new Date(e.occurrence_at || e.occurrenceAt || "");
    const ca = new Date(e.completed_at || e.completedAt || "");
    if (Number.isNaN(oa.getTime()) || Number.isNaN(ca.getTime())) continue;
    out.push({ occurrenceAt: oa, completedAt: ca });
  }
  return out;
}

export function encodeCompletedOccurrences(list) {
  return (list || []).map((e) => ({
    occurrence_at: new Date(e.occurrenceAt).toISOString(),
    completed_at: new Date(e.completedAt).toISOString(),
  }));
}

export function appendPracticeCompletion(current, occurrenceAt, completedAt) {
  const at = new Date(occurrenceAt);
  const doneAt = completedAt ? new Date(completedAt) : new Date();
  const next = (current || []).filter(
    (e) => !samePracticeOccurrence(e.occurrenceAt, at),
  );
  next.push({ occurrenceAt: at, completedAt: doneAt });
  next.sort((a, b) => b.completedAt - a.completedAt);
  return next;
}

export function removePracticeCompletion(current, occurrenceAt) {
  const at = new Date(occurrenceAt);
  return (current || []).filter(
    (e) => !samePracticeOccurrence(e.occurrenceAt, at),
  );
}
