"use client";

import { useEffect, useRef, useState } from "react";
import { bodyDisplayUrl, bodyListUrl, mediaDisplayUrl } from "../lib/media-url";
import { bodyToPinyinHtml } from "../lib/pinyin-ruby";
import { bodyToStaticHtml } from "../lib/quill-html";
import {
  deltaOpsFromBody,
  kStoredQuill,
  plainTextFromBody,
} from "../lib/quill-body";
import { openImageViewer } from "./ImageViewer";
import {
  displayText,
  ensureHanConverters,
  isHant,
} from "../lib/han-script";

function rewriteBodyImages(root, listMode) {
  if (!root || typeof window === "undefined") return;
  root.querySelectorAll("img[src]").forEach((img) => {
    const abs = img.dataset.rawSrc || img.getAttribute("src") || "";
    if (!abs || abs.startsWith("data:")) return;
    if (!img.dataset.rawSrc) img.dataset.rawSrc = abs;
    const next = listMode ? bodyListUrl(abs) : bodyDisplayUrl(abs);
    const fallback = mediaDisplayUrl(abs);
    const target = next || fallback;
    if (target && target !== img.getAttribute("src")) {
      img.setAttribute("src", target);
    }
  });
}

/**
 * 只读富文本。首屏先出静态 HTML（SEO / 无闪白），再挂 Quill；
 * 注音模式不经 Quill，直接出静态 ruby HTML。
 */
export default function QuillBodyView({
  body = "",
  format = kStoredQuill,
  emptyText = "（正文为空）",
  className = "",
  showPinyin = false,
  listMode = false,
  zoomable = false,
  skipConvert = false,
}) {
  const onImageClick = zoomable
    ? (e) => {
        const img = e.target?.closest?.("img");
        if (!img) return;
        e.stopPropagation();
        openImageViewer(img.dataset.rawSrc || img.getAttribute("src") || "");
      }
    : undefined;
  const zoomCls = zoomable ? " zoomable" : "";
  const hostRef = useRef(null);
  const quillRef = useRef(null);
  const plain = plainTextFromBody(body, format);
  const staticHtml = useMemoSafe(body, format);
  const [pinyinHtml, setPinyinHtml] = useState("");
  const [quillReady, setQuillReady] = useState(false);

  useEffect(() => {
    if (!showPinyin || !plain.trim()) {
      setPinyinHtml("");
      return;
    }
    setPinyinHtml(bodyToPinyinHtml(body, format));
  }, [body, format, plain, showPinyin]);

  useEffect(() => {
    if (!plain.trim() || showPinyin) {
      quillRef.current = null;
      setQuillReady(false);
      return;
    }
    let cancelled = false;
    setQuillReady(false);

    (async () => {
      const [{ default: Quill }] = await Promise.all([
        import("quill"),
        import("quill/dist/quill.snow.css"),
        isHant() && !skipConvert ? ensureHanConverters() : Promise.resolve(),
      ]);
      if (cancelled || !hostRef.current) return;
      hostRef.current.innerHTML = "";
      quillRef.current = new Quill(hostRef.current, {
        theme: "snow",
        readOnly: true,
        modules: { toolbar: false },
      });
      const ops = deltaOpsFromBody(body, format).map((op) =>
        typeof op?.insert === "string"
          ? { ...op, insert: skipConvert ? op.insert : displayText(op.insert) }
          : op,
      );
      quillRef.current.setContents({ ops }, "silent");
      requestAnimationFrame(() => {
        if (cancelled) return;
        rewriteBodyImages(quillRef.current?.root || hostRef.current, listMode);
        setQuillReady(true);
      });
    })();

    return () => {
      cancelled = true;
      quillRef.current = null;
    };
  }, [body, format, plain, showPinyin, listMode, skipConvert]);

  if (!plain.trim()) {
    if (!emptyText) return null;
    return <p className={`sub ${className}`.trim()}>{emptyText}</p>;
  }

  if (showPinyin) {
    return (
      <div
        className={`quill-host quill-host-ro quill-body-view quill-body-pinyin${zoomCls} ${className}`.trim()}
      data-hans={skipConvert ? "" : undefined}
        onClick={onImageClick}
      >
        <div
          className="py-static-body"
          dangerouslySetInnerHTML={{ __html: pinyinHtml }}
        />
      </div>
    );
  }

  return (
    <div
      className={`quill-host quill-host-ro quill-body-view${zoomCls} ${className}`.trim()}
      data-hans={skipConvert ? "" : undefined}
      onClick={onImageClick}
    >
      {!quillReady && staticHtml ? (
        <div
          className="ql-editor seo-body-static"
          dangerouslySetInnerHTML={{ __html: staticHtml }}
        />
      ) : null}
      <div
        ref={hostRef}
        hidden={!quillReady}
        style={quillReady ? undefined : { display: "none" }}
      />
    </div>
  );
}

function useMemoSafe(body, format) {
  try {
    return bodyToStaticHtml(body, format);
  } catch (_) {
    return "";
  }
}
