import { pinyin } from "pinyin-pro";
import { deltaOpsFromBody, kStoredQuill } from "./quill-body";

const HAN = /[\u3400-\u9fff\uf900-\ufaff]/;

/** 是否汉字（含扩展区常用段） */
export function isHanChar(ch) {
  return HAN.test(ch);
}

function escapeHtml(s) {
  return String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** 单字 → ruby（非汉字也占位空 rt，避免标点飘） */
function charToRuby(ch) {
  if (ch === " ") return " ";
  if (ch === "\u00A0") return "&nbsp;";
  if (!isHanChar(ch)) {
    return `<ruby class="py-ruby py-punct">${escapeHtml(ch)}<rt class="py-rt">&nbsp;</rt></ruby>`;
  }
  const py = pinyin(ch, { toneType: "symbol", type: "array" })[0] || "";
  return `<ruby class="py-ruby">${escapeHtml(ch)}<rt class="py-rt">${escapeHtml(py)}</rt></ruby>`;
}

function annotateLine(text) {
  let out = "";
  for (const ch of String(text || "")) {
    out += charToRuby(ch);
  }
  return out;
}

function openInline(attrs = {}) {
  let s = "";
  if (attrs.bold) s += "<strong>";
  if (attrs.italic) s += "<em>";
  if (attrs.underline) s += "<u>";
  if (attrs.strike) s += "<s>";
  return s;
}

function closeInline(attrs = {}) {
  let s = "";
  if (attrs.strike) s += "</s>";
  if (attrs.underline) s += "</u>";
  if (attrs.italic) s += "</em>";
  if (attrs.bold) s += "</strong>";
  return s;
}

function alignClass(attrs = {}) {
  const a = attrs.align;
  if (a === "center") return " ql-align-center";
  if (a === "right") return " ql-align-right";
  if (a === "justify") return " ql-align-justify";
  return "";
}

/**
 * 正文 → 带声调注音的静态 HTML（不经 Quill，避免活动 DOM 被规范化/重复）。
 * 按 Delta 拆段，尽量保留加粗等行内样式与对齐。
 */
export function bodyToPinyinHtml(body, format = kStoredQuill) {
  const ops = deltaOpsFromBody(body, format);
  const paras = [];
  let line = "";
  let lineAttrs = {};

  const pushPara = () => {
    const cls = alignClass(lineAttrs);
    paras.push(
      `<p class="py-line${cls}">${line || "<br>"}</p>`,
    );
    line = "";
    lineAttrs = {};
  };

  for (const op of ops) {
    const ins = op?.insert;
    if (ins && typeof ins === "object") {
      // 图片等嵌入：注音模式下跳过占位
      continue;
    }
    if (typeof ins !== "string") continue;
    const attrs = op.attributes || {};
    const parts = ins.split("\n");
    for (let i = 0; i < parts.length; i++) {
      if (i > 0) pushPara();
      const chunk = parts[i];
      if (!chunk) continue;
      lineAttrs = attrs;
      line += openInline(attrs) + annotateLine(chunk) + closeInline(attrs);
    }
  }
  if (line || paras.length === 0) pushPara();
  return paras.join("");
}

/** 标题等纯文本 → 带 ruby 的 HTML */
export function pinyinRubyHtml(text) {
  return annotateLine(text);
}

/**
 * @deprecated 活动 Quill DOM 上加 ruby 会被规范化；保留供非 Quill 容器使用。
 */
export function applyPinyinRuby(root) {
  if (!root || typeof document === "undefined") return;
  const texts = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      if (!node?.nodeValue) return NodeFilter.FILTER_REJECT;
      const p = node.parentElement;
      if (!p) return NodeFilter.FILTER_REJECT;
      if (p.closest("ruby, .ql-ui, script, style")) {
        return NodeFilter.FILTER_REJECT;
      }
      return NodeFilter.FILTER_ACCEPT;
    },
  });
  let n = walker.nextNode();
  while (n) {
    texts.push(n);
    n = walker.nextNode();
  }
  for (const textNode of texts) {
    const raw = textNode.nodeValue || "";
    const frag = document.createDocumentFragment();
    const holder = document.createElement("span");
    holder.innerHTML = annotateLine(raw);
    while (holder.firstChild) frag.appendChild(holder.firstChild);
    textNode.parentNode?.replaceChild(frag, textNode);
  }
}
