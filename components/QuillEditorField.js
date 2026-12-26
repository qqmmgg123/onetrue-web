"use client";

import { forwardRef, useEffect, useImperativeHandle, useRef } from "react";
import { apiUploadNoteImage } from "../lib/client-api";
import { mediaDisplayUrl } from "../lib/media-url";
import { deltaOpsFromBody, kStoredQuill } from "../lib/quill-body";
import {
  displayText,
  ensureHanConverters,
  hansForSave,
  isHant,
} from "../lib/han-script";
import { openImageViewer } from "./ImageViewer";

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

/** 与 App 对齐：标题(H1–H3)/粗斜体/列表/对齐 + 插图（不下发字号） */
const TOOLBAR = [
  [{ header: [1, 2, 3, false] }],
  ["bold", "italic"],
  [{ list: "ordered" }, { list: "bullet" }],
  [{ align: [] }],
  ["image"],
  ["clean"],
];

function hantOps(ops) {
  if (!isHant()) return ops;
  return (ops || []).map((op) =>
    typeof op?.insert === "string"
      ? { ...op, insert: displayText(op.insert) }
      : op,
  );
}

function hansOps(ops) {
  if (!isHant()) return ops;
  return (ops || []).map((op) =>
    typeof op?.insert === "string"
      ? { ...op, insert: hansForSave(op.insert) }
      : op,
  );
}

function emitChange(q, onChange) {
  if (!q || !onChange) return;
  const next = hansOps(q.getContents()?.ops || []);
  const plain = hansForSave(q.getText().replace(/\n+$/, ""));
  onChange(next, plain);
}

