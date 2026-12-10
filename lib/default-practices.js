/**
 * 默认践行目录（与 App lib/domain/default_practices.dart 对齐）。
 *
 * 目录快照存在 notes.default_catalog_snap（云端），不再写 localStorage。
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
    id: "ziwu-yin",
    fields: { title: "寅时打坐", body: "寅时打坐有什么好处 寅时（凌晨3点至5点）打坐，是道家、中医等传统养生文化中备受推崇的修炼时段，被认为能带来多方面的益处，主要体现在以下几个方面： 1. 易于入静，提升修炼效果 寅时是一天中外界环境最为安静的时段，干扰最少。同时，此时人体也处于深度睡眠后的过渡阶段，杂念相对较少，心思更为简单，因此更容易进入打坐所需的“入静”状态，有助于提升专注力和冥想的质量。 2. 顺应天时，助养阳气 根据传统理论，寅时是天地间阳气开始升发、阴气逐渐消退的时刻，被称为“阳气初生”的时段。此时打坐有助于顺应自然界的阳气升发之势，培养和补充人体的阳气，为全天的活动奠定良好的能量基础。 3. 肺经当令，调理气血 从中医角度看，寅时是“肺经当令”之时，肺主呼吸，朝百脉，负责将气血输送到全身。此时打坐，通过调整呼吸（如采用腹式呼吸），有助于增强肺的功能，促进全身气血的循环和调畅，为全天的气血运行做好准备。 4. 助力脏腑修复，增强免疫力 寅时是人体处于深度休息状态的时候。此时打坐能进一步减少身体的消耗，让脾胃、肝肾等脏腑获得更多能量进行自我修复。现代研究也表明，规律的静坐有助于调节身体的代谢和免疫功能，增强身体的抵抗力。 5. 平衡身心，提升精神状态 寅时打坐有助于降低交感神经的兴奋性，缓解压力和焦虑情绪，使情绪更加平稳。许多坚持寅时打坐的人反馈，这样做完后头脑会变得异常清晰，精力更加充沛，有助于提升白天的工作效率和专注力。 注意事项： 保证充足睡眠：寅时打坐的前提是拥有充足且高质量的夜间睡眠。不应为了打坐而牺牲必要的睡眠时间，否则可能适得其反。 因人而异，循序渐进：初学者可以从较短的时间（如5-10分钟）开始，逐渐增加打坐的时长，贵在坚持。 环境舒适：选择安静、温暖、不受打扰的环境进行打坐，避免受风着凉。 总之，寅时打坐是一种顺应自然节律的养生方法，但需根据个人实际情况合理安排，以舒适、自然为原则，方能收获最佳效果。 希望大家好好打坐，把身体修养好。打坐就是入静。人能常清净，天地昔得归！打坐就是为了让自己心静，宇宙天地能量才能回到我们身体，修复我们的破损！让我们能健康长寿，这是修行的基础！", hour: 3, minute: 0 },
  },
];

/** 已从目录下线的旧默认 id */
export const RETIRED_DEFAULT_PRACTICE_IDS = new Set([
  "ziwu-zi",
  "ziwu-mao",
  "ziwu-wu",
  "ziwu-you",
]);

/** 已下线默认条标题（早期无 default: 标记） */
export const RETIRED_DEFAULT_PRACTICE_TITLES = new Set([
  "子时打坐",
  "卯时打坐",
  "午时打坐",
  "酉时打坐",
]);

