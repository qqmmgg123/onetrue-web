import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** 谏言已下线 */
export async function GET() {
  return NextResponse.json(
    { error: "谏言已下线", notes: [] },
    { status: 410 },
  );
}