"use client";

import { useEffect, useState } from "react";
import {
  ensureHanConverters,
  isHant,
  toHans,
  toHant,
} from "../lib/han-script";

const SKIP_INPUT = new Set([
  "password",
  "email",
  "tel",
  "number",
  "url",
  "hidden",
  "checkbox",
  "radio",
  "file",
  "button",
  "submit",
  "reset",
  "range",
  "color",
  "date",
  "datetime-local",
  "month",
  "time",
  "week",
]);

function skipField(el) {
  if (!(el instanceof HTMLInputElement) && !(el instanceof HTMLTextAreaElement)) {
    return true;
  }
  if (el instanceof HTMLInputElement && SKIP_INPUT.has(el.type)) return true;
  if (el.closest("[data-hans]")) return true;
  return false;
}

function skipTextNode(node) {
  const el = node.parentElement;
  if (!el) return true;
  if (el.closest("script,style,noscript,textarea,[contenteditable='true'],[data-hans]")) {
    return true;
  }
  return false;
}

function paintText(root) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  for (const node of nodes) {
    if (skipTextNode(node)) continue;
    const raw = node.nodeValue || "";
    const next = toHant(raw);
    if (next !== raw) node.nodeValue = next;
  }
}

function paintAttrs(root) {
  const els = root.querySelectorAll(
    "[placeholder],[title],[aria-label],[alt],[data-placeholder]",
  );
  for (const el of els) {
    if (el.closest("[data-hans]")) continue;
    for (const attr of [
      "placeholder",
      "title",
      "aria-label",
      "alt",
      "data-placeholder",
    ]) {
      if (!el.hasAttribute(attr)) continue;
      const raw = el.getAttribute(attr) || "";
      const next = toHant(raw);
      if (next !== raw) el.setAttribute(attr, next);
    }
  }
}

function paintFields() {
  const fields = document.querySelectorAll("input,textarea");
  for (const el of fields) {
    if (skipField(el)) continue;
    if (el.dataset.composing === "1") continue;
    const raw = el.value || "";
    const next = toHant(raw);
    if (next === raw) continue;
    const start = el.selectionStart;
    const end = el.selectionEnd;
    el.value = next;
    if (document.activeElement === el && start != null) {
      try {
        el.setSelectionRange(start, end);
      } catch (_) {}
    }
  }
}

function paintAll() {
  if (!isHant()) return;
  paintText(document.body);
  paintAttrs(document.body);
  paintFields();
  if (document.documentElement.dataset.hansTitle !== "1") {
    const title = document.title || "";
    const nextTitle = toHant(title);
    if (nextTitle !== title) document.title = nextTitle;
  }
  document.documentElement.lang = "zh-Hant";
}

export default function HanScriptRoot({ children }) {
  useEffect(() => {
    let stopped = false;
    let observer = null;
    let painting = false;

    function schedule() {
      if (stopped || painting || !isHant()) return;
      painting = true;
      requestAnimationFrame(() => {
        painting = false;
        if (!stopped) paintAll();
      });
    }

    function onInputCapture(e) {
      if (!isHant()) return;
      const el = e.target;
      if (skipField(el)) return;
      if (el.dataset.composing === "1") return;
      const hans = toHans(el.value || "");
      if (hans !== el.value) el.value = hans;
    }

    function onCompositionStart(e) {
      if (e.target?.dataset) e.target.dataset.composing = "1";
    }

    function onCompositionEnd(e) {
      if (e.target?.dataset) delete e.target.dataset.composing;
      schedule();
    }

    ensureHanConverters()
      .then(() => {
        if (stopped) return;
        if (!isHant()) {
          document.documentElement.lang = "zh-CN";
          return;
        }
        paintAll();
        observer = new MutationObserver(schedule);
        observer.observe(document.body, {
          subtree: true,
          childList: true,
          characterData: true,
          attributes: true,
          attributeFilter: [
            "placeholder",
            "title",
            "aria-label",
            "alt",
            "value",
            "data-placeholder",
          ],
        });
        document.addEventListener("input", onInputCapture, true);
        document.addEventListener("compositionstart", onCompositionStart, true);
        document.addEventListener("compositionend", onCompositionEnd, true);
      })
      .catch(() => {});

    return () => {
      stopped = true;
      observer?.disconnect();
      document.removeEventListener("input", onInputCapture, true);
      document.removeEventListener("compositionstart", onCompositionStart, true);
      document.removeEventListener("compositionend", onCompositionEnd, true);
    };
  }, []);

  return children;
}

export function ScriptSwitch() {
  const [hant, setHant] = useState(false);
  useEffect(() => {
    setHant(isHant());
  }, []);
  return (
    <div className="script-switch" data-hans="">
      <span>文字</span>
      <div className="script-switch-btns" role="group" aria-label="简体或繁体">
        <button
          type="button"
          className={hant ? "" : "on"}
          onClick={() => {
            if (!hant) return;
            writeAndReload("hans");
          }}
        >
          简体
        </button>
        <button
          type="button"
          className={hant ? "on" : ""}
          onClick={() => {
            if (hant) return;
            writeAndReload("hant");
          }}
        >
          繁体
        </button>
      </div>
    </div>
  );
}

function writeAndReload(next) {
  try {
    localStorage.setItem("tihu.script", next === "hant" ? "hant" : "hans");
  } catch (_) {}
  window.location.reload();
}
