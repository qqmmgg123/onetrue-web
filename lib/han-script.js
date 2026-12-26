/** 简 / 繁：显示时转换，存库原文保持简体。字形用台湾正体，不改「软件」这类用词。 */

const KEY = "tihu.script";

let toHantFn = null;
let toHansFn = null;
let loading = null;

export function readScript() {
  if (typeof window === "undefined") return "hans";
  try {
    return localStorage.getItem(KEY) === "hant" ? "hant" : "hans";
  } catch (_) {
    return "hans";
  }
}

export function isHant() {
  return readScript() === "hant";
}

export function writeScript(next) {
  const v = next === "hant" ? "hant" : "hans";
  try {
    localStorage.setItem(KEY, v);
  } catch (_) {}
  return v;
}

export async function ensureHanConverters() {
  if (toHantFn && toHansFn) return;
  if (!loading) {
    loading = import("../vendor/opencc-js/dist/esm/full.js").then((mod) => {
      const OpenCC = mod.default || mod;
      toHantFn = OpenCC.Converter({ from: "cn", to: "tw" });
      toHansFn = OpenCC.Converter({ from: "tw", to: "cn" });
    });
  }
  await loading;
}

const HAN = /[\u3400-\u9fff]/;

export function toHant(text) {
  const s = String(text ?? "");
  if (!toHantFn || !HAN.test(s)) return s;
  return toHantFn(s);
}

export function toHans(text) {
  const s = String(text ?? "");
  if (!toHansFn || !HAN.test(s)) return s;
  return toHansFn(s);
}

/** 繁体界面下，把将要写入的中文转回简体。 */
export function hansForSave(text) {
  if (!isHant()) return text;
  return toHans(text);
}

const SKIP_SAVE_KEYS = /^(password|email|token|phone|otp|code|access_token|refresh_token)$/i;

export function hansDeep(value, key = "") {
  if (!isHant()) return value;
  if (SKIP_SAVE_KEYS.test(key)) return value;
  if (typeof value === "string") return hansForSave(value);
  if (Array.isArray(value)) return value.map((item) => hansDeep(item));
  if (value && typeof value === "object") {
    const out = {};
    for (const [k, v] of Object.entries(value)) out[k] = hansDeep(v, k);
    return out;
  }
  return value;
}

export function displayText(text) {
  if (!isHant()) return String(text ?? "");
  return toHant(text);
}

/** 繁体且有古籍原文时，用原文，不再机器转换。 */
export function classicTitle(article, hant = isHant()) {
  if (hant && article?.titleHant) return article.titleHant;
  return article?.title || "";
}

export function classicBody(article, hant = isHant()) {
  if (hant && article?.bodyHant) return article.bodyHant;
  return article?.body || "";
}

export function hasClassicOriginal(article, hant = isHant()) {
  return Boolean(hant && article?.bodyHant);
}
