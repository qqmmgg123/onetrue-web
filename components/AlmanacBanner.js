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

  if (!info || hidden || loading) return null;

  const line1 = [info.lunarText, info.jieqi].filter(Boolean).join(" · ");
  const line2 = info.jieqi && !info.festivals.length ? "" : info.jieqiHint;
  const ops = String(opsText || "").trim();
  const filled = ops ? fillDailyOpsPlaceholders(ops, info) : "";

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
        <>
          <div className="almanac-line almanac-title">{line1}</div>
          {info.festivals.length ? (
            <div className="almanac-line">
              节日：{info.festivals.join("、")}
            </div>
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
        </>
      )}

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
                  "有内容则只显示本文。可用 {{lunar}} {{jieqiHint}} {{yi}} {{ji}}。清空恢复自动黄历。"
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
