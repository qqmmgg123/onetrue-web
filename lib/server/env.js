/** 服务端环境（勿用 NEXT_PUBLIC_ 暴露 service role） */

function stripSlash(u) {
  return String(u || "")
    .trim()
    .replace(/\/+$/, "");
}

function looksLikeSbGateway(u) {
  return /\/api\/sb$/i.test(stripSlash(u));
}

/**
 * 上游真实 Supabase URL。
 * 优先 DIRECT，避免误把本站 /api/sb 配成上游导致环回或 PATCH/DELETE 被 CDN 打成空 500。
 */
export function supabaseUrl() {
  const direct = stripSlash(process.env.SUPABASE_DIRECT_URL);
  if (direct) return direct;
  const u = stripSlash(
    process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "",
  );
  // 网关地址不能当 PostgREST 上游
  if (looksLikeSbGateway(u)) return "";
  return u;
}

/** /api/sb 反代专用：必须是真实 supabase.co，不能再指回网关。 */
export function supabaseProxyUpstreamUrl() {
  const direct = stripSlash(process.env.SUPABASE_DIRECT_URL);
  if (direct) return direct;
  const u = stripSlash(process.env.SUPABASE_URL || "");
  if (!u || looksLikeSbGateway(u)) return "";
  return u;
}

export function supabaseAnonKey() {
  return (
    process.env.SUPABASE_ANON_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
    ""
  ).trim();
}

/** 可选：有则服务端写操作用它；试点读写 listed 文章用 anon 即可 */
export function supabaseServiceKey() {
  return (process.env.SUPABASE_SERVICE_ROLE_KEY || "").trim();
}

export function hasServerSupabase() {
  return Boolean(supabaseUrl() && supabaseAnonKey());
}
