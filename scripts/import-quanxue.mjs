#!/usr/bin/env node
/**
 * 从劝学网导入古典「原文」到醍醐感悟章节。
 *
 * 仅支持古籍原文（公有领域）。现代译文 / 白话解读（如流沙河《现代庄子》）有版权，不抓取。
 *
 * 用法示例：
 *   node scripts/import-quanxue.mjs --book 庄子 --parent <已有感悟uuid> --token <access_token>
 *   node scripts/import-quanxue.mjs --book 庄子 --create-parent --token ... --api http://localhost:3000
 *   node scripts/import-quanxue.mjs --index-url https://www.quanxue.cn/ct_daojia/zhuangziindex.html --dry-run
 *
 * 环境变量：TIHU_API_BASE、TIHU_ACCESS_TOKEN
 */

const HOME = "https://www.quanxue.cn/index.html";
const UA =
  "Mozilla/5.0 (compatible; TihuQuanxueImporter/1.0; +local research; original-text only)";

function parseArgs(argv) {
  const out = {
    book: "",
    indexUrl: "",
    parent: "",
    createParent: false,
    api: process.env.TIHU_API_BASE || "http://localhost:3000",
    token: process.env.TIHU_ACCESS_TOKEN || "",
    mode: "yuanwen", // only yuanwen supported
    skip: 0,
    dryRun: false,
    delayMs: 400,
    listed: false,
  };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    const next = () => argv[++i];
    if (a === "--book") out.book = String(next() || "").trim();
    else if (a === "--index-url") out.indexUrl = String(next() || "").trim();
    else if (a === "--parent") out.parent = String(next() || "").trim();
    else if (a === "--create-parent") out.createParent = true;
    else if (a === "--api") out.api = String(next() || "").replace(/\/+$/, "");
    else if (a === "--token") out.token = String(next() || "").trim();
    else if (a === "--mode") out.mode = String(next() || "yuanwen").trim();
    else if (a === "--skip") out.skip = Math.max(0, Number(next()) || 0);
    else if (a === "--delay") out.delayMs = Math.max(0, Number(next()) || 0);
    else if (a === "--listed") out.listed = true;
    else if (a === "--dry-run") out.dryRun = true;
    else if (a === "--help" || a === "-h") out.help = true;
  }
  return out;
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function fetchText(url) {
  const res = await fetch(url, {
    headers: { "User-Agent": UA, Accept: "text/html,*/*" },
    redirect: "follow",
  });
  if (!res.ok) throw new Error(`GET ${url} → ${res.status}`);
  const buf = Buffer.from(await res.arrayBuffer());
  // 劝学网页面多为 UTF-8；若乱码可再扩 GBK 探测，当前章节已是 UTF-8
  return buf.toString("utf8");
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

function stripTags(html) {
  return decodeHtml(String(html || "").replace(/<[^>]+>/g, ""))
    .replace(/\u00a0/g, " ")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function isOriginalCaption(caption) {
  const c = String(caption || "");
  if (/译文|白话|今译|现代|解读|注释|流沙河/.test(c)) return false;
  return /原文/.test(c) || (/经|子|书/.test(c) && !/译文|现代/.test(c));
}

/** 首页书名 → 索引页 */
async function resolveBookIndex(bookName) {
  const html = await fetchText(HOME);
  const re =
    /<a\s+href="(\.\/[^"]+index\.html)"[^>]*>\s*([^<]+?)\s*<\/a>/gi;
  let m;
  const hits = [];
  while ((m = re.exec(html))) {
    const href = m[1];
    const title = decodeHtml(m[2]).replace(/\s+/g, " ").trim();
    hits.push({ title, href });
  }
  const want = bookName.replace(/[《》\s]/g, "");
  const found =
    hits.find((h) => h.title.replace(/[《》\s]/g, "") === want) ||
    hits.find((h) => h.title.includes(bookName)) ||
    hits.find((h) => h.title.replace(/[《》\s]/g, "").includes(want));
  if (!found) {
    const sample = hits
      .slice(0, 20)
      .map((h) => h.title)
      .join("、");
    throw new Error(
      `首页未找到书名「${bookName}」。示例：${sample}…（共 ${hits.length} 本）`,
    );
  }
  return new URL(found.href, HOME).href;
}

