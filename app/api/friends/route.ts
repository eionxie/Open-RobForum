import { NextRequest, NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { db } from "@/lib/db";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const user = await currentUser(request);
  if (!user) return NextResponse.json({ error: "请先登录" }, { status: 401 });
  const friends = await db.prepare(`SELECT u.id,u.username,u.display_name AS "displayName",u.avatar_url AS "avatarUrl"
    FROM follows mine JOIN follows theirs ON theirs.follower_id=mine.following_id AND theirs.following_id=mine.follower_id
    JOIN users u ON u.id=mine.following_id
    WHERE mine.follower_id=? AND u.suspended=0
      AND NOT EXISTS(SELECT 1 FROM user_blocks b WHERE (b.blocker_id=? AND b.blocked_id=u.id) OR (b.blocker_id=u.id AND b.blocked_id=?))
    ORDER BY LOWER(u.display_name)`).all(user.id, user.id, user.id);
  return NextResponse.json({ friends }, { headers: { "Cache-Control": "private, no-store" } });
}