const QuillEditorField = forwardRef(function QuillEditorField(
  {
    body = "",
    format = kStoredQuill,
    onChange,
    placeholder = "写点什么…",
    readOnly = false,
    minHeight = 180,
  },
  ref,
) {
  const hostRef = useRef(null);
  const editorRef = useRef(null);
  const quillRef = useRef(null);
  const onChangeRef = useRef(onChange);
  const seedRef = useRef({ body, format });
  const readOnlyRef = useRef(readOnly);
  /** imperative 写入后跳过下一次 body prop 同步，避免 AI 连续改写被旧 seed 打回 */
  const skipSeedSyncRef = useRef(0);
  onChangeRef.current = onChange;
  readOnlyRef.current = readOnly;

  useImperativeHandle(ref, () => ({
    getPlain() {
      const q = quillRef.current;
      return q ? hansForSave(q.getText().replace(/\n+$/, "")) : "";
    },
    getOps() {
      return hansOps(quillRef.current?.getContents()?.ops || [{ insert: "\n" }]);
    },
    insertText(text) {
      const q = quillRef.current;
      const t = String(text || "");
      if (!q || !t) return;
      const range = q.getSelection(true);
      const index =
        range && typeof range.index === "number"
          ? range.index
          : Math.max(0, q.getLength() - 1);
      const shown = displayText(t);
      q.insertText(index, shown, "user");
      q.setSelection(index + shown.length, 0, "silent");
      emitChange(q, onChangeRef.current);
    },
    replacePlain(plain) {
      const text = displayText(String(plain || ""));
      const withNl = text.endsWith("\n") ? text : `${text}\n`;
      const ops = [{ insert: withNl }];
      const q = quillRef.current;
      if (q) {
        skipSeedSyncRef.current += 1;
        q.setContents(ops, "user");
        emitChange(q, onChangeRef.current);
      }
      return ops;
    },
    appendPlain(plain) {
      const add = String(plain || "").replace(/\n+$/, "").trim();
      if (!add) return this.getOps?.() || [{ insert: "\n" }];
      const cur = this.getPlain?.() || "";
      const next = cur.trim() ? `${cur.trim()}\n${add}` : add;
      return this.replacePlain(next);
    },
    replaceDelta(delta) {
      const opsIn = Array.isArray(delta) ? delta : delta?.ops || [];
      const ops = hantOps(opsIn.length ? opsIn : [{ insert: "\n" }]);
      const q = quillRef.current;
      if (q) {
        skipSeedSyncRef.current += 1;
        q.setContents(ops, "user");
        emitChange(q, onChangeRef.current);
      }
      return ops;
    },
    getFormat() {
      const q = quillRef.current;
      if (!q) return {};
      const range = q.getSelection(true);
      if (!range) return {};
      return q.getFormat(range) || {};
    },
    pickImage() {
      const q = quillRef.current;
      if (!q) return;
      const input = document.createElement("input");
      input.type = "file";
      input.accept = "image/*";
      input.onchange = async () => {
        const file = input.files?.[0];
        if (!file) return;
        try {
          const { url } = await apiUploadNoteImage(file, {
            kind: "note-images",
          });
          const range = q.getSelection(true);
          const index =
            range && typeof range.index === "number"
              ? range.index
              : Math.max(0, q.getLength() - 1);
          q.insertEmbed(index, "image", url, "user");
          q.insertText(index + 1, "\n", "user");
          q.setSelection(index + 2, 0, "silent");
          emitChange(q, onChangeRef.current);
          requestAnimationFrame(() =>
            rewriteHttpImages(q.root || editorRef.current),
          );
        } catch (e) {
          window.alert(e?.message || "图片上传失败");
        }
      };
      input.click();
    },
    insertDivider() {
      const q = quillRef.current;
      if (!q) return;
      const range = q.getSelection(true);
      const index =
        range && typeof range.index === "number"
          ? range.index
          : Math.max(0, q.getLength() - 1);
      q.insertEmbed(index, "divider", true, "user");
      q.insertText(index + 1, "\n", "user");
      q.setSelection(index + 2, 0, "silent");
      emitChange(q, onChangeRef.current);
    },
    clearFormat() {
      const q = quillRef.current;
      if (!q) return;
      const range = q.getSelection(true);
      if (!range) return;
      const len = range.length || 1;
      q.removeFormat(range.index, len, "user");
      emitChange(q, onChangeRef.current);
    },
    toggleFormat(name) {
      const q = quillRef.current;
      if (!q) return;
      let range = q.getSelection(true);
      if (!range) {
        range = { index: Math.max(0, q.getLength() - 1), length: 0 };
      }
      const cur = q.getFormat(range) || {};
      if (name === "header") {
        q.formatLine(range.index, range.length, "header", cur.header === 1 ? false : 1);
      } else if (name === "bold") {
        q.format("bold", !cur.bold, "user");
      } else if (name === "underline") {
        q.format("underline", !cur.underline, "user");
      } else if (name === "ordered") {
        q.formatLine(range.index, range.length, "list", cur.list === "ordered" ? false : "ordered");
      } else if (name === "bullet") {
        q.formatLine(range.index, range.length, "list", cur.list === "bullet" ? false : "bullet");
      } else if (name === "blockquote") {
        q.formatLine(range.index, range.length, "blockquote", !cur.blockquote);
      }
      emitChange(q, onChangeRef.current);
    },
    applyFormat(ops = {}) {
      const q = quillRef.current;
      if (!q) return;
      let range = q.getSelection(true);
      if (!range) {
        range = { index: Math.max(0, q.getLength() - 1), length: 0 };
      }
      const wantsInline =
        ops.bold === true || (ops.size != null && String(ops.size).trim());
      const wantsBlock =
        ops.header !== undefined ||
        ops.list !== undefined ||
        ops.align !== undefined;
      // 行内且无选区：可扩到整篇（AI）；块级标题等绝不扩选，只改当前行
      if (wantsInline && !wantsBlock && range.length === 0) {
        const len = Math.max(0, q.getLength() - 1);
        if (len > 0) range = { index: 0, length: len };
      }
      if (ops.bold === true && range.length > 0) {
        q.formatText(range.index, range.length, "bold", true);
      }
      if (typeof ops.header === "number") {
        q.formatLine(range.index, range.length, "header", ops.header || false);
      } else if (ops.header === null) {
        q.formatLine(range.index, range.length, "header", false);
      }
      if (ops.list === "ordered") {
        q.formatLine(range.index, range.length, "list", "ordered");
      } else if (ops.list === "bullet") {
        q.formatLine(range.index, range.length, "list", "bullet");
      } else if (ops.list === "none") {
        q.formatLine(range.index, range.length, "list", false);
      }
      if (ops.align === "left" || ops.align === "") {
        q.formatLine(range.index, range.length, "align", false);
      } else if (
        ops.align === "center" ||
        ops.align === "right" ||
        ops.align === "justify"
      ) {
        q.formatLine(range.index, range.length, "align", ops.align);
      }
      // 字号工具已下线；有显式选区时仍兼容旧 AI 指令
      if (ops.size && range.length > 0) {
        q.formatText(range.index, range.length, "size", ops.size);
      }
      emitChange(q, onChangeRef.current);
    },
  }));

  // 只初始化一次；readOnly 切换只用 enable，避免 snow 工具栏重复挂载
  useEffect(() => {
    let cancelled = false;
    let q = null;

    (async () => {
      const [{ default: Quill }] = await Promise.all([
        import("quill"),
        import("quill/dist/quill.snow.css"),
        isHant() ? ensureHanConverters() : Promise.resolve(),
      ]);
      if (cancelled || !editorRef.current || quillRef.current) return;
      if (!Quill.imports?.["formats/divider"]) {
        const BlockEmbed = Quill.import("blots/block/embed");
        class DividerBlot extends BlockEmbed {}
        DividerBlot.blotName = "divider";
        DividerBlot.tagName = "hr";
        Quill.register(DividerBlot);
      }

      q = new Quill(editorRef.current, {
        theme: "snow",
        placeholder,
        readOnly: Boolean(readOnlyRef.current),
        modules: {
          toolbar: {
            container: TOOLBAR,
            handlers: {
              // 标题是块级格式：只改光标/选区覆盖的行，禁止误伤全文
              header(value) {
                const range = q.getSelection(true);
                if (!range) return;
                q.formatLine(
                  range.index,
                  range.length,
                  "header",
                  value || false,
                );
              },
              image() {
                const input = document.createElement("input");
                input.type = "file";
                input.accept = "image/*";
                input.onchange = async () => {
                  const file = input.files?.[0];
                  if (!file) return;
                  try {
                    const { url } = await apiUploadNoteImage(file, {
                      kind: "note-images",
                    });
                    const range = q.getSelection(true);
                    const index =
                      range && typeof range.index === "number"
                        ? range.index
                        : Math.max(0, q.getLength() - 1);
                    q.insertEmbed(index, "image", url, "user");
                    q.insertText(index + 1, "\n", "user");
                    q.setSelection(index + 2, 0, "silent");
                    emitChange(q, onChangeRef.current);
                    requestAnimationFrame(() =>
                      rewriteHttpImages(q.root || editorRef.current),
                    );
                  } catch (e) {
                    window.alert(e?.message || "图片上传失败");
                  }
                };
                input.click();
              },
            },
          },
        },
      });
      const ops = hantOps(
        deltaOpsFromBody(seedRef.current.body, seedRef.current.format),
      );
      q.setContents(ops, "silent");
      rewriteHttpImages(q.root || editorRef.current);
      let composing = false;
      const paintHant = () => {
        if (!isHant() || composing || !q) return;
        const cur = q.getContents()?.ops || [];
        const next = hantOps(cur);
        if (JSON.stringify(next) === JSON.stringify(cur)) return;
        const sel = q.getSelection();
        q.setContents(next, "silent");
        if (sel) {
          const max = Math.max(0, q.getLength() - 1);
          q.setSelection(
            Math.min(sel.index, max),
            Math.min(sel.length, Math.max(0, max - sel.index)),
            "silent",
          );
        }
      };
      q.root.addEventListener("compositionstart", () => {
        composing = true;
      });
      q.root.addEventListener("compositionend", () => {
        composing = false;
        paintHant();
        emitChange(q, onChangeRef.current);
      });
      q.on("text-change", (_delta, _old, source) => {
        if (source !== "user") return;
        paintHant();
        emitChange(q, onChangeRef.current);
        requestAnimationFrame(() =>
          rewriteHttpImages(q.root || editorRef.current),
        );
      });
      q.root.addEventListener("click", (e) => {
        const img = e.target?.closest?.("img");
        if (!img) return;
        openImageViewer(img.dataset.rawSrc || img.getAttribute("src"), {
          download: Boolean(readOnlyRef.current),
        });
      });
      if (readOnlyRef.current) q.enable(false);
      quillRef.current = q;
    })();

    return () => {
      cancelled = true;
      quillRef.current = null;
      q = null;
      // Quill snow 会在容器旁插入 .ql-toolbar；整宿主清空，避免残留双栏
      if (hostRef.current) {
        hostRef.current.innerHTML = "";
        const ed = document.createElement("div");
        editorRef.current = ed;
        hostRef.current.appendChild(ed);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 仅挂载一次
  }, []);

  useEffect(() => {
    const q = quillRef.current;
    if (!q) return;
    q.enable(!readOnly);
  }, [readOnly]);

  useEffect(() => {
    const q = quillRef.current;
    if (!q) return;
    const prev = seedRef.current;
    if (prev.body === body && prev.format === format) return;
    seedRef.current = { body, format };
    if (skipSeedSyncRef.current > 0) {
      skipSeedSyncRef.current -= 1;
      return;
    }
    const ops = hantOps(deltaOpsFromBody(body, format));
    const cur = JSON.stringify(hansOps(q.getContents()?.ops || []));
    const next = JSON.stringify(hansOps(ops));
    if (cur !== next) {
      q.setContents(ops, "silent");
      emitChange(q, onChangeRef.current);
      requestAnimationFrame(() => rewriteHttpImages(q.root));
    }
  }, [body, format]);

  return (
    <div
      ref={hostRef}
      className={`quill-host${readOnly ? " quill-host-ro" : ""}`}
      style={{ ["--quill-min-h"]: `${minHeight}px` }}
    >
      <div ref={editorRef} />
    </div>
  );
});

export default QuillEditorField;
