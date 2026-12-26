import { NextRequest, NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { db } from "@/lib/db";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const user = await currentUser(request);
  if (!user) return NextResponse.json({ error: "请先登录" }, { status: 401 });
  const [count, rows] = await Promise.all([
    db.prepare("SELECT COUNT(*) AS count FROM notifications WHERE user_id=? AND is_read=0").get(user.id) as Promise<{ count: string | number }>,
    db.prepare("SELECT n.*,u.username,u.display_name FROM notifications n JOIN users u ON u.id=n.actor_id WHERE n.user_id=? ORDER BY n.created_at DESC LIMIT 100").all(user.id),
  ]);
  if (request.nextUrl.searchParams.get("peek") !== "1") await db.prepare("UPDATE notifications SET is_read=1 WHERE user_id=?").run(user.id);
  return NextResponse.json({ notifications: rows, unreadCount: Number(count.count) }, { headers: { "Cache-Control": "private, no-store" } });
}
