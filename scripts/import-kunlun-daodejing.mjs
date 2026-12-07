#!/usr/bin/env node
/**
 * 将《道德经》昆仑仙本按章追加到已有感悟下。
 *
 * 知乎专栏常 403，请先在浏览器打开源文 → 另存为完整 HTML，再交给本脚本。
 * 只导入「仙本」正文；会去掉 <a> 链接（保留锚文字），不保留超链。
 *
 * 用法：
 *   node scripts/import-kunlun-daodejing.mjs --html path\to\saved.html --dry-run
 *   node scripts/import-kunlun-daodejing.mjs --html saved.html --parent 46968157-7a30-4a6f-a3ff-7b49dfcedbe7 --token <access> --api https://tihu.life --skip 4 --listed
 *
 * 环境变量：TIHU_API_BASE、TIHU_ACCESS_TOKEN
 *
 * 说明：昆仑仙本为近现代公开整理本，请确认你有权转载后再写入。
 */

import fs from "node:fs";
import path from "node:path";

const DEFAULT_PARENT = "46968157-7a30-4a6f-a3ff-7b49dfcedbe7";

function parseArgs(argv) {
  const out = {
    html: "",
    parent: DEFAULT_PARENT,
    api: process.env.TIHU_API_BASE || "https://tihu.life",
    token: process.env.TIHU_ACCESS_TOKEN || "",
    skip: 4,
    dryRun: false,
    listed: true,
    delayMs: 200,
    help: false,
  };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    const next = () => argv[++i];
    if (a === "--html") out.html = String(next() || "").trim();
    else if (a === "--parent") out.parent = String(next() || "").trim();
    else if (a === "--api") out.api = String(next() || "").replace(/\/+$/, "");
    else if (a === "--token") out.token = String(next() || "").trim();
    else if (a === "--skip") out.skip = Math.max(0, Number(next()) || 0);
    else if (a === "--delay") out.delayMs = Math.max(0, Number(next()) || 0);
    else if (a === "--listed") out.listed = true;
    else if (a === "--draft") out.listed = false;
    else if (a === "--dry-run") out.dryRun = true;
    else if (a === "--help" || a === "-h") out.help = true;
  }
  return out;
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function decodeHtml(s) {
  return String(s || "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, h) =>
      String.fromCharCode(parseInt(h, 16)),
    );
}

/** 去掉标签；<a> 只留文字，不保留链接。 */
function stripTagsKeepLinkText(html) {
  let s = String(html || "");
  s = s.replace(/<script[\s\S]*?<\/script>/gi, "");
  s = s.replace(/<style[\s\S]*?<\/style>/gi, "");
  s = s.replace(/<a\b[^>]*>([\s\S]*?)<\/a>/gi, "$1");
  s = s.replace(/<br\s*\/?>/gi, "\n");
  s = s.replace(/<\/(p|div|h\d|li|tr)>/gi, "\n");
  s = s.replace(/<[^>]+>/g, "");
  s = decodeHtml(s)
    .replace(/\u00a0/g, " ")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return s;
}

const CN_DIGITS = ["零", "一", "二", "三", "四", "五", "六", "七", "八", "九"];

function cnNumToInt(raw) {
  const s = String(raw || "").trim();
  if (/^\d+$/.test(s)) return Number(s);
  const map = {
    零: 0,
    〇: 0,
    一: 1,
    二: 2,
    两: 2,
    三: 3,
    四: 4,
    五: 5,
    六: 6,
    七: 7,
    八: 8,
    九: 9,
    十: 10,
  };
  if (s === "十") return 10;
  if (s.length === 1) return map[s] ?? NaN;
  if (s.startsWith("十")) return 10 + (map[s.slice(1)] || 0);
  if (s.endsWith("十")) return (map[s[0]] || 0) * 10;
  const m = s.match(/^([一二三四五六七八九])十([一二三四五六七八九])?$/);
  if (m) return (map[m[1]] || 0) * 10 + (m[2] ? map[m[2]] : 0);
  return NaN;
}

