import { NextResponse } from "next/server";
import { readAccessToken } from "../../../lib/server/session";
import { authGetUser, hasServerSupabase } from "../../../lib/server/supabase";
import { restGet, restPatch, restPost } from "../../../lib/server/rest";
import { shanghaiDayKey } from "../../../lib/daily-ops";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

async function requireUser(request) {
  if (!hasServerSupabase()) {
    return { error: NextResponse.json({ error: "未配置" }, { status: 503 }) };
  }
  const token = readAccessToken(request);
  if (!token) {
    return { error: NextResponse.json({ error: "请先登录" }, { status: 401 }) };
  }
  const user = await authGetUser(token);
  if (!user?.id) {
    return { error: NextResponse.json({ error: "登录失效" }, { status: 401 }) };
  }
  return { token, user };
}

async function isAdmin(token, userId) {
  try {
    const rows = await restGet(
      `/profiles?select=is_admin&id=eq.${encodeURIComponent(userId)}&limit=1`,
      { accessToken: token },
    );
    const row = Array.isArray(rows) ? rows[0] : null;
    return Boolean(row?.is_admin);
  } catch (_) {
    return false;
  }
}

/** GET ?day=YYYY-MM-DD — 读当日运营 fields */
export async function GET(request) {
  const auth = await requireUser(request);
  if (auth.error) return auth.error;
  const { token } = auth;
  const url = new URL(request.url);
  const day = String(url.searchParams.get("day") || shanghaiDayKey()).trim();
  try {
    const rows = await restGet(
      `/daily_ops?select=day,fields,updated_at&day=eq.${encodeURIComponent(day)}&limit=1`,
      { accessToken: token },
    );
    const row = Array.isArray(rows) ? rows[0] : null;
    return NextResponse.json({
      day,
      fields: row?.fields && typeof row.fields === "object" ? row.fields : {},
      updatedAt: row?.updated_at || null,
    });
  } catch (e) {
    return NextResponse.json(
      { error: e.message || "读取失败", day, fields: {} },
      { status: 502 },
    );
  }
}

/** PUT { day?, fields } — admin upsert */
export async function PUT(request) {
  const auth = await requireUser(request);
  if (auth.error) return auth.error;
  const { token, user } = auth;
  if (!(await isAdmin(token, user.id))) {
    return NextResponse.json({ error: "需要管理员" }, { status: 403 });
  }
  let body;
  try {
    body = await request.json();
  } catch (_) {
    return NextResponse.json({ error: "无效 JSON" }, { status: 400 });
  }
  const day = String(body.day || shanghaiDayKey()).trim();
  const fields =
    body.fields && typeof body.fields === "object" && !Array.isArray(body.fields)
      ? body.fields
      : {};
  const now = new Date().toISOString();
  const row = {
    day,
    fields,
    updated_at: now,
    updated_by: user.id,
  };
  try {
    // 先查再 patch/post，兼容无 upsert 的 REST 封装
    const existing = await restGet(
      `/daily_ops?select=day&day=eq.${encodeURIComponent(day)}&limit=1`,
      { accessToken: token },
    );
    const has = Array.isArray(existing) && existing[0];
    if (has) {
      await restPatch(
        `/daily_ops?day=eq.${encodeURIComponent(day)}`,
        {
          fields,
          updated_at: now,
          updated_by: user.id,
        },
        { accessToken: token },
      );
    } else {
      await restPost("/daily_ops", row, { accessToken: token });
    }
    return NextResponse.json({ day, fields, updatedAt: now });
  } catch (e) {
    return NextResponse.json(
      { error: e.message || "保存失败" },
      { status: 502 },
    );
  }
}
