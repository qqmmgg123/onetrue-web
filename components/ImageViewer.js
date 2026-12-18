"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { mediaDisplayUrl, rewriteLegacyMediaUrl, stripImageProcess } from "../lib/media-url";

const EVENT = "tihu:image-viewer";
const MIN_SCALE = 1;
const MAX_SCALE = 5;

/** 全屏看原图（去掉七牛缩放参数）。任何页面直接调用即可。 */
export function openImageViewer(src) {
  const raw = String(src || "").trim();
  if (!raw || typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(EVENT, { detail: { src: raw } }));
}

export function originalImageUrl(src) {
  return stripImageProcess(rewriteLegacyMediaUrl(src));
}

function downloadName(url) {
  try {
    const last = new URL(url).pathname.split("/").filter(Boolean).pop() || "";
    if (/\.(jpe?g|png|gif|webp|heic|bmp)$/i.test(last)) return last;
    return `${last || "image"}.jpg`;
  } catch (_) {
    return "image.jpg";
  }
}

/** 挂一次在根布局；监听 openImageViewer。 */
export default function ImageViewerHost() {
  const [src, setSrc] = useState("");
  const [scale, setScale] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [downloading, setDownloading] = useState(false);
  const drag = useRef(null);

  const reset = useCallback(() => {
    setScale(1);
    setOffset({ x: 0, y: 0 });
  }, []);

  const close = useCallback(() => {
    setSrc("");
    reset();
  }, [reset]);

  useEffect(() => {
    const onOpen = (e) => {
      const raw = e?.detail?.src || "";
      if (!raw) return;
      reset();
      setSrc(originalImageUrl(raw));
    };
    window.addEventListener(EVENT, onOpen);
    return () => window.removeEventListener(EVENT, onOpen);
  }, [reset]);

  useEffect(() => {
    if (!src) return undefined;
    const onKey = (e) => {
      if (e.key === "Escape") close();
      else if (e.key === "+" || e.key === "=") zoomBy(1.25);
      else if (e.key === "-") zoomBy(0.8);
    };
    window.addEventListener("keydown", onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [src, close]);

  function clampScale(v) {
    return Math.min(MAX_SCALE, Math.max(MIN_SCALE, v));
  }

  function zoomBy(factor) {
    setScale((s) => {
      const next = clampScale(s * factor);
      if (next === 1) setOffset({ x: 0, y: 0 });
      return next;
    });
  }

  function onWheel(e) {
    e.preventDefault();
    zoomBy(e.deltaY < 0 ? 1.15 : 1 / 1.15);
  }

  function onPointerDown(e) {
    if (scale <= 1) return;
    e.currentTarget.setPointerCapture?.(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, ox: offset.x, oy: offset.y };
  }

  function onPointerMove(e) {
    const d = drag.current;
    if (!d) return;
    setOffset({ x: d.ox + (e.clientX - d.x), y: d.oy + (e.clientY - d.y) });
  }

  function onPointerUp() {
    drag.current = null;
  }

  async function download() {
    if (!src || downloading) return;
    setDownloading(true);
    const name = downloadName(src);
    try {
      const res = await fetch(
        `/api/media/proxy?dl=1&u=${encodeURIComponent(src)}`,
      );
      if (!res.ok) throw new Error(String(res.status));
      const blob = await res.blob();
      const href = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = href;
      a.download = name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(href), 1000);
    } catch (_) {
      window.open(mediaDisplayUrl(src), "_blank", "noopener");
    } finally {
      setDownloading(false);
    }
  }

  if (!src) return null;

  return (
    <div
      className="image-viewer"
      role="dialog"
      aria-modal="true"
      aria-label="查看图片"
      onClick={close}
      onWheel={onWheel}
    >
      <div className="image-viewer-stage">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={mediaDisplayUrl(src)}
          alt=""
          draggable={false}
          className={`image-viewer-img${scale > 1 ? " zoomed" : ""}`}
          style={{
            transform: `translate(${offset.x}px, ${offset.y}px) scale(${scale})`,
          }}
          onClick={(e) => e.stopPropagation()}
          onDoubleClick={(e) => {
            e.stopPropagation();
            if (scale > 1) reset();
            else setScale(2.5);
          }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
        />
      </div>
      <div className="image-viewer-bar" onClick={(e) => e.stopPropagation()}>
        <button
          type="button"
          className="img-chip-btn"
          title="缩小"
          aria-label="缩小"
          disabled={scale <= MIN_SCALE}
          onClick={() => zoomBy(0.8)}
        >
          <ChipIcon d="M5 12h14" />
        </button>
        <button
          type="button"
          className="img-chip-btn"
          title="放大"
          aria-label="放大"
          disabled={scale >= MAX_SCALE}
          onClick={() => zoomBy(1.25)}
        >
          <ChipIcon d="M12 5v14M5 12h14" />
        </button>
        <button
          type="button"
          className="img-chip-btn"
          title="下载原图"
          aria-label="下载原图"
          disabled={downloading}
          onClick={download}
        >
          <ChipIcon d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19.5h14" />
        </button>
        <button
          type="button"
          className="img-chip-btn"
          title="关闭"
          aria-label="关闭"
          onClick={close}
        >
          <ChipIcon d="M6 6l12 12M18 6 6 18" />
        </button>
      </div>
    </div>
  );
}

function ChipIcon({ d }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="20"
      height="20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d={d} />
    </svg>
  );
}
