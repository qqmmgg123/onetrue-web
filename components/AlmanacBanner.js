"use client";

import { useMemo } from "react";
import { getAlmanac } from "../lib/almanac";

export default function AlmanacBanner() {
  const info = useMemo(() => {
    try {
      return getAlmanac(new Date());
    } catch (_) {
      return null;
    }
  }, []);

  if (!info) return null;

  const line1 = [info.lunarText, info.jieqi].filter(Boolean).join(" · ");
  const line2 = info.jieqi && !info.festivals.length ? "" : info.jieqiHint;

  return (
    <aside className="almanac-banner" aria-label="今日黄历">
      <div className="almanac-line almanac-title">{line1}</div>
      {info.festivals.length ? (
        <div className="almanac-line">节日：{info.festivals.join("、")}</div>
      ) : line2 ? (
        <div className="almanac-line">{line2}</div>
      ) : null}
      {info.yi.length ? (
        <div className="almanac-line">
          <span className="almanac-k">宜</span>
          {info.yi.join("、")}
        </div>
      ) : null}
      {info.ji.length ? (
        <div className="almanac-line">
          <span className="almanac-k">忌</span>
          {info.ji.join("、")}
        </div>
      ) : null}
    </aside>
  );
}
