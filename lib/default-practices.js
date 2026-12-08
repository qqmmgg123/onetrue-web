/**
 * 默认践行目录（与 App lib/domain/default_practices.dart 对齐）。
 *
 * 加封面等：产品支持后把键加入 DEFAULT_PRACTICE_SYNC_FIELDS 与各条 fields。
 */
export const DEFAULT_PRACTICE_SOURCE_PREFIX = "default:";

export function defaultPracticeSourceKey(id) {
  return `${DEFAULT_PRACTICE_SOURCE_PREFIX}${String(id || "").trim()}`;
}

export function defaultPracticeIdFromSources(sources) {
  const list = Array.isArray(sources) ? sources : [];
  for (const raw of list) {
    const s = String(raw || "").trim();
    if (!s.startsWith(DEFAULT_PRACTICE_SOURCE_PREFIX)) continue;
    const id = s.slice(DEFAULT_PRACTICE_SOURCE_PREFIX.length).trim();
    if (id) return id;
  }
  return null;
}

/** 可同步字段：以后扩 coverUrl 等 */
export const DEFAULT_PRACTICE_SYNC_FIELDS = ["title", "body", "hour", "minute"];

export const DEFAULT_PRACTICE_SLOTS = [
  {
    id: "ziwu-zi",
    fields: { title: "子时打坐", body: "", hour: 23, minute: 0 },
  },
  {
    id: "ziwu-mao",
    fields: { title: "卯时打坐", body: "", hour: 5, minute: 0 },
  },
  {
    id: "ziwu-wu",
    fields: { title: "午时打坐", body: "", hour: 11, minute: 0 },
  },
  {
    id: "ziwu-you",
    fields: { title: "酉时打坐", body: "", hour: 17, minute: 0 },
  },
];

function snapKey(userId, slotId) {
  return `practice_default_snap_${userId}_${slotId}`;
}

function readSnap(userId, slotId) {
  try {
    const raw = window.localStorage.getItem(snapKey(userId, slotId));
    if (!raw) return null;
    const o = JSON.parse(raw);
    return o && typeof o === "object" ? o : null;
  } catch (_) {
    return null;
  }
}

function writeSnap(userId, slotId, fields) {
  window.localStorage.setItem(
    snapKey(userId, slotId),
    JSON.stringify(fields || {}),
  );
}

function syncSnapshotFromSlot(slot) {
  const out = {};
  for (const k of DEFAULT_PRACTICE_SYNC_FIELDS) {
    if (Object.prototype.hasOwnProperty.call(slot.fields || {}, k)) {
      out[k] = slot.fields[k];
    }
  }
  return out;
}

function noteFieldValue(note, key) {
  if (key === "title") return String(note?.title || "").trim();
  if (key === "body") return String(note?.body || "");
  if (key === "hour" || key === "minute") {
    const at = note?.scheduleAt ? new Date(note.scheduleAt) : null;
    if (!at || Number.isNaN(at.getTime())) return null;
    return key === "hour" ? at.getHours() : at.getMinutes();
  }
  return note?.[key] ?? null;
}

function sameField(a, b) {
  if (a == null && b == null) return true;
  if (typeof a === "number" || typeof b === "number") {
    return Number(a) === Number(b);
  }
  return String(a ?? "") === String(b ?? "");
}

function startToday(slot, now = new Date()) {
  const f = slot.fields || {};
  return new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
    Number(f.hour) || 0,
    Number(f.minute) || 0,
    0,
    0,
  );
}

function withClock(baseIso, hour, minute) {
  const base = baseIso ? new Date(baseIso) : new Date();
  if (Number.isNaN(base.getTime())) {
    const n = new Date();
    return new Date(
      n.getFullYear(),
      n.getMonth(),
      n.getDate(),
      hour,
      minute,
      0,
      0,
    );
  }
  return new Date(
    base.getFullYear(),
    base.getMonth(),
    base.getDate(),
    hour,
    minute,
    0,
    0,
  );
}

function findNoteForSlot(notes, slot) {
  const key = defaultPracticeSourceKey(slot.id);
  for (const n of notes || []) {
    const sources = n.sourceNoteUuids || n.source_note_uuids || [];
    if (Array.isArray(sources) && sources.some((s) => String(s) === key)) {
      return n;
    }
  }
  const title = String(slot.fields?.title || "").trim();
  if (!title) return null;
  for (const n of notes || []) {
    if (n?.kind !== "practice") continue;
    if (String(n.title || "").trim() === title) return n;
  }
  return null;
}

