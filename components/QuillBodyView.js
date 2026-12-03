"use client";

import { useEffect, useRef, useState } from "react";
import { mediaDisplayUrl } from "../lib/media-url";
import { bodyToPinyinHtml } from "../lib/pinyin-ruby";
import {
  deltaOpsFromBody,
  kStoredQuill,
  plainTextFromBody,
} from "../lib/quill-body";

function rewriteHttpImages(root) {
  if (!root || typeof window === "undefined") return;
  if (window.location.protocol !== "https:") return;
  root.querySelectorAll('img[src^="http://"]').forEach((img) => {
    const abs = img.getAttribute("src") || "";
    if (!abs) return;
    if (!img.dataset.rawSrc) img.dataset.rawSrc = abs;
    const proxied = mediaDisplayUrl(abs);
    if (proxied && proxied !== abs) img.setAttribute("src", proxied);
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
        rewriteHttpImages(quillRef.current?.root || hostRef.current);
      });
    })();

    return () => {
      cancelled = true;
      quillRef.current = null;
    };
  }, [body, format, plain, showPinyin]);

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
