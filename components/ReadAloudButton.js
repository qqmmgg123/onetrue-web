"use client";

import { useEffect, useRef, useState } from "react";
import { plainTextFromBody } from "../lib/format";
import { IconSpeaker } from "./icons";

/**
 * 系统 TTS 朗读正文：播放 / 暂停 / 停止。
 * 依赖浏览器 speechSynthesis；无中文音色时仍会尝试朗读。
 */
export default function ReadAloudButton({
  title = "",
  body = "",
  format = "plain",
  className = "btn ghost",
  iconOnly = false,
}) {
  const [speaking, setSpeaking] = useState(false);
  const [paused, setPaused] = useState(false);
  const utterRef = useRef(null);

  function supported() {
    return typeof window !== "undefined" && "speechSynthesis" in window;
  }

  function stop() {
    try {
      window.speechSynthesis?.cancel();
    } catch (_) {}
    utterRef.current = null;
    setSpeaking(false);
    setPaused(false);
  }

  useEffect(() => () => stop(), []);

  // 换文即停
  useEffect(() => {
    stop();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [title, body, format]);

  function pickZhVoice() {
    try {
      const voices = window.speechSynthesis.getVoices() || [];
      return (
        voices.find((v) => /zh-CN|zh_CN|Chinese\s*\(China\)/i.test(v.lang)) ||
        voices.find((v) => /^zh/i.test(v.lang)) ||
        null
      );
    } catch (_) {
      return null;
    }
  }

  function speakText() {
    const plain = plainTextFromBody(body, format).replace(/\s+/g, " ").trim();
    const text = [String(title || "").trim(), plain].filter(Boolean).join("。");
    if (!text) return;
    stop();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = "zh-CN";
    u.rate = 0.92;
    const voice = pickZhVoice();
    if (voice) u.voice = voice;
    u.onend = () => {
      utterRef.current = null;
      setSpeaking(false);
      setPaused(false);
    };
    u.onerror = () => {
      utterRef.current = null;
      setSpeaking(false);
      setPaused(false);
    };
    utterRef.current = u;
    window.speechSynthesis.speak(u);
    setSpeaking(true);
    setPaused(false);
  }

  function onClick() {
    if (!supported()) {
      window.alert("当前浏览器不支持朗读");
      return;
    }
    try {
      window.speechSynthesis.getVoices();
    } catch (_) {}

    if (speaking && !paused) {
      try {
        window.speechSynthesis.pause();
        setPaused(true);
      } catch (_) {
        stop();
      }
      return;
    }
    if (speaking && paused) {
      try {
        window.speechSynthesis.resume();
        setPaused(false);
      } catch (_) {
        speakText();
      }
      return;
    }
    speakText();
  }

  const label = !speaking ? "朗读" : paused ? "继续" : "暂停";

  if (iconOnly) {
    return (
      <button
        type="button"
        className={className}
        title={label}
        aria-label={label}
        aria-pressed={speaking && !paused}
        onClick={onClick}
      >
        <IconSpeaker />
      </button>
    );
  }

  return (
    <button type="button" className={className} onClick={onClick}>
      {label}
    </button>
  );
}
