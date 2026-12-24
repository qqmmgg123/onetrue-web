#!/usr/bin/env node
/**
 * 从维基文库导入《周易》（简体）为觉照文章：父篇 + 章节，版面「经典」。
 *
 * 章节：六十四卦（各含卦辞、爻辞、彖、象、文言）+ 系辞上、系辞下、说卦、序卦、杂卦。
 * 来源：https://zh.wikisource.org/zh-hans/周易 （公有领域）
 *
 * 用法：
 *   node scripts/import-zhouyi-wikisource.mjs --dry-run --dump zhouyi.txt   # 只抓取，全文写到文件核对
 *   node scripts/import-zhouyi-wikisource.mjs --token <access_token> --api https://tihu.life
 *   node scripts/import-zhouyi-wikisource.mjs --parent <已有父篇uuid> --token ...   # 续导缺失章节
 *
 * 环境变量：TIHU_API_BASE、TIHU_ACCESS_TOKEN
 * 默认 listed（上架到觉照）；加 --draft 只存草稿。
 */

const WIKI_API = "https://zh.wikisource.org/w/api.php";
const SOURCE_URL = "https://zh.wikisource.org/zh-hans/%E5%91%A8%E6%98%93";
const UA = "TihuImporter/1.0 (https://tihu.life; public-domain classics)";
const BOARD = "classic";
const TAGS = ["周易", "易经"];
const BODY_MAX = 5000;

/** 维基文库页名（繁体）；序号即章节顺序 */
const HEXAGRAMS = [
  "乾", "坤", "屯", "蒙", "需", "訟", "師", "比", "小畜", "履",
  "泰", "否", "同人", "大有", "謙", "豫", "隨", "蠱", "臨", "觀",
  "噬嗑", "賁", "剝", "復", "无妄", "大畜", "頤", "大過", "坎", "離",
  "咸", "恒", "遯", "大壯", "晉", "明夷", "家人", "睽", "蹇", "解",
  "損", "益", "夬", "姤", "萃", "升", "困", "井", "革", "鼎",
  "震", "艮", "漸", "歸妹", "豐", "旅", "巽", "兌", "渙", "節",
  "中孚", "小過", "既濟", "未濟",
];
const HEXAGRAM_NAMES = [
  "乾", "坤", "屯", "蒙", "需", "讼", "师", "比", "小畜", "履",
  "泰", "否", "同人", "大有", "谦", "豫", "随", "蛊", "临", "观",
  "噬嗑", "贲", "剥", "复", "无妄", "大畜", "颐", "大过", "坎", "离",
  "咸", "恒", "遯", "大壮", "晋", "明夷", "家人", "睽", "蹇", "解",
  "损", "益", "夬", "姤", "萃", "升", "困", "井", "革", "鼎",
  "震", "艮", "渐", "归妹", "丰", "旅", "巽", "兑", "涣", "节",
  "中孚", "小过", "既济", "未济",
];
const APPENDICES = [
  { page: "繫辭上", title: "系辞上传" },
  { page: "繫辭下", title: "系辞下传" },
  { page: "說卦", title: "说卦传" },
  { page: "序卦", title: "序卦传" },
  { page: "雜卦", title: "杂卦传" },
];

const INTRO = [
  "《周易》又称《易经》，是中国最古老的文献之一，儒家尊为五经之首，道家亦奉为经典。",
  "它以阴阳两种元素的对立统一，描述世间万物的变化。《易经》分《上经》三十卦、《下经》三十四卦；春秋战国时孔子作《十翼》（又称《易传》）以解读《易经》。",
  "本篇按卦收录六十四卦，每卦含卦辞、爻辞及彖、象、文言；其后收录《系辞》上下、《说卦》《序卦》《杂卦》。",
  "原文整理自维基文库（公有领域）。",
].join("\n\n");

const CN = ["零", "一", "二", "三", "四", "五", "六", "七", "八", "九"];
function cnNum(n) {
  if (n < 10) return CN[n];
  const t = Math.floor(n / 10);
  const o = n % 10;
  return `${t === 1 ? "" : CN[t]}十${o ? CN[o] : ""}`;
}

