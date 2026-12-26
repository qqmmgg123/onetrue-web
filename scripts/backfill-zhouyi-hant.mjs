#!/usr/bin/env node
/**
 * 为觉照《周易》章节写入维基文库繁体原文（title_hant / body_hant）。
 * 简体正文不动。显示繁体时直接用这份原文，不再经 OpenCC。
 *
 *   node scripts/backfill-zhouyi-hant.mjs --dry-run
 *   node scripts/backfill-zhouyi-hant.mjs
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const PARENT = "784ef1ef-94ce-4eab-b0f7-3dd776317841";
const UA = "tihu-zhouyi-hant/1.0 (local backfill; public domain text)";

const HEXAGRAMS = [
  "乾", "坤", "屯", "蒙", "需", "訟", "師", "比", "小畜", "履",
  "泰", "否", "同人", "大有", "謙", "豫", "隨", "蠱", "臨", "觀",
  "噬嗑", "賁", "剝", "復", "无妄", "大畜", "頤", "大過", "坎", "離",
  "咸", "恆", "遯", "大壯", "晉", "明夷", "家人", "睽", "蹇", "解",
  "損", "益", "夬", "姤", "萃", "升", "困", "井", "革", "鼎",
  "震", "艮", "漸", "歸妹", "豐", "旅", "巽", "兌", "渙", "節",
  "中孚", "小過", "既濟", "未濟",
];

const APPENDICES = [
  ["繫辭上", "系辞上传"],
  ["繫辭下", "系辞下传"],
  ["說卦", "说卦传"],
  ["序卦", "序卦传"],
  ["雜卦", "杂卦传"],
];

function loadEnv(file) {
  const out = {};
  if (!fs.existsSync(file)) return out;
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith("#") || !t.includes("=")) continue;
    const i = t.indexOf("=");
    out[t.slice(0, i).trim()] = t.slice(i + 1).trim().replace(/^["']|["']$/g, "");
  }
  return out;
}

function decode(html) {
  return html
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));
}

function htmlToLines(html) {
  const text = decode(
    html
      .replace(/<style[\s\S]*?<\/style>/gi, "")
      .replace(/<script[\s\S]*?<\/script>/gi, "")
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/(p|div|h[1-6]|li|tr)>/gi, "\n")
      .replace(/<[^>]+>/g, ""),
  );
  return text
    .split(/\n+/)
    .map((s) => s.replace(/\s+/g, " ").trim())
    .filter(Boolean);
}

function dropChrome(line) {
  return (
    /姊妹計劃|數據項|維基百科|参阅|參閱|^目录$|^目錄$|^周易$/.test(line) ||
    /^[◄►‹›]$/.test(line) ||
    line === "坤" && false
  );
}

function formatBody(lines, symbolLine) {
  const start = lines.findIndex((l) => /下.+上/.test(l) || l === "易經：" || l === "易经：");
  const body = (start >= 0 ? lines.slice(start) : lines).filter((l) => !dropChrome(l));
  const out = [];
  if (symbolLine) out.push(symbolLine);
  for (const line of body) {
    if (symbolLine && line === symbolLine.replace(/^.\s*/, "")) continue;
    const clean = line.replace(/〈[^〉]*〉/g, "").trim();
    if (clean) out.push(clean);
  }
  return out.join("\n\n").trim();
}

async function fetchPage(page) {
  const q = new URLSearchParams({
    action: "parse",
    page,
    prop: "text",
    variant: "zh-hant",
    redirects: "1",
    disableeditsection: "1",
    format: "json",
    formatversion: "2",
  });
  let r;
  let j;
  for (let attempt = 0; attempt < 6; attempt++) {
    try {
      r = await fetch("https://zh.wikisource.org/w/api.php?" + q, {
        headers: { "user-agent": UA },
      });
      if (r.status === 429) {
        await sleep(8000 * (attempt + 1));
        continue;
      }
      j = await r.json();
      break;
    } catch (e) {
      if (attempt === 5) throw e;
      await sleep(4000 * (attempt + 1));
    }
  }
  if (!r?.ok) throw new Error(`wikisource ${page} ${r?.status || "fetch"}`);
  if (!j.parse?.text) throw new Error(`wikisource missing ${page}`);
  return htmlToLines(j.parse.text);
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function main() {
  const dry = process.argv.includes("--dry-run");
  const outPath = path.join(ROOT, "share-web", "scripts", "_zhouyi_hant.json");
  const chapters = [];

  const jobs = [
    ...HEXAGRAMS.map((name, i) => ({
      sort: i + 1,
      page: `周易/${name === "恆" ? "恒" : name}`,
      titleHant: `第${["一","二","三","四","五","六","七","八","九","十","十一","十二","十三","十四","十五","十六","十七","十八","十九","二十","二十一","二十二","二十三","二十四","二十五","二十六","二十七","二十八","二十九","三十","三十一","三十二","三十三","三十四","三十五","三十六","三十七","三十八","三十九","四十","四十一","四十二","四十三","四十四","四十五","四十六","四十七","四十八","四十九","五十","五十一","五十二","五十三","五十四","五十五","五十六","五十七","五十八","五十九","六十","六十一","六十二","六十三","六十四"][i]}卦 ${name}`,
    })),
    ...APPENDICES.map((pair, i) => ({
      sort: 65 + i,
      page: `周易/${pair[0]}`,
      titleHant: pair[0] === "繫辭上" ? "繫辭上傳" : pair[0] === "繫辭下" ? "繫辭下傳" : `${pair[0]}傳`,
    })),
  ];

  let ok = 0;
  const rows = fs.existsSync(outPath)
    ? JSON.parse(fs.readFileSync(outPath, "utf8"))
    : [];
  for (const job of jobs) {
    if (rows.some((r) => r.sort === job.sort && r.bodyHant)) {
      ok += 1;
      continue;
    }
    const lines = await fetchPage(job.page);
    const row = chapters.find((c) => Number(c.sort_order) === job.sort);
    const first = String(row?.body || "").split(/\n/)[0] || "";
    const symbol = /^[\u4DC0-\u4DFF]/.test(first) ? first : "";
    const bodyHant = formatBody(lines, symbol);
    const marker = job.sort <= 64 ? "咸" : "";
    console.log(
      `${job.sort} ${job.titleHant} chars=${bodyHant.length}` +
        (bodyHant.includes("萬國咸寧") ? " 咸寧" : "") +
        (bodyHant.includes("反復道也") ? " 反復" : ""),
    );
    if (!bodyHant || bodyHant.length < 20) throw new Error(`正文过短: ${job.page}`);
    if (dry && job.sort === 1) console.log(bodyHant.slice(0, 280));
    rows.push({ sort: job.sort, titleHant: job.titleHant, bodyHant });
    fs.writeFileSync(outPath, JSON.stringify(rows, null, 2));
    ok += 1;
    await sleep(2500);
    void marker;
    void dry;
  }

  fs.writeFileSync(outPath, JSON.stringify(rows, null, 2));
  console.log(`wrote ${ok} ${outPath}`);
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
