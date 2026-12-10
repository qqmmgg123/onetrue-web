"use client";

import { useEffect, useMemo, useState } from "react";
import { pinyinRubyHtml } from "../lib/pinyin-ruby";
import {
  compareCopyInput,
  copyUnitsFromArticleBody,
  isHanChar,
  nextHanIndex,
} from "../lib/copy-practice";
import HanziStroke from "./HanziStroke";

export default function CopyPractice({
  body = "",
  format = "quill",
  showPinyin = false,
  onExit,
}) {
  const units = useMemo(
    () => copyUnitsFromArticleBody(body, format),
    [body, format],
  );
  const [idx, setIdx] = useState(0);
  const [input, setInput] = useState("");
  const [peek, setPeek] = useState(true);
  const [strict, setStrict] = useState(true);

  useEffect(() => {
    setIdx(0);
    setInput("");
  }, [body, format]);

  if (!units.length) {
    return (
      <div className="copy-practice">
        <div className="copy-practice-toolbar">
          <span className="sub">没有可抄写的正文</span>
          <button type="button" className="btn ghost" onClick={onExit}>
            退出抄写
          </button>
        </div>
      </div>
    );
  }

  const safeIdx = Math.min(idx, units.length - 1);
  const target = units[safeIdx] || "";
  const { status, done, extra } = compareCopyInput(target, input);
  const focusI = nextHanIndex(target, input);
  const focusChar = focusI >= 0 ? target[focusI] : "";

  function go(delta) {
    setIdx((v) => Math.max(0, Math.min(units.length - 1, v + delta)));
    setInput("");
  }

  return (
    <div className="copy-practice">
      <div className="copy-practice-toolbar">
        <span className="copy-progress">
          {safeIdx + 1} / {units.length}
        </span>
        <label className="copy-check">
          <input
            type="checkbox"
            checked={peek}
            onChange={(e) => setPeek(e.target.checked)}
          />
          看原文
        </label>
        <label className="copy-check">
          <input
            type="checkbox"
            checked={strict}
            onChange={(e) => setStrict(e.target.checked)}
          />
          对字校对
        </label>
        <div style={{ flex: 1 }} />
        <button type="button" className="btn ghost" onClick={onExit}>
          退出抄写
        </button>
      </div>

      {peek ? (
        <div
          className={`copy-ref${showPinyin ? " copy-ref-pinyin" : ""}`}
          {...(showPinyin
            ? {
                dangerouslySetInnerHTML: {
                  __html: pinyinRubyHtml(target),
                },
              }
            : { children: target })}
        />
      ) : (
        <div className="copy-ref copy-ref-hidden sub">原文已隐藏 · 凭记忆抄写</div>
      )}

      {strict ? (
        <div className="copy-compare" aria-hidden>
          {Array.from(target).map((ch, i) => {
            const st = status[i] || "pending";
            if (st === "skip") {
              return (
                <span key={i} className="copy-ch skip">
                  {ch}
                </span>
              );
            }
            return (
              <span
                key={i}
                className={`copy-ch ${st}${i === focusI ? " focus" : ""}`}
              >
                {ch}
              </span>
            );
          })}
        </div>
      ) : null}

      <div className="copy-main">
        <div className="copy-input-wrap">
          <label className="sub">抄写</label>
          <textarea
            className="copy-input"
            rows={3}
            value={input}
            placeholder="在此逐字抄写本句…"
            onChange={(e) => setInput(e.target.value)}
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
          />
          <div className="copy-nav">
            <button
              type="button"
              className="btn ghost"
              disabled={safeIdx <= 0}
              onClick={() => go(-1)}
            >
              上一句
            </button>
            <button
              type="button"
              className="btn"
              disabled={safeIdx >= units.length - 1 || (strict && !done)}
              onClick={() => go(1)}
            >
              {safeIdx >= units.length - 1
                ? "已是最后一句"
                : strict && !done
                  ? "抄对后再下一句"
                  : "下一句"}
            </button>
          </div>
          {strict && extra ? (
            <p className="sub copy-hint">多打了字，请对照删减</p>
          ) : null}
          {strict && done ? (
            <p className="sub copy-hint ok">本句已抄对</p>
          ) : null}
        </div>

        <div className="copy-stroke-panel">
          <div className="sub" style={{ marginBottom: 6 }}>
            笔画对照
            {focusChar && isHanChar(focusChar) ? ` · ${focusChar}` : ""}
          </div>
          <HanziStroke char={focusChar} />
        </div>
      </div>
    </div>
  );
}
