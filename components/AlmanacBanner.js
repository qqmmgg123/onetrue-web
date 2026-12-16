"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "./AuthProvider";
import { getAlmanac } from "../lib/almanac";
import {
  fillDailyOpsPlaceholders,
  opsTextFromFields,
  shanghaiDayKey,
} from "../lib/daily-ops";
import { fetchDailyOps, saveDailyOps } from "../lib/api";
import {
  WEATHER_CITIES,
  WEATHER_CITY_AUTO,
  fetchWeather,
  getPreferredWeatherCity,
  setPreferredWeatherCity,
} from "../lib/weather";

export default function AlmanacBanner({ onReady, hidden = false }) {
  const { isLoggedIn, isAdmin } = useAuth();
  const info = useMemo(() => {
    try {
      return getAlmanac(new Date());
    } catch (_) {
      return null;
    }
  }, []);
  const [opsText, setOpsText] = useState("");
  const [weatherText, setWeatherText] = useState("");
  const [pickingCity, setPickingCity] = useState(false);
  const [prefCity, setPrefCity] = useState(() => getPreferredWeatherCity());
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const readySent = useRef(false);
  const onReadyRef = useRef(onReady);
  onReadyRef.current = onReady;

  const notifyReady = useCallback(() => {
    if (readySent.current) return;
    readySent.current = true;
    onReadyRef.current?.();
  }, []);

  const loadWeather = useCallback(async (force = false) => {
    try {
      const snap = await fetchWeather({ force });
      if (snap?.text) setWeatherText(snap.text);
    } catch (_) {}
  }, []);

  const reload = useCallback(async () => {
    if (!isLoggedIn) {
      setOpsText("");
      setLoading(false);
      notifyReady();
      return;
    }
    setLoading(true);
    try {
      const data = await fetchDailyOps(shanghaiDayKey());
      setOpsText(opsTextFromFields(data?.fields));
    } catch (_) {
      setOpsText("");
    } finally {
      setLoading(false);
      notifyReady();
    }
  }, [isLoggedIn, notifyReady]);

  useEffect(() => {
    readySent.current = false;
    if (!info) {
      setLoading(false);
      notifyReady();
      return undefined;
    }
    reload();
    return undefined;
  }, [reload, info, notifyReady]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const snap = await fetchWeather();
        if (!cancelled && snap?.text) setWeatherText(snap.text);
      } catch (_) {}
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  async function onPickCity(city) {
    setPreferredWeatherCity(city);
    setPrefCity(city);
    setPickingCity(false);
    setWeatherText(city ? `${city} · …` : "定位城市中…");
    await loadWeather(true);
  }

  if (!info || hidden || loading) return null;

  const ops = String(opsText || "").trim();
  const weather = String(weatherText || "").trim();
  const filled = ops
    ? fillDailyOpsPlaceholders(ops, { ...info, weatherText: weather })
    : "";
  const jieqiLine = info.jieqiLine || "";

  async function onSave() {
    setBusy(true);
    try {
      const text = String(draft || "").trim();
      await saveDailyOps({
        day: shanghaiDayKey(),
        fields: text ? { opsText: text } : {},
      });
      setOpsText(text);
      setEditing(false);
    } catch (e) {
      alert(e.message || "保存失败");
    } finally {
      setBusy(false);
    }
  }

  return (
    <aside className="almanac-banner" aria-label="今日黄历">
      {ops ? (
        <div className="almanac-line almanac-ops">
          {filled.split("\n").map((line, i) => (
            <div key={i}>{line || "\u00a0"}</div>
          ))}
        </div>
      ) : (
        <div className="almanac-stack">
          <div className="almanac-line almanac-title">{info.solarText}</div>
          <div className="almanac-line">{info.lunarText}</div>
          {jieqiLine ? <div className="almanac-line">{jieqiLine}</div> : null}
          <button
            type="button"
            className="almanac-weather-btn"
            onClick={() => setPickingCity(true)}
          >
            <span>{weather || "天气 · 点此选择城市"}</span>
            <span className="almanac-weather-caret" aria-hidden>
              ▾
            </span>
          </button>
          {info.yi.length || info.ji.length ? (
            <div className="almanac-rule" aria-hidden />
          ) : null}
          {info.yi.length ? (
            <div className="almanac-yj">
              <span className="almanac-k">宜</span>
              <span className="almanac-yj-text">{info.yi.join("、")}</span>
            </div>
          ) : null}
          {info.ji.length ? (
            <div className="almanac-yj">
              <span className="almanac-k">忌</span>
              <span className="almanac-yj-text">{info.ji.join("、")}</span>
            </div>
          ) : null}
        </div>
      )}

      {pickingCity ? (
        <div className="almanac-city-sheet" role="dialog" aria-label="天气城市">
          <div className="almanac-city-sheet-hd">
            <strong>天气城市</strong>
            <button
              type="button"
              className="btn ghost"
              onClick={() => setPickingCity(false)}
            >
              关闭
            </button>
          </div>
          <p className="almanac-city-hint">
            自动：定位到所在城市；也可手动指定。
          </p>
          <button
            type="button"
            className={`almanac-city-item${prefCity === WEATHER_CITY_AUTO ? " on" : ""}`}
            onClick={() => onPickCity(WEATHER_CITY_AUTO)}
          >
            自动定位城市
          </button>
          {WEATHER_CITIES.map((city) => (
            <button
              key={city}
              type="button"
              className={`almanac-city-item${prefCity === city ? " on" : ""}`}
              onClick={() => onPickCity(city)}
            >
              {city}
            </button>
          ))}
        </div>
      ) : null}

      {isAdmin ? (
        <div className="almanac-admin">
          {editing ? (
            <>
              <textarea
                className="almanac-ops-input"
                rows={6}
                value={draft}
                disabled={busy}
                onChange={(e) => setDraft(e.target.value)}
                placeholder={
                  "有内容则只显示本文。可用 {{solar}} {{lunar}} {{jieqiLine}} {{weather}} {{yi}} {{ji}}。清空恢复自动黄历。"
                }
              />
              <div className="almanac-admin-actions">
                <button
                  type="button"
                  className="btn ghost"
                  disabled={busy}
                  onClick={() => setEditing(false)}
                >
                  取消
                </button>
                <button
                  type="button"
                  className="btn"
                  disabled={busy}
                  onClick={onSave}
                >
                  {busy ? "保存中…" : "保存"}
                </button>
              </div>
            </>
          ) : (
            <button
              type="button"
              className="btn ghost"
              onClick={() => {
                setDraft(opsText);
                setEditing(true);
              }}
            >
              {ops ? "改运营文案" : "编辑今日"}
            </button>
          )}
        </div>
      ) : null}
    </aside>
  );
}