/** 与站内已有「第一章」标题对齐。 */
function intToCnChapterTitle(n) {
  const num = Number(n);
  if (!Number.isFinite(num) || num < 1 || num > 99) return `第${n}章`;
  if (num <= 10) {
    return `第${num === 10 ? "十" : CN_DIGITS[num]}章`;
  }
  const tens = Math.floor(num / 10);
  const ones = num % 10;
  const head = tens === 1 ? "十" : `${CN_DIGITS[tens]}十`;
  return `第${head}${ones ? CN_DIGITS[ones] : ""}章`;
}

/**
 * 从纯文本切章。兼容：
 *   第五章 / 第5章 / 第五章： / 第五章　天地不仁
 * 跳过「总章」；正文里的「原本：」「【解释】」等对照块尽量丢掉。
 */
function splitChapters(plain) {
  const text = String(plain || "").replace(/\r\n/g, "\n");
  const re =
    /(?:^|\n)\s*((?:第\s*([一二三四五六七八九十百零〇两\d]+)\s*章)|(?:Chapter\s*(\d+)))([^\n]*)/g;
  const hits = [];
  let m;
  while ((m = re.exec(text))) {
    const numRaw = m[2] || m[3] || "";
    const n = cnNumToInt(String(numRaw).replace(/\s+/g, ""));
    if (!Number.isFinite(n) || n < 1) continue;
    hits.push({
      index: m.index + (m[0].startsWith("\n") ? 1 : 0),
      matchLen: m[0].startsWith("\n") ? m[0].length - 1 : m[0].length,
      n,
      tail: String(m[4] || "").replace(/^[:：\s]+/, "").trim(),
    });
  }
  if (!hits.length) return [];

  const chapters = [];
  for (let i = 0; i < hits.length; i++) {
    const cur = hits[i];
    const start = cur.index + cur.matchLen;
    const end = i + 1 < hits.length ? hits[i + 1].index : text.length;
    let body = text.slice(start, end).trim();
    body = cleanChapterBody(body);
    const title = intToCnChapterTitle(cur.n);
    if (!body) continue;
    chapters.push({
      n: cur.n,
      title,
      sortOrder: cur.n,
      body,
      subtitle: cur.tail,
    });
  }

  // 同章号去重：保留正文更长的一版
  const byN = new Map();
  for (const ch of chapters) {
    const prev = byN.get(ch.n);
    if (!prev || ch.body.length > prev.body.length) byN.set(ch.n, ch);
  }
  return [...byN.values()].sort((a, b) => a.n - b.n);
}

