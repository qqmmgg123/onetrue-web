import { deltaOpsFromBody, kStoredQuill } from "./quill-body";

/** 转义 HTML 文本节点 */
export function escapeHtml(s) {
  return String(s || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** 服务端安全的图片 URL（不依赖 window / client media-url） */
function staticImageSrc(url) {
  let raw = String(url || "").trim();
  if (!raw) return "";
  raw = raw.replace(/https?:\/\/storage\.otrue\.top/gi, "https://storage.tihu.life");
  raw = raw.replace(/^http:\/\/storage\.tihu\.life/i, "https://storage.tihu.life");
  return raw;
}

/**
 * Quill Delta / 存库 body → 静态 HTML（SSR / 无 JS 可读）。
 * 覆盖段落、标题、列表、链接、加粗斜体、图片；不做完整 Quill 对齐。
 */
export function bodyToStaticHtml(body, format = kStoredQuill) {
  const ops = deltaOpsFromBody(body, format);
  if (!ops?.length) return "";

  const blocks = [];
  let inline = "";
  let listType = null; // "ol" | "ul" | null
  let listItems = [];

  function flushList() {
    if (!listType || !listItems.length) {
      listType = null;
      listItems = [];
      return;
    }
    const tag = listType;
    blocks.push(
      `<${tag}>${listItems.map((li) => `<li>${li || "<br>"}</li>`).join("")}</${tag}>`,
    );
    listType = null;
    listItems = [];
  }

  function flushBlock(attrs) {
    const a = attrs || {};
    const text = inline;
    inline = "";
    if (a.list === "ordered" || a.list === "bullet") {
      const next = a.list === "ordered" ? "ol" : "ul";
      if (listType && listType !== next) flushList();
      listType = next;
      listItems.push(text || "");
      return;
    }
    flushList();
    if (a.blockquote) {
      blocks.push(`<blockquote>${text || "<br>"}</blockquote>`);
      return;
    }
    if (a.header === 1) {
      blocks.push(`<h2>${text || "<br>"}</h2>`);
      return;
    }
    if (a.header === 2) {
      blocks.push(`<h3>${text || "<br>"}</h3>`);
      return;
    }
    if (a.header === 3) {
      blocks.push(`<h4>${text || "<br>"}</h4>`);
      return;
    }
    if (a["code-block"]) {
      blocks.push(`<pre><code>${text || ""}</code></pre>`);
      return;
    }
    blocks.push(`<p>${text || "<br>"}</p>`);
  }

  function wrapInline(html, attrs) {
    let out = html;
    const a = attrs || {};
    if (a.code) out = `<code>${out}</code>`;
    if (a.bold) out = `<strong>${out}</strong>`;
    if (a.italic) out = `<em>${out}</em>`;
    if (a.underline) out = `<u>${out}</u>`;
    if (a.strike) out = `<s>${out}</s>`;
    if (a.link) {
      const href = escapeHtml(String(a.link));
      out = `<a href="${href}" rel="noopener noreferrer">${out}</a>`;
    }
    return out;
  }

  for (const op of ops) {
    const ins = op?.insert;
    const attrs = op?.attributes || {};
    if (ins && typeof ins === "object") {
      if (ins.image) {
        const src = escapeHtml(staticImageSrc(ins.image));
        if (src) inline += `<img src="${src}" alt="" loading="lazy" />`;
      }
      continue;
    }
    if (typeof ins !== "string") continue;
    const parts = ins.split("\n");
    for (let i = 0; i < parts.length; i++) {
      const chunk = parts[i];
      if (chunk) {
        inline += wrapInline(escapeHtml(chunk).replace(/\u00A0/g, " "), attrs);
      }
      if (i < parts.length - 1) {
        flushBlock(attrs);
      }
    }
  }
  if (inline) flushBlock({});
  flushList();
  return blocks.join("");
}
