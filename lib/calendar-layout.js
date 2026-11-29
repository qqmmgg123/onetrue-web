/**
 * Google 日历风格重叠布局：并排分列，右侧留 gutter。
 * @returns {{ data, startMin, endMin, col, colCount, leftFrac, widthFrac }[]}
 */
export function layoutCalendarEvents(
  events,
  { startMinuteOf, durationMinuteOf, defaultDurationMin = 60 } = {},
) {
  if (!events?.length) return [];
  const items = events
    .map((e) => {
      const start = startMinuteOf(e);
      const dur = durationMinuteOf ? durationMinuteOf(e) : defaultDurationMin;
      const end = start + Math.max(15, Math.min(24 * 60, dur || 60));
      return { data: e, start, end };
    })
    .sort((a, b) => a.start - b.start || a.end - b.end);

  const colEnds = [];
  const cols = [];
  for (const it of items) {
    let col = -1;
    for (let i = 0; i < colEnds.length; i++) {
      if (colEnds[i] <= it.start) {
        col = i;
        colEnds[i] = it.end;
        break;
      }
    }
    if (col < 0) {
      col = colEnds.length;
      colEnds.push(it.end);
    }
    cols.push(col);
  }

  const colCount = new Array(items.length).fill(1);
  let clusterStart = 0;
  let clusterEnd = items[0].end;
  let clusterMaxCol = cols[0];

  function flush(from, toEx, maxCol) {
    const n = maxCol + 1;
    for (let i = from; i < toEx; i++) colCount[i] = n;
  }

  for (let i = 1; i < items.length; i++) {
    if (items[i].start < clusterEnd) {
      if (items[i].end > clusterEnd) clusterEnd = items[i].end;
      if (cols[i] > clusterMaxCol) clusterMaxCol = cols[i];
    } else {
      flush(clusterStart, i, clusterMaxCol);
      clusterStart = i;
      clusterEnd = items[i].end;
      clusterMaxCol = cols[i];
    }
  }
  flush(clusterStart, items.length, clusterMaxCol);

  return items.map((it, i) => ({
    data: it.data,
    startMin: it.start,
    endMin: it.end,
    col: cols[i],
    colCount: colCount[i],
    leftFrac: cols[i] / colCount[i],
    widthFrac: 1 / colCount[i],
  }));
}

export function calendarTimeFromY({
  day,
  localY,
  rowH,
  hourStart,
  hourEnd,
  snapMin = 15,
}) {
  const totalMin = (localY / rowH) * 60 + hourStart * 60;
  let snapped = Math.round(totalMin / snapMin) * snapMin;
  const minBound = hourStart * 60;
  const maxBound = hourEnd * 60;
  if (snapped < minBound) snapped = minBound;
  if (snapped > maxBound) snapped = maxBound;
  return new Date(
    day.getFullYear(),
    day.getMonth(),
    day.getDate(),
    Math.floor(snapped / 60),
    snapped % 60,
    0,
    0,
  );
}

/** 右侧永久留白，便于点空白继续添加 */
export const CAL_EVENT_GUTTER_PX = 14;

/** Google 日历：纵向吸附步长（分钟） */
export const CAL_SNAP_MIN = 15;

export function occKey(noteId, at) {
  const t = at instanceof Date ? at.getTime() : Number(at) || 0;
  return `${noteId}:${t}`;
}

/**
 * 根据指针命中日列，解析吸附后的目标时间。
 * 仅当 day / snapStartMin 变化时调用方才更新预览（减少重绘）。
 */
export function resolveCalendarSnap({
  clientX,
  clientY,
  colEls,
  rowH,
  hourStart,
  hourEnd,
  snapMin = CAL_SNAP_MIN,
}) {
  if (!colEls?.length) return null;
  let hit = null;
  for (const col of colEls) {
    const r = col.getBoundingClientRect();
    if (clientX >= r.left && clientX < r.right) {
      hit = { el: col, rect: r };
      break;
    }
  }
  // 偏出左右边界时夹到最近列
  if (!hit) {
    let best = null;
    let bestDist = Infinity;
    for (const col of colEls) {
      const r = col.getBoundingClientRect();
      const mid = (r.left + r.right) / 2;
      const dist = Math.abs(clientX - mid);
      if (dist < bestDist) {
        bestDist = dist;
        best = { el: col, rect: r };
      }
    }
    hit = best;
  }
  if (!hit) return null;
  const raw = hit.el.getAttribute("data-day");
  const day = raw ? new Date(raw) : null;
  if (!day || Number.isNaN(day.getTime())) return null;

  let localY = clientY - hit.rect.top;
  if (localY < 0) localY = 0;
  if (localY > hit.rect.height) localY = hit.rect.height;

  const at = calendarTimeFromY({
    day,
    localY,
    rowH,
    hourStart,
    hourEnd,
    snapMin,
  });
  const startMin = at.getHours() * 60 + at.getMinutes();
  const dayKey = `${day.getFullYear()}-${day.getMonth() + 1}-${day.getDate()}`;
  return { day, dayKey, startMin, at, localY };
}

/** 将乐观移动应用到 byDay map（原地拷贝） */
export function applyOptimisticMoves(byDay, optimistic) {
  if (!optimistic || !Object.keys(optimistic).length) return byDay;
  const next = {};
  for (const [k, list] of Object.entries(byDay || {})) {
    next[k] = list.slice();
  }
  for (const [key, toAtRaw] of Object.entries(optimistic)) {
    const sep = key.indexOf(":");
    if (sep < 0) continue;
    const noteId = key.slice(0, sep);
    const fromTs = Number(key.slice(sep + 1));
    const toAt = toAtRaw instanceof Date ? toAtRaw : new Date(toAtRaw);
    if (Number.isNaN(toAt.getTime())) continue;
    let moved = null;
    for (const dk of Object.keys(next)) {
      const list = next[dk];
      const idx = list.findIndex(
        (e) =>
          String(e.note?.id) === String(noteId) &&
          e.at?.getTime?.() === fromTs,
      );
      if (idx >= 0) {
        moved = list[idx];
        list.splice(idx, 1);
        break;
      }
    }
    if (!moved) continue;
    const tk = `${toAt.getFullYear()}-${toAt.getMonth() + 1}-${toAt.getDate()}`;
    if (!next[tk]) next[tk] = [];
    next[tk].push({ note: moved.note, at: toAt });
    next[tk].sort((a, b) => a.at - b.at);
  }
  return next;
}