function cleanChapterBody(body) {
  let s = String(body || "");
  // 丢掉常见「原本对照 / 白话解释」块
  s = s.split(/\n\s*原本\s*[:：]/)[0];
  s = s.split(/\n\s*【解释】/)[0];
  s = s.split(/\n\s*对照译文/)[0];
  s = s
    .replace(/^仙本\s*[:：]?\s*/m, "")
    .replace(/\n仙本\s*[:：]?\s*/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return s;
}

function extractMainHtml(html) {
  const raw = String(html || "");
  const rich =
    (raw.match(
      /<div[^>]*class="[^"]*RichText[^"]*"[^>]*>([\s\S]*?)<\/div>/i,
    ) || [])[1] ||
    (raw.match(/<article\b[^>]*>([\s\S]*?)<\/article>/i) || [])[1] ||
    raw;
  return rich;
}

async function api(apiBase, token, pathName, { method = "GET", body } = {}) {
  const base = String(apiBase || "")
    .trim()
    .replace(/\/+$/, "")
    .replace(/^http:\/\/localhost(?=:\d+|\/|$)/i, "http://127.0.0.1");
  let res;
  try {
    res = await fetch(`${base}${pathName}`, {
      method,
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/json",
        ...(body ? { "Content-Type": "application/json" } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch (err) {
    throw new Error(
      `连不上 API ${base}${pathName}（${err?.cause?.code || err?.message || err}）`,
    );
  }
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { raw: text };
  }
  if (!res.ok) {
    throw new Error(
      `${method} ${pathName} → ${res.status}: ${data?.error || text.slice(0, 200)}`,
    );
  }
  return data;
}

async function listChapters(apiBase, token, parentId) {
  const all = [];
  let offset = 0;
  for (;;) {
    const q = new URLSearchParams({
      kind: "insight",
      parentUuid: parentId,
      limit: "100",
      offset: String(offset),
    });
    const data = await api(apiBase, token, `/api/notes?${q}`);
    const batch = data?.notes || [];
    all.push(...batch);
    if (!data?.hasMore || batch.length === 0) break;
    offset += batch.length;
  }
  return all;
}

async function main() {
  const args = parseArgs(process.argv);
  if (args.help) {
    console.log(`见文件头注释。

示例：
  node scripts/import-kunlun-daodejing.mjs --html .\\kunlun.html --dry-run
  node scripts/import-kunlun-daodejing.mjs --html .\\kunlun.html --token <jwt> --skip 4 --listed
`);
    process.exit(0);
  }

  if (!args.html) {
    console.error("请提供 --html <另存的知乎/对照页 HTML 路径>");
    process.exit(1);
  }
  const htmlPath = path.resolve(args.html);
  if (!fs.existsSync(htmlPath)) {
    console.error(`找不到文件：${htmlPath}`);
    process.exit(1);
  }

  const html = fs.readFileSync(htmlPath, "utf8");
  const plain = stripTagsKeepLinkText(extractMainHtml(html));
  const chapters = splitChapters(plain);
  console.log(`解析到 ${chapters.length} 章（标题形如 第N章）`);
  if (!chapters.length) {
    console.error(
      "未能按「第N章」切分。请确认另存 HTML 含完整正文，或检查章标题格式。",
    );
    process.exit(1);
  }

  const planned = chapters.filter((c) => c.n > args.skip);
  for (const ch of planned.slice(0, 5)) {
    console.log(
      `  · [${ch.sortOrder}] ${ch.title}  ${ch.body.length}字  ${ch.body.slice(0, 24).replace(/\n/g, " ")}…`,
    );
  }
  if (planned.length > 5) console.log(`  · … 共 ${planned.length} 章待写入`);

  if (args.dryRun) {
    console.log("\ndry-run 结束，未写入。");
    return;
  }

  if (!args.token) {
    console.error("写入需要 --token（或环境变量 TIHU_ACCESS_TOKEN）");
    process.exit(1);
  }
  if (!args.parent) {
    console.error("请提供 --parent <感悟 uuid>");
    process.exit(1);
  }

  const existing = await listChapters(args.api, args.token, args.parent);
  const existingTitles = new Set(
    existing.map((n) => String(n.title || "").trim()),
  );
  const existingOrders = new Set(
    existing.map((n) => Number(n.sortOrder ?? n.sort_order) || 0),
  );
  console.log(`父篇已有章节 ${existing.length} 篇`);

  let added = 0;
  let skipped = 0;
  for (const ch of planned) {
    if (existingTitles.has(ch.title) || existingOrders.has(ch.sortOrder)) {
      console.log(`跳过已存在：${ch.title}`);
      skipped++;
      continue;
    }
    await sleep(args.delayMs);
    await api(args.api, args.token, "/api/notes", {
      method: "POST",
      body: {
        kind: "insight",
        title: ch.title,
        body: ch.body,
        format: "plain",
        parentUuid: args.parent,
        sortOrder: ch.sortOrder,
        listingStatus: args.listed ? "listed" : "draft",
      },
    });
    console.log(`已写入 [${ch.sortOrder}] ${ch.title}（${ch.body.length} 字）`);
    existingTitles.add(ch.title);
    existingOrders.add(ch.sortOrder);
    added++;
  }
  console.log(`完成：新增 ${added}，跳过 ${skipped}`);
}

main().catch((err) => {
  console.error(err?.stack || err);
  process.exit(1);
});