/**
 * 按 id 幂等补齐 / 同步未手改字段。
 * @param {object} opts
 * @param {Function} opts.createNote
 * @param {Function} [opts.updateNote]
 * @returns {Promise<boolean>} 是否有写入/更新
 */
export async function ensureDefaultPractices(
  notes,
  userId,
  createNoteOrOpts,
  maybeUpdate,
) {
  const uid = String(userId || "").trim();
  if (!uid || typeof window === "undefined") return false;

  let createNote = createNoteOrOpts;
  let updateNote = maybeUpdate;
  if (createNoteOrOpts && typeof createNoteOrOpts === "object") {
    createNote = createNoteOrOpts.createNote;
    updateNote = createNoteOrOpts.updateNote;
  }
  if (typeof createNote !== "function") return false;

  let changed = false;
  const list = Array.isArray(notes) ? [...notes] : [];

  for (const slot of DEFAULT_PRACTICE_SLOTS) {
    const catalog = syncSnapshotFromSlot(slot);
    const existing = findNoteForSlot(list, slot);
    const sourceKey = defaultPracticeSourceKey(slot.id);

    if (!existing) {
      const at = startToday(slot);
      const created = await createNote({
        kind: "practice",
        title: String(catalog.title || ""),
        body: String(catalog.body ?? ""),
        format: "plain",
        scheduleAt: at.toISOString(),
        remindAt: at.toISOString(),
        recurFreq: "daily",
        recurInterval: 1,
        remindOffsetMin: 0,
        sourceNoteUuids: [sourceKey],
      });
      if (created) list.push(created);
      writeSnap(uid, slot.id, catalog);
      changed = true;
      continue;
    }

    const snap = readSnap(uid, slot.id);
    const sources = existing.sourceNoteUuids || existing.source_note_uuids || [];
    let needSourceTag = !(
      Array.isArray(sources) && sources.some((s) => String(s) === sourceKey)
    );

    if (needSourceTag && typeof updateNote === "function") {
      const nextSources = Array.isArray(sources) ? [...sources] : [];
      if (!nextSources.includes(sourceKey)) nextSources.push(sourceKey);
      await updateNote(existing.id, { sourceNoteUuids: nextSources });
      changed = true;
    }

    const patch = {};
    const curTitle = noteFieldValue(existing, "title");
    const curBody = noteFieldValue(existing, "body");
    if (snap == null) {
      // 首次：只给空字段补目录默认
      if (!String(curTitle || "").trim() && catalog.title) {
        patch.title = catalog.title;
      }
      if (!String(curBody || "").trim() && String(catalog.body || "").trim()) {
        patch.body = catalog.body;
      }
    } else {
      for (const key of DEFAULT_PRACTICE_SYNC_FIELDS) {
        if (!Object.prototype.hasOwnProperty.call(catalog, key)) continue;
        if (key === "hour" || key === "minute") continue;
        const desired = catalog[key];
        const current = noteFieldValue(existing, key);
        if (!Object.prototype.hasOwnProperty.call(snap, key)) {
          if (!sameField(current, desired)) {
            if (key === "title") patch.title = desired;
            else if (key === "body") patch.body = desired;
          }
          continue;
        }
        const prev = snap[key];
        if (sameField(current, prev) && !sameField(current, desired)) {
          if (key === "title") patch.title = desired;
          else if (key === "body") patch.body = desired;
        }
      }

      const wantHour = Number(catalog.hour) || 0;
      const wantMinute = Number(catalog.minute) || 0;
      const curHour = noteFieldValue(existing, "hour");
      const curMinute = noteFieldValue(existing, "minute");
      const snapHour = snap.hour;
      const snapMinute = snap.minute;
      const clockUntouched =
        snapHour == null ||
        snapMinute == null ||
        (sameField(curHour, snapHour) && sameField(curMinute, snapMinute));
      if (
        clockUntouched &&
        (!sameField(curHour, wantHour) || !sameField(curMinute, wantMinute))
      ) {
        const nextSchedule = withClock(
          existing.scheduleAt,
          wantHour,
          wantMinute,
        );
        patch.scheduleAt = nextSchedule.toISOString();
        patch.remindAt = nextSchedule.toISOString();
      }
    }

    if (Object.keys(patch).length > 0 && typeof updateNote === "function") {
      await updateNote(existing.id, patch);
      changed = true;
    }

    writeSnap(uid, slot.id, catalog);
  }

  // 清理旧的整包只跑一次标记（若存在）
  try {
    window.localStorage.removeItem(`practice_defaults_ziwu_v2_${uid}`);
  } catch (_) {}

  return changed;
}
