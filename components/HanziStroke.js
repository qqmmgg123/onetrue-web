"use client";

import { useEffect, useRef, useState } from "react";
import { isHanChar } from "../lib/copy-practice";

let hanziWriterPromise = null;

function loadHanziWriter() {
  if (typeof window === "undefined") return Promise.reject(new Error("ssr"));
  if (window.HanziWriter) return Promise.resolve(window.HanziWriter);
  if (hanziWriterPromise) return hanziWriterPromise;
  hanziWriterPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector("script[data-hanzi-writer]");
    if (existing) {
      existing.addEventListener("load", () => resolve(window.HanziWriter));
      existing.addEventListener("error", reject);
      return;
    }
    const s = document.createElement("script");
    // 同源静态资源，避免国内直连 jsDelivr
    s.src = "/vendor/hanzi-writer.min.js";
    s.async = true;
    s.dataset.hanziWriter = "1";
    s.onload = () => resolve(window.HanziWriter);
    s.onerror = () => reject(new Error("hanzi-writer load failed"));
    document.head.appendChild(s);
  });
  return hanziWriterPromise;
}

function charDataLoader(char, onComplete) {
  const enc = encodeURIComponent(char);
  fetch(`/api/hanzi/${enc}`, { credentials: "omit" })
    .then((r) => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json();
    })
    .then((data) => onComplete(data))
    .catch(() => onComplete(null));
}

/**
 * 笔画对照：hanzi-writer 逐笔动画（只读演示，非手写板）。
 */
export default function HanziStroke({
  char = "",
  size = 132,
  autoPlay = true,
}) {
  const hostRef = useRef(null);
  const writerRef = useRef(null);
  const [err, setErr] = useState("");

  useEffect(() => {
    let cancelled = false;
    const ch = String(char || "").trim().slice(0, 1);
    setErr("");
    if (writerRef.current) {
      try {
        writerRef.current.hideCharacter();
      } catch (_) {}
      writerRef.current = null;
    }
    if (hostRef.current) hostRef.current.innerHTML = "";
    if (!ch || !isHanChar(ch) || !hostRef.current) return undefined;

    (async () => {
      try {
        const HanziWriter = await loadHanziWriter();
        if (cancelled || !hostRef.current || !HanziWriter) return;
        const writer = HanziWriter.create(hostRef.current, ch, {
          width: size,
          height: size,
          padding: 8,
          showOutline: true,
          strokeAnimationSpeed: 1,
          delayBetweenStrokes: 180,
          strokeColor: "#222",
          outlineColor: "#ddd",
          drawingWidth: 20,
          charDataLoader,
        });
        writerRef.current = writer;
        if (autoPlay) writer.animateCharacter();
        else writer.showCharacter();
      } catch (_) {
        if (!cancelled) setErr("暂无此字笔画");
      }
    })();

    return () => {
      cancelled = true;
      writerRef.current = null;
    };
  }, [char, size, autoPlay]);

  const ch = String(char || "").trim().slice(0, 1);
  if (!ch || !isHanChar(ch)) {
    return (
      <div className="copy-stroke-empty" style={{ width: size, height: size }}>
        <span className="sub">标点无需笔画</span>
      </div>
    );
  }

  return (
    <div className="copy-stroke">
      <div ref={hostRef} className="copy-stroke-canvas" />
      {err ? <div className="sub copy-stroke-err">{err}</div> : null}
      <button
        type="button"
        className="btn ghost"
        style={{ marginTop: 6 }}
        onClick={() => {
          try {
            writerRef.current?.animateCharacter?.();
          } catch (_) {}
        }}
      >
        重播笔画
      </button>
    </div>
  );
}
