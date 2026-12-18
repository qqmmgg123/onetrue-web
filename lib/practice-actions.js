import { updateNote } from "./api";
import {
  isRecurringFreq,
  nextOccurrenceAfter,
  remindAtFromOffset,
} from "./note-recur";
import {
  appendPracticeCompletion,
  encodeCompletedOccurrences,
  parseCompletedOccurrences,
  removePracticeCompletion,
} from "./practice-completions";
import { PRACTICE_LIST_COMPLETED } from "./practice-list";

/** 当前是否按「已办结」展示（列表 Tab 或笔记本身已办结）。 */
export function practiceItemDone(note, mode) {
  return mode === PRACTICE_LIST_COMPLETED || Boolean(note?.completedAt);
}

/** 置顶 / 取消置顶；返回 toast 文案。 */
export async function togglePracticePin(n) {
  const pinned = Boolean(n.pinnedAt);
  await updateNote(n.id, {
    pinnedAt: pinned ? null : new Date().toISOString(),
  });
  return pinned ? "已取消置顶" : "已置顶";
}

/**
 * 办结 / 取消办结（周期系列只办结当次）。
 * item: { note, occurrenceAt?, seriesEnded? }；返回 toast 文案。
 */
export async function togglePracticeDone(item, mode) {
  const n = item.note;
  const occurrenceAt = item.occurrenceAt;
  const recurring = isRecurringFreq(n.recurFreq) && n.scheduleAt;

  if (mode === PRACTICE_LIST_COMPLETED) {
    if (item.seriesEnded) {
      await updateNote(n.id, { completedAt: null });
      return "已恢复系列";
    }
    if (occurrenceAt) {
      const history = removePracticeCompletion(
        parseCompletedOccurrences(n.completedOccurrences),
        occurrenceAt,
      );
      await updateNote(n.id, {
        completedOccurrences: encodeCompletedOccurrences(history),
      });
      return "已取消此次办结";
    }
    await updateNote(n.id, { completedAt: null });
    return "已恢复";
  }

  if (!n.completedAt && recurring) {
    const after = occurrenceAt ? new Date(occurrenceAt) : new Date(n.scheduleAt);
    const history = appendPracticeCompletion(
      parseCompletedOccurrences(n.completedOccurrences),
      after,
    );
    const encoded = encodeCompletedOccurrences(history);
    const next = nextOccurrenceAfter(n, after);
    if (!next) {
      await updateNote(n.id, {
        completedOccurrences: encoded,
        completedAt: new Date().toISOString(),
      });
      return "已办结";
    }
    const offset = Number(n.remindOffsetMin ?? 0);
    const remind = remindAtFromOffset(next, offset);
    await updateNote(n.id, {
      completedOccurrences: encoded,
      scheduleAt: next.toISOString(),
      remindAt: remind ? remind.toISOString() : null,
      completedAt: null,
    });
    return "已办结此次";
  }

  const done = Boolean(n.completedAt);
  await updateNote(n.id, {
    completedAt: done ? null : new Date().toISOString(),
  });
  return done ? "已恢复" : "已办结";
}
