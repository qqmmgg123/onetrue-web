/** 新用户默认每日打坐。与 App default_practices.dart 对齐。 */
export const DEFAULT_PRACTICE_SLOTS = [
  { title: "子时打坐", hour: 23, minute: 0 },
  { title: "卯时打坐", hour: 5, minute: 0 },
  { title: "午时打坐", hour: 11, minute: 0 },
  { title: "酉时打坐", hour: 17, minute: 0 },
];

function isPractice(n) {
  const k = n?.kind;
  return k === "practice" || k === "memo" || k === "schedule";
}

function startToday(slot, now = new Date()) {
  return new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
    slot.hour,
    slot.minute,
    0,
    0,
  );
}

/**
 * 账号还没有任何践行时种入四条。已有践行只打标记。
 * @returns {Promise<boolean>} 是否新写入了默认践行
 */
export async function ensureDefaultPractices(notes, userId, createNote) {
  const uid = String(userId || "").trim();
  if (!uid || typeof window === "undefined") return false;
  const key = `practice_defaults_seeded_${uid}`;
  if (window.localStorage.getItem(key) === "1") return false;
  if ((notes || []).some(isPractice)) {
    window.localStorage.setItem(key, "1");
    return false;
  }
  for (const slot of DEFAULT_PRACTICE_SLOTS) {
    const at = startToday(slot);
    await createNote({
      kind: "practice",
      title: slot.title,
      body: "",
      scheduleAt: at.toISOString(),
      remindAt: at.toISOString(),
      recurFreq: "daily",
      recurInterval: 1,
      remindOffsetMin: 0,
    });
  }
  window.localStorage.setItem(key, "1");
  return true;
}