/**
 * 解析索引页「原文」表中的章节链接。
 * 返回 [{ section, title, url, sortOrder }]
 */
function parseOriginalChapters(indexHtml, indexUrl) {
  const tables = [];
  const tableRe = /<table\b[^>]*>([\s\S]*?)<\/table>/gi;
  let tm;
  while ((tm = tableRe.exec(indexHtml))) {
    const block = tm[1];
    const cap = (block.match(/<caption[^>]*>([\s\S]*?)<\/caption>/i) || [])[1];
    const caption = stripTags(cap || "");
    tables.push({ caption, block });
  }

  const originalTables = tables.filter((t) => isOriginalCaption(t.caption));
  if (!originalTables.length) {
    const caps = tables.map((t) => t.caption || "(无caption)").join(" | ");
    throw new Error(`未找到「原文」目录表。页面表头：${caps}`);
  }

  const chapters = [];
  let sortOrder = 1;
  for (const table of originalTables) {
    let section = "";
    // 按 tr 扫，捕捉 rowspan 分区名（内篇/外篇…）
    const trRe = /<tr\b[^>]*>([\s\S]*?)<\/tr>/gi;
    let tr;
    while ((tr = trRe.exec(table.block))) {
      const row = tr[1];
      const sec =
        (row.match(
          /<td[^>]*rowspan\s*=\s*["']?\d+["']?[^>]*>\s*([^<]+?)\s*<\/td>/i,
        ) || [])[1];
      if (sec) section = stripTags(sec);

      const linkRe = /<a\s+href="([^"]+)"[^>]*>\s*([^<]+?)\s*<\/a>/gi;
      let lm;
      while ((lm = linkRe.exec(row))) {
        const href = lm[1].trim();
        if (!href || href.startsWith("#") || /javascript:/i.test(href)) {
          continue;
        }
        const rawTitle = stripTags(lm[2]);
        if (!rawTitle) continue;
        chapters.push({
          section,
          title: rawTitle,
          url: new URL(href, indexUrl).href,
          sortOrder: sortOrder++,
        });
      }
    }
  }
  return chapters;
}

function chapterDisplayTitle(bookName, ch) {
  const sec = ch.section ? `${bookName}${ch.section} ` : "";
  // 站点已是「第01章 逍遥游」或「01章 天瑞」
  return `${sec}${ch.title}`.replace(/\s+/g, " ").trim();
}

