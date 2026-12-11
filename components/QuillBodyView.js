"use client";

import { useEffect, useRef, useState } from "react";
import { bodyDisplayUrl, bodyListUrl, mediaDisplayUrl } from "../lib/media-url";
import { bodyToPinyinHtml } from "../lib/pinyin-ruby";
import {
  deltaOpsFromBody,
  kStoredQuill,
  plainTextFromBody,
} from "../lib/quill-body";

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
 * 只读富文本。注音模式不经 Quill，直接出静态 ruby HTML（避免重复正文 / 汉字被清掉）。
 */
export default function QuillBodyView({
  body = "",
  format = kStoredQuill,
  emptyText = "（正文为空）",
  className = "",
  showPinyin = false,
  listMode = false,
}) {
  const hostRef = useRef(null);
  const quillRef = useRef(null);
  const plain = plainTextFromBody(body, format);
  const [pinyinHtml, setPinyinHtml] = useState("");

  useEffect(() => {
    if (!showPinyin || !plain.trim()) {
      setPinyinHtml("");
      return;
    }
    // 同步生成，避免异步 Quill 克隆带来双份 DOM
    setPinyinHtml(bodyToPinyinHtml(body, format));
  }, [body, format, plain, showPinyin]);

  // 普通模式：Quill 渲染
  useEffect(() => {
    if (!plain.trim() || showPinyin) {
      quillRef.current = null;
      return;
    }
    let cancelled = false;

    (async () => {
      const [{ default: Quill }] = await Promise.all([
        import("quill"),
        import("quill/dist/quill.snow.css"),
      ]);
      if (cancelled || !hostRef.current) return;
      quillRef.current = new Quill(hostRef.current, {
        theme: "snow",
        readOnly: true,
        modules: { toolbar: false },
      });
      quillRef.current.setContents(
        { ops: deltaOpsFromBody(body, format) },
        "silent",
      );
      requestAnimationFrame(() => {
        if (cancelled) return;
        rewriteBodyImages(quillRef.current?.root || hostRef.current, listMode);
      });
    })();

    return () => {
      cancelled = true;
      quillRef.current = null;
    };
  }, [body, format, plain, showPinyin, listMode]);

  if (!plain.trim()) {
    if (!emptyText) return null;
    return <p className={`sub ${className}`.trim()}>{emptyText}</p>;
  }

  if (showPinyin) {
    return (
      <div
        className={`quill-host quill-host-ro quill-body-view quill-body-pinyin ${className}`.trim()}
      >
        <div className="py-static-body" dangerouslySetInnerHTML={{ __html: pinyinHtml }} />
      </div>
    );
  }

  return (
    <div
      className={`quill-host quill-host-ro quill-body-view ${className}`.trim()}
    >
      <div ref={hostRef} />
    </div>
  );
}
