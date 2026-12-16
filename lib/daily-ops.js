/** 全站每日运营日签：占位符与上海日历日 */

export function shanghaiDayKey(date = new Date()) {
  try {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Shanghai",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(date);
  } catch (_) {
    const d = date instanceof Date ? date : new Date();
    const y = d.getFullYear();
    const m = `${d.getMonth() + 1}`.padStart(2, "0");
    const day = `${d.getDate()}`.padStart(2, "0");
    return `${y}-${m}-${day}`;
  }
}

export function almanacPlaceholderMap(info) {
  const yi = Array.isArray(info?.yi) ? info.yi.join("、") : "";
  const ji = Array.isArray(info?.ji) ? info.ji.join("、") : "";
  const festivals = Array.isArray(info?.festivals)
    ? info.festivals.join("、")
    : "";
  const jieqiLine =
    String(info?.jieqiLine || "").trim() ||
    (festivals ||
      [info?.jieqi, info?.jieqiHint].filter(Boolean).join(" · "));
  return {
    solar: String(info?.solarText || ""),
    lunar: String(info?.lunarText || ""),
    jieqi: String(info?.jieqi || ""),
    jieqiHint: String(info?.jieqiHint || ""),
    jieqiLine,
    festivals,
    yi,
    ji,
    weather: String(info?.weatherText || info?.weather || ""),
  };
}

/** 把 {{lunar}} 等替换成自动黄历片段；写在哪显示在哪。 */
export function fillDailyOpsPlaceholders(text, info) {
  const raw = String(text ?? "");
  if (!raw) return "";
  const map = almanacPlaceholderMap(info);
  return raw.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_, key) => {
    const k = String(key || "").trim();
    if (Object.prototype.hasOwnProperty.call(map, k)) {
      return map[k] ?? "";
    }
    return "";
  });
}

export function opsTextFromFields(fields) {
  if (!fields || typeof fields !== "object") return "";
  return String(fields.opsText ?? fields.ops_text ?? "").trim();
}
