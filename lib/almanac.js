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
  const b = Date.UTC(solarDate.getYear(), solarDate.getMonth() - 1, solarDate.getDay());
  return Math.round((b - a) / 86400000);
}

/** 今日农历 / 节气 / 传统节日 / 宜忌（本地计算，无网络） */
export function getAlmanac(date = new Date()) {
  const y = date.getFullYear();
  const m = date.getMonth() + 1;
  const d = date.getDate();
  const solar = Solar.fromYmd(y, m, d);
  const lunar = solar.getLunar();

  const leap = lunar.getMonth() < 0 ? "闰" : "";
  const lunarText = `农历${leap}${lunar.getMonthInChinese()}月${lunar.getDayInChinese()}`;

  const jieqiToday = String(lunar.getJieQi() || "").trim();
  let jieqiHint = "";
  if (!jieqiToday) {
    try {
      const next = lunar.getNextJieQi();
      const nextName = next?.getName?.() || "";
      const nextSolar = next?.getSolar?.();
      const n = daysUntil(date, nextSolar);
      if (nextName && n != null && n > 0) {
        jieqiHint = `距${nextName}还有 ${n} 天`;
      }
    } catch (_) {}
  }

  const festivals = uniq([
    ...(lunar.getFestivals?.() || []),
    ...(lunar.getOtherFestivals?.() || []),
  ]);

  const yi = take(uniq(lunar.getDayYi?.() || []), 5);
  const ji = take(uniq(lunar.getDayJi?.() || []), 5);

  return {
    lunarText,
    jieqi: jieqiToday,
    jieqiHint,
    festivals,
    yi,
    ji,
  };
}
