import { Solar } from "lunar-typescript";

function uniq(list) {
  const out = [];
  const seen = new Set();
  for (const x of list) {
    const s = String(x || "").trim();
    if (!s || s === "无" || seen.has(s)) continue;
    seen.add(s);
    out.push(s);
  }
  return out;
}

function take(list, n) {
  return list.slice(0, n);
}

function daysUntil(from, solarDate) {
  if (!solarDate) return null;
  const a = Date.UTC(from.getFullYear(), from.getMonth(), from.getDate());
  const b = Date.UTC(
    solarDate.getYear(),
    solarDate.getMonth() - 1,
    solarDate.getDay(),
  );
  return Math.round((b - a) / 86400000);
}

function jieqiLineOf(info) {
  if (info.festivals?.length) return info.festivals.join("、");
  const parts = [info.jieqi, info.jieqiHint].filter(Boolean);
  return parts.join(" · ");
}

/** 今日公历 / 农历干支 / 节气 / 传统节日 / 宜忌（本地计算，无网络） */
export function getAlmanac(date = new Date()) {
  const y = date.getFullYear();
  const m = date.getMonth() + 1;
  const d = date.getDate();
  const solar = Solar.fromYmd(y, m, d);
  const lunar = solar.getLunar();

  const solarText = `${y}年${m}月${d}日星期${solar.getWeekInChinese()}`;

  const leap = lunar.getMonth() < 0 ? "闰" : "";
  const lunarText = `农历${lunar.getYearInGanZhi()}${lunar.getYearShengXiao()}年 · ${leap}${lunar.getMonthInChinese()}月${lunar.getDayInChinese()}`;

  const jieqiToday = String(lunar.getJieQi() || "").trim();
  let jieqi = jieqiToday;
  if (!jieqi) {
    try {
      jieqi = String(lunar.getPrevJieQi()?.getName?.() || "").trim();
    } catch (_) {}
  }

  let jieqiHint = "";
  try {
    const next = lunar.getNextJieQi();
    const nextName = next?.getName?.() || "";
    const nextSolar = next?.getSolar?.();
    const n = daysUntil(date, nextSolar);
    if (nextName && n != null && n > 0) {
      jieqiHint = `距${nextName}还有 ${n} 天`;
    }
  } catch (_) {}

  const festivals = uniq([
    ...(lunar.getFestivals?.() || []),
    ...(lunar.getOtherFestivals?.() || []),
  ]);

  const yi = take(uniq(lunar.getDayYi?.() || []), 5);
  const ji = take(uniq(lunar.getDayJi?.() || []), 5);

  const info = {
    solarText,
    lunarText,
    jieqi,
    jieqiHint,
    festivals,
    yi,
    ji,
  };
  info.jieqiLine = jieqiLineOf(info);
  return info;
}
