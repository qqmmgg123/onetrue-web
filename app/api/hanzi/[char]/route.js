import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const QINIU_BASE = (
  process.env.QINIU_PUBLIC_BASE ||
  process.env.NEXT_PUBLIC_QINIU_PUBLIC_BASE ||
  "https://storage.tihu.life"
)
  .trim()
  .replace(/\/+$/, "");

/**
 * 国内客户端直连 jsDelivr/unpkg 常失败。
 * 同源代理：优先七牛（若已同步 hanzi-writer-data），否则服务端回源 npm CDN。
 * 整库约 30MB（npm）/ 单字约 1–5KB，按需拉取即可。
 */
export async function GET(_request, { params }) {
  const raw = decodeURIComponent(String(params?.char || "")).trim();
  const ch = [...raw][0] || "";
  if (!ch || ch.length > 2) {
    return NextResponse.json({ error: "invalid char" }, { status: 400 });
  }
  const enc = encodeURIComponent(ch);
  const candidates = [
    `${QINIU_BASE}/hanzi-writer-data/${enc}.json`,
    `https://cdn.jsdelivr.net/npm/hanzi-writer-data@2.0.1/${enc}.json`,
    `https://fastly.jsdelivr.net/npm/hanzi-writer-data@2.0.1/${enc}.json`,
    `https://unpkg.com/hanzi-writer-data@2.0.1/${enc}.json`,
  ];

  let lastStatus = 502;
  for (const url of candidates) {
    try {
      const res = await fetch(url, {
        cache: "force-cache",
        headers: { Accept: "application/json" },
      });
      if (!res.ok) {
        lastStatus = res.status;
        continue;
      }
      const body = await res.arrayBuffer();
      if (!body.byteLength) continue;
      return new NextResponse(body, {
        status: 200,
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Cache-Control": "public, max-age=86400, s-maxage=604800",
          "Access-Control-Allow-Origin": "*",
        },
      });
    } catch (_) {
      lastStatus = 502;
    }
  }
  return NextResponse.json({ error: "stroke data unavailable" }, { status: lastStatus });
}
