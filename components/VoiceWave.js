"use client";

import { useEffect, useRef } from "react";

const BARS = 28;
const MIN_SCALE = 0.08;
const NOISE_FLOOR = 0.02;

/** 听写波纹：按麦克风实时音量起伏，静音时保持平线 */
export default function VoiceWave({ active }) {
  const barsRef = useRef([]);

  useEffect(() => {
    const bars = barsRef.current;
    const flatten = () => {
      bars.forEach((el) => {
        if (el) el.style.transform = `scaleY(${MIN_SCALE})`;
      });
    };
    if (!active) {
      flatten();
      return undefined;
    }

    let cancelled = false;
    let raf = 0;
    let stream = null;
    let ctx = null;
    let level = 0;

    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        const AC = window.AudioContext || window.webkitAudioContext;
        ctx = new AC();
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 1024;
        ctx.createMediaStreamSource(stream).connect(analyser);
        const buf = new Uint8Array(analyser.fftSize);

        const tick = (t) => {
          analyser.getByteTimeDomainData(buf);
          let sum = 0;
          for (let i = 0; i < buf.length; i++) {
            const v = (buf[i] - 128) / 128;
            sum += v * v;
          }
          const rms = Math.sqrt(sum / buf.length);
          const target = Math.min(1, Math.max(0, rms - NOISE_FLOOR) * 6);
          level += (target - level) * (target > level ? 0.5 : 0.15);

          for (let i = 0; i < bars.length; i++) {
            const el = bars[i];
            if (!el) continue;
            const center = 1 - Math.abs(i - (BARS - 1) / 2) / (BARS / 2);
            const jitter = 0.65 + 0.35 * Math.sin(t / 120 + i * 0.9);
            const s = MIN_SCALE + level * (0.35 + 0.65 * center) * jitter;
            el.style.transform = `scaleY(${Math.min(1, s).toFixed(3)})`;
          }
          raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
      } catch (_) {
        flatten();
      }
    })();

    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      stream?.getTracks().forEach((t) => t.stop());
      ctx?.close?.();
      flatten();
    };
  }, [active]);

  return (
    <div className={`compose-voice-wave${active ? " on" : ""}`} aria-hidden>
      {Array.from({ length: BARS }).map((_, i) => (
        <span
          key={i}
          ref={(el) => {
            barsRef.current[i] = el;
          }}
        />
      ))}
    </div>
  );
}