function parseArgs(argv) {
  const out = {
    api: process.env.TIHU_API_BASE || "https://tihu.life",
    token: process.env.TIHU_ACCESS_TOKEN || "",
    parent: "",
    listed: true,
    dryRun: false,
    delayMs: 300,
    only: 0,
  };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    const next = () => argv[++i];
    if (a === "--api") out.api = String(next() || "").replace(/\/+$/, "");
    else if (a === "--token") out.token = String(next() || "").trim();
    else if (a === "--parent") out.parent = String(next() || "").trim();
    else if (a === "--draft") out.listed = false;
    else if (a === "--dry-run") out.dryRun = true;
    else if (a === "--delay") out.delayMs = Math.max(0, Number(next()) || 0);
    else if (a === "--only") out.only = Math.max(0, Number(next()) || 0);
    else if (a === "--dump") out.dump = String(next() || "").trim();
    else if (a === "--help" || a === "-h") out.help = true;
  }
  return out;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function decodeHtml(s) {
  return String(s || "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&amp;/g, "&");
}

/** 维基文库渲染 HTML → 纯文本段落（去注释、导航、图片）。 */
function htmlToPlain(html) {
  let s = String(html || "");
  s = s.replace(/<!--[\s\S]*?-->/g, "");
  s = s.replace(/<(script|style)[\s\S]*?<\/\1>/gi, "");
  // 页眉导航、编辑链接、脚注引用、小字注
  s = s.replace(/<div id="toc"[\s\S]*?<\/ul>\s*<\/div>/gi, "");
  s = s.replace(/<div[^>]*class="[^"]*noteTA[^"]*"[\s\S]*?<\/div>\s*<\/div>\s*<\/div>/gi, "");
  s = s.replace(/<table[\s\S]*?<\/table>/gi, "");
  s = s.replace(/<ul id="plainSister"[\s\S]*?<\/ul>/gi, "");
  s = s.replace(/<dd>\s*<span class="noviewer"[\s\S]*?<\/dd>/gi, "");
  s = s.replace(/<span[^>]*class="[^"]*mw-editsection[^"]*"[\s\S]*?<\/span>\s*<\/span>/gi, "");
  s = s.replace(/<sup[\s\S]*?<\/sup>/gi, "");
  s = s.replace(/<small[\s\S]*?<\/small>/gi, "");
  s = s.replace(/<span[^>]*class="[^"]*wst-smallrefs?[^"]*"[\s\S]*?<\/span>/gi, "");
  s = s.replace(/<img[^>]*>/gi, "");
  s = s.replace(/<br\s*\/?>/gi, "\n");
  s = s.replace(/<\/(p|div|li|dd|dt|h\d|tr)>/gi, "\n");
  s = s.replace(/<[^>]+>/g, "");
  s = decodeHtml(s).replace(/\u00a0/g, " ");
  const lines = s
    .split("\n")
    .map((l) => l.replace(/[ \t\u3000]+/g, " ").trim())
    .filter(Boolean)
    .filter(
      (l) =>
        !/^['"]$/.test(l) &&
        !/^(目录|目錄|←|→)$/.test(l) &&
        !/^(参阅|參閱|阅文言|閱文言|姊妹计划|姊妹計劃)/.test(l) &&
        !/^本作品收录于|^本作品收錄於/.test(l),
    );
  return lines;
}

/**
 * 维基文库简繁转换会把部分「乾」误转为「干」（如「干以君之」）。
 * 用未转换的原文逐字对照，原文为「乾」处恢复。
 */
function restoreQian(simpLines, origLines) {
  let fixed = 0;
  let unmatched = 0;
  const out = simpLines.map((line, i) => {
    const orig = origLines[i];
    if (!line.includes("干")) return line;
    if (orig == null || [...orig].length !== [...line].length) {
      unmatched++;
      return line;
    }
    const a = [...line];
    const b = [...orig];
    for (let k = 0; k < a.length; k++) {
      if (a[k] === "干" && b[k] === "乾") {
        a[k] = "乾";
        fixed++;
      }
    }
    return a.join("");
  });
  return { lines: out, fixed, unmatched };
}

async function fetchLines(title) {
  const [simp, orig] = await Promise.all([
    fetchPage(title, "zh-hans"),
    fetchPage(title, "zh"),
  ]);
  const s = htmlToPlain(simp);
  const o = htmlToPlain(orig);
  if (s.length !== o.length) {
    console.warn(`  ! 「${title}」简繁行数不一致（${s.length}/${o.length}），乾/干需人工核对`);
  }
  const r = restoreQian(s, o);
  if (r.unmatched) {
    console.warn(`  ! 「${title}」有 ${r.unmatched} 行含「干」但无法对照原文，请人工核对`);
  }
  return { lines: r.lines, fixedQian: r.fixed };
}

async function fetchPage(title, variant) {
  const q = new URLSearchParams({
    action: "parse",
    page: title,
    prop: "text",
    variant,
    redirects: "1",
    disableeditsection: "1",
    format: "json",
    formatversion: "2",
  });
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(`${WIKI_API}?${q}`, {
        headers: { "User-Agent": UA, Accept: "application/json" },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      if (data.error) throw new Error(data.error.info || data.error.code);
      return String(data.parse?.text || "");
    } catch (e) {
      if (attempt >= 3) throw new Error(`抓取「${title}」失败：${e.message}`);
      await sleep(1000 * attempt);
    }
  }
}

/** 卦页：去掉「周易 第N卦」导航行与独立的卦名行（标题里已有）。 */
function cleanHexagram(lines, name) {
  const out = lines.filter((l) => !/^周易\s*第.+卦$/.test(l));
  const i = out.findIndex((l) => l === name);
  if (i >= 0 && i < 3) out.splice(0, i + 1);
  return out;
}

function splitIfTooLong(title, body, sortOrder) {
  if (body.length <= BODY_MAX) return [{ title, body, sortOrder }];
  const paras = body.split("\n\n");
  const parts = [];
  let cur = "";
  for (const p of paras) {
    if (cur && cur.length + p.length + 2 > BODY_MAX) {
      parts.push(cur);
      cur = p;
    } else {
      cur = cur ? `${cur}\n\n${p}` : p;
    }
  }
  if (cur) parts.push(cur);
  return parts.map((b, i) => ({
    title: `${title}（${cnNum(i + 1)}）`,
    body: b,
    sortOrder: sortOrder + i * 0.01,
  }));
}

async function buildChapters(args) {
  const chapters = [];
  let order = 1;
  const plan = [
    ...HEXAGRAMS.map((page, i) => ({
      page: `周易/${page}`,
      kind: "gua",
      idx: i + 1,
      name: HEXAGRAM_NAMES[i],
    })),
    ...APPENDICES.map((a) => ({ page: `易傳/${a.page}`, kind: "zhuan", title: a.title })),
  ];
  const list = args.only ? plan.slice(-args.only) : plan;
  for (const item of list) {
    const { lines, fixedQian } = await fetchLines(item.page);
    let title;
    let body;
    if (item.kind === "gua") {
      const rest = cleanHexagram(lines, item.name);
      title = `第${cnNum(item.idx)}卦 ${item.name}`;
      const symbol = String.fromCodePoint(0x4dc0 + item.idx - 1);
      if (rest[0]) rest[0] = `${symbol} ${rest[0]}`;
      body = rest.join("\n\n");
    } else {
      title = item.title;
      const rest = lines[0] === "一篇" ? lines.slice(1) : lines;
      body = rest.join("\n\n");
    }
    if (!body.trim()) throw new Error(`「${item.page}」正文为空，页面结构可能变了`);
    const parts = splitIfTooLong(title, body, order);
    chapters.push(...parts);
    order += 1;
    console.log(
      `  · ${parts.map((p) => p.title).join(" / ")}  ${body.length}字${
        fixedQian ? `（恢复「乾」${fixedQian} 处）` : ""
      }`,
    );
    await sleep(args.delayMs);
  }
  // sortOrder 统一为整数序
  chapters.forEach((c, i) => (c.sortOrder = i + 1));
  return chapters;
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
    console.log("见文件头注释。");
    return;
  }

  console.log(`源：${SOURCE_URL}`);
  const chapters = await buildChapters(args);
  console.log(`共 ${chapters.length} 章`);
  if (args.dump) {
    const fs = await import("node:fs");
    const text = chapters
      .map((c) => `########## [${c.sortOrder}] ${c.title}\n\n${c.body}`)
      .join("\n\n");
    fs.writeFileSync(args.dump, `周易\n\n${INTRO}\n\n${text}\n`, "utf8");
    console.log(`全文已写到 ${args.dump}，可先通读核对`);
  }

  if (args.dryRun) {
    const sample = chapters[0];
    if (sample) {
      console.log(`\n[样章] ${sample.title}\n${sample.body.slice(0, 600)}…`);
    }
    const last = chapters[chapters.length - 1];
    if (last && last !== sample) {
      console.log(`\n[末章] ${last.title}\n${last.body.slice(0, 300)}…`);
    }
    console.log("\ndry-run 结束，未写入。");
    return;
  }

  if (!args.token) {
    console.error("写入需要 --token（或环境变量 TIHU_ACCESS_TOKEN）");
    process.exit(1);
  }

  const listingStatus = args.listed ? "listed" : "draft";
  let parentId = args.parent;
  if (!parentId) {
    const created = await api(args.api, args.token, "/api/notes", {
      method: "POST",
      body: {
        kind: "insight",
        title: "周易",
        body: INTRO,
        format: "plain",
        board: BOARD,
        tags: TAGS,
        listingStatus,
      },
    });
    parentId = created?.note?.id || created?.id;
    if (!parentId) throw new Error(`创建父篇失败：${JSON.stringify(created)}`);
    console.log(`已创建父篇「周易」${parentId}（版面：经典）`);
  }

  const existing = await listChapters(args.api, args.token, parentId);
  const have = new Set(existing.map((n) => String(n.title || "").trim()));
  console.log(`父篇已有章节 ${existing.length} 篇`);

  let added = 0;
  let skipped = 0;
  for (const ch of chapters) {
    if (have.has(ch.title)) {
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
        parentUuid: parentId,
        sortOrder: ch.sortOrder,
        listingStatus,
      },
    });
    console.log(`已写入 [${ch.sortOrder}] ${ch.title}（${ch.body.length} 字）`);
    added++;
  }
  console.log(`完成：新增 ${added}，跳过 ${skipped}`);
  console.log(`查看：${args.api}/a/${parentId}`);
}

main().catch((err) => {
  console.error(err?.stack || err);
  process.exit(1);
});
