/** 新用户默认每日打坐。与 App default_practices.dart 对齐。 */
export const DEFAULT_PRACTICE_SLOTS = [
  { title: "子时打坐", hour: 23, minute: 0 },
  { title: "卯时打坐", hour: 5, minute: 0 },
  { title: "午时打坐", hour: 11, minute: 0 },
  { title: "酉时打坐", hour: 17, minute: 0 },
];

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
 * 每个账号补一次子午卯酉。已有同名则跳过该条。
 * @returns {Promise<boolean>} 是否新写入了默认践行
 */
export async function ensureDefaultPractices(notes, userId, createNote) {
  const uid = String(userId || "").trim();
  if (!uid || typeof window === "undefined") return false;
  const key = `practice_defaults_ziwu_v2_${uid}`;
  if (window.localStorage.getItem(key) === "1") return false;
  const titles = new Set(
    (notes || []).map((n) => String(n?.title || "").trim()).filter(Boolean),
  );
  let added = false;
  for (const slot of DEFAULT_PRACTICE_SLOTS) {
    if (titles.has(slot.title)) continue;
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
    added = true;
  }
  window.localStorage.setItem(key, "1");
  return added;
}