function hasDefaultPracticeSourceTag(sources) {
  const list = Array.isArray(sources) ? sources : [];
  return list.some((s) =>
    String(s || "")
      .trim()
      .startsWith(DEFAULT_PRACTICE_SOURCE_PREFIX),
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

function noteCatalogSnap(note) {
  const raw = note?.defaultCatalogSnap ?? note?.default_catalog_snap;
  if (raw == null) return null;
  if (typeof raw === "object" && !Array.isArray(raw)) return raw;
  if (typeof raw === "string") {
    const s = raw.trim();
    if (!s || s === "null") return null;
    try {
      const o = JSON.parse(s);
      return o && typeof o === "object" && !Array.isArray(o) ? o : null;
    } catch (_) {
      return null;
    }
  }
  return null;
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

function sameCatalogSnap(a, b) {
  if (a == null && b == null) return true;
  if (a == null || b == null) return false;
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const k of keys) {
    if (!sameField(a[k], b[k])) return false;
  }
  return true;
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

function catalogIds() {
  return new Set(DEFAULT_PRACTICE_SLOTS.map((s) => s.id));
}

function isUntouched(note, snap) {
  if (!snap || typeof snap !== "object") return false;
  for (const key of DEFAULT_PRACTICE_SYNC_FIELDS) {
    if (!Object.prototype.hasOwnProperty.call(snap, key)) continue;
    if (!sameField(noteFieldValue(note, key), snap[key])) return false;
  }
  return true;
}

/**
 * 按 id 幂等补齐 / 同步未手改字段。
 * @param {object} opts
 * @param {Function} opts.createNote
 * @param {Function} [opts.updateNote]
 * @param {Function} [opts.deleteNote]
 * @param {Function} [opts.fetchDismissedIds] 返回曾删除的默认目录 id[]
 * @param {string[]|Set<string>} [opts.dismissedIds]
 * @returns {Promise<boolean>} 是否有写入/更新/删除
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
  let deleteNote;
  let fetchDismissedIds;
  let dismissedIdsOpt;
  if (createNoteOrOpts && typeof createNoteOrOpts === "object") {
    createNote = createNoteOrOpts.createNote;
    updateNote = createNoteOrOpts.updateNote;
    deleteNote = createNoteOrOpts.deleteNote;
    fetchDismissedIds = createNoteOrOpts.fetchDismissedIds;
    dismissedIdsOpt = createNoteOrOpts.dismissedIds;
  }
  if (typeof createNote !== "function") return false;

  let changed = false;
  let list = Array.isArray(notes) ? [...notes] : [];
  const ids = catalogIds();

  const dismissed = new Set();
  if (Array.isArray(dismissedIdsOpt)) {
    for (const id of dismissedIdsOpt) {
      const s = String(id || "").trim();
      if (s) dismissed.add(s);
    }
  } else if (dismissedIdsOpt instanceof Set) {
    for (const id of dismissedIdsOpt) {
      const s = String(id || "").trim();
      if (s) dismissed.add(s);
    }
  }
  if (typeof fetchDismissedIds === "function") {
    try {
      const remote = await fetchDismissedIds();
      for (const id of Array.isArray(remote) ? remote : []) {
        const s = String(id || "").trim();
        if (s) dismissed.add(s);
      }
    } catch (_) {}
  }

  // 目录已下线 / 无 default: 的旧标题种子：无快照或未手改则删
  if (typeof deleteNote === "function") {
    const keep = [];
    for (const n of list) {
      if (n?.kind !== "practice") {
        keep.push(n);
        continue;
      }
      const sources = n.sourceNoteUuids || n.source_note_uuids || [];
      let orphanId = null;
      for (const raw of Array.isArray(sources) ? sources : []) {
        const id = defaultPracticeIdFromSources([raw]);
        if (id && !ids.has(id)) {
          orphanId = id;
          break;
        }
      }
      const title = String(n.title || "").trim();
      const untaggedRetired =
        !orphanId &&
        !hasDefaultPracticeSourceTag(sources) &&
        RETIRED_DEFAULT_PRACTICE_TITLES.has(title);
      if (!orphanId && !untaggedRetired) {
        keep.push(n);
        continue;
      }
      if (orphanId) {
        const snap = noteCatalogSnap(n);
        if (snap && !isUntouched(n, snap)) {
          keep.push(n);
          continue;
        }
      }
      try {
        await deleteNote(n.id);
        changed = true;
      } catch (_) {
        keep.push(n);
      }
    }
    list = keep;
  }

  for (const slot of DEFAULT_PRACTICE_SLOTS) {
    const catalog = syncSnapshotFromSlot(slot);
    const existing = findNoteForSlot(list, slot);
    const sourceKey = defaultPracticeSourceKey(slot.id);

    if (!existing) {
      // 用户软删过的同目录默认条不再自动补回
      if (dismissed.has(slot.id)) continue;
      const at = startToday(slot);
      // 默认 1 小时时段（非全天），与日历跨格展示对齐
      const endAt = new Date(at.getTime() + 60 * 60 * 1000);
      const created = await createNote({
        kind: "practice",
        title: String(catalog.title || ""),
        body: String(catalog.body ?? ""),
        format: "plain",
        scheduleAt: at.toISOString(),
        scheduleEndAt: endAt.toISOString(),
        allDay: false,
        remindAt: at.toISOString(),
        recurFreq: "daily",
        recurInterval: 1,
        remindOffsetMin: 0,
        sourceNoteUuids: [sourceKey],
        defaultCatalogSnap: catalog,
      });
      if (created) list.push(created);
      changed = true;
      continue;
    }

    const snap = noteCatalogSnap(existing);
    const sources = existing.sourceNoteUuids || existing.source_note_uuids || [];
    let needSourceTag = !(
      Array.isArray(sources) && sources.some((s) => String(s) === sourceKey)
    );
    const nextSources = Array.isArray(sources) ? [...sources] : [];
    if (needSourceTag && !nextSources.includes(sourceKey)) {
      nextSources.push(sourceKey);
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

    if (needSourceTag) patch.sourceNoteUuids = nextSources;
    const needSnapWrite = !sameCatalogSnap(snap, catalog);
    if (
      (Object.keys(patch).length > 0 || needSnapWrite) &&
      typeof updateNote === "function"
    ) {
      patch.defaultCatalogSnap = catalog;
      await updateNote(existing.id, patch);
      changed = true;
      const idx = list.findIndex((n) => n.id === existing.id);
      if (idx >= 0) {
        list[idx] = {
          ...existing,
          ...patch,
          defaultCatalogSnap: catalog,
          sourceNoteUuids: needSourceTag
            ? nextSources
            : existing.sourceNoteUuids,
        };
      }
    }
  }

  return changed;
}
