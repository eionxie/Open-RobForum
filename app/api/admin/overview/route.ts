import { NextRequest, NextResponse } from "next/server";
import { adminUser } from "@/lib/auth";
import { db } from "@/lib/db";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  if (!await adminUser(request)) return NextResponse.json({ error: "需要管理员权限" }, { status: 403 });
  const scalar = async (sql: string) => Number((await db.prepare(sql).get() as { n: string | number }).n);
  const [users, posts, interactions, pendingVerifications, pendingReports, suspended, online] = await Promise.all([
    scalar("SELECT COUNT(*) n FROM users"), scalar("SELECT COUNT(*) n FROM posts"),
    scalar("SELECT (SELECT COUNT(*) FROM likes)+(SELECT COUNT(*) FROM reposts) n"),
    scalar("SELECT COUNT(*) n FROM verification_requests WHERE status='pending'"),
    scalar("SELECT COUNT(*) n FROM user_reports WHERE status='pending'"), scalar("SELECT COUNT(*) n FROM users WHERE suspended=1"),
    scalar("SELECT COUNT(*) n FROM user_presence WHERE last_seen_at::timestamptz>NOW()-INTERVAL '2 minutes'"),
  ]);
  return NextResponse.json({ stats: { users, posts, interactions, pendingVerifications, pendingReports, suspended, online } });
}