async function parseChapterBody(url) {
  const html = await fetchText(url);
  const h1 = stripTags((html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i) || [])[1] || "");
  const global =
    (html.match(/<div[^>]*id=['"]page_global['"][^>]*>([\s\S]*?)<\/div>\s*<!--\s*page_global\s*-->/i) ||
      html.match(/<div[^>]*id=['"]page_global['"][^>]*>([\s\S]*)/i) ||
      [])[1] || "";
  const paras = [];
  const pRe = /<p\b[^>]*>([\s\S]*?)<\/p>/gi;
  let pm;
  while ((pm = pRe.exec(global))) {
    const t = stripTags(pm[1]);
    if (t) paras.push(t);
  }
  const body = paras.join("\n\n").trim();
  if (!body) throw new Error(`章节无正文：${url}`);
  return { heading: h1, body };
}

async function api(apiBase, token, path, { method = "GET", body } = {}) {
  const base = String(apiBase || "")
    .trim()
    .replace(/\/+$/, "")
    // Node 在部分 Windows 上 localhost→::1 会连不上只监听 IPv4 的 Next
    .replace(/^http:\/\/localhost(?=:\d+|\/|$)/i, "http://127.0.0.1");
  let res;
  try {
    res = await fetch(`${base}${path}`, {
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
      `连不上 API ${base}${path}（${err?.cause?.code || err?.message || err}）。` +
        `请先在 share-web 里启动：pnpm dev / npm run dev，并把 --api 指到该地址（可用 http://127.0.0.1:3000）。`,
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
      `${method} ${path} → ${res.status}: ${data?.error || text.slice(0, 200)}`,
    );
  }
  return data;
}

async function listAllNotes(apiBase, token, query) {
  const all = [];
  let offset = 0;
  for (;;) {
    const q = new URLSearchParams({
      ...query,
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
    console.log(`见文件头注释。仅支持 --mode yuanwen（原文）。`);
    process.exit(0);
  }

  if (args.mode !== "yuanwen") {
    console.error(
      "只支持导入古籍原文（--mode yuanwen）。现代译文/白话解读通常有版权，本脚本不抓取。",
    );
    process.exit(1);
  }

  let indexUrl = args.indexUrl;
  if (!indexUrl) {
    if (!args.book) {
      console.error("请提供 --book 书名 或 --index-url");
      process.exit(1);
    }
    indexUrl = await resolveBookIndex(args.book);
    console.log(`书目：${args.book} → ${indexUrl}`);
  }

  const indexHtml = await fetchText(indexUrl);
  const chapters = parseOriginalChapters(indexHtml, indexUrl);
  console.log(`原文目录 ${chapters.length} 章`);
  if (!chapters.length) process.exit(1);

  const bookLabel =
    args.book ||
    stripTags(
      (indexHtml.match(/<caption[^>]*>\s*《([^》]+)/) || [])[1] || "古籍",
    );

  const planned = chapters.slice(args.skip);
  for (const ch of planned.slice(0, 3)) {
    console.log(`  · [${ch.sortOrder}] ${chapterDisplayTitle(bookLabel, ch)}`);
  }
  if (planned.length > 3) console.log(`  · … 共 ${planned.length} 章待处理`);

  if (args.dryRun) {
    // 抽查一章正文
    const sample = planned[0];
    if (sample) {
      await sleep(args.delayMs);
      const { body } = await parseChapterBody(sample.url);
      console.log(`\n[dry-run] 样章「${sample.title}」正文 ${body.length} 字：`);
      console.log(body.slice(0, 180).replace(/\n/g, " ") + "…");
    }
    console.log("\ndry-run 结束，未写入数据库。");
    return;
  }

  if (!args.token) {
    console.error("写入需要 --token（或环境变量 TIHU_ACCESS_TOKEN）");
    process.exit(1);
  }

  let parentId = args.parent;
  if (!parentId && args.createParent) {
    const introMatch = indexHtml.match(
      /简介[\s\S]{0,40}?<\/h\d>([\s\S]*?)(?:购买本书|<script)/i,
    );
    let intro = "";
    if (introMatch) {
      intro = stripTags(introMatch[1]).slice(0, 2000);
    }
    if (!intro) {
      intro = `《${bookLabel}》原文整理自公开古籍文本，按章收录。`;
    }
    const created = await api(args.api, args.token, "/api/notes", {
      method: "POST",
      body: {
        kind: "insight",
        title: `《${bookLabel}》`,
        body: intro,
        format: "plain",
        listingStatus: args.listed ? "listed" : "draft",
      },
    });
    parentId = created?.note?.id || created?.id;
    if (!parentId) throw new Error("创建父感悟失败");
    console.log(`已创建父篇 ${parentId}`);
  }
  if (!parentId) {
    console.error("请提供 --parent <感悟uuid>，或加 --create-parent");
    process.exit(1);
  }

  const existing = await listAllNotes(args.api, args.token, {
    kind: "insight",
    parentUuid: parentId,
  });
  const existingTitles = new Set(
    existing.map((n) => String(n.title || "").trim()),
  );
  console.log(`父篇已有章节 ${existing.length} 篇`);

  let added = 0;
  let skipped = 0;
  for (const ch of planned) {
    const title = chapterDisplayTitle(bookLabel, ch);
    if (
      existingTitles.has(title) ||
      [...existingTitles].some((t) => t.includes(ch.title))
    ) {
      console.log(`跳过已存在：${title}`);
      skipped++;
      continue;
    }
    await sleep(args.delayMs);
    const { body } = await parseChapterBody(ch.url);
    await api(args.api, args.token, "/api/notes", {
      method: "POST",
      body: {
        kind: "insight",
        title,
        body,
        format: "plain",
        parentUuid: parentId,
        sortOrder: ch.sortOrder,
        listingStatus: args.listed ? "listed" : "draft",
      },
    });
    console.log(`已写入 [${ch.sortOrder}] ${title}（${body.length} 字）`);
    existingTitles.add(title);
    added++;
  }
  console.log(`完成：新增 ${added}，跳过 ${skipped}`);
}

main().catch((err) => {
  console.error(err?.stack || err);
  process.exit(1);
});
