import { NextRequest, NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { db, publicUser } from "@/lib/db";

export const runtime = "nodejs";

export async function GET(request: NextRequest, { params }: { params: Promise<{ username: string }> }) {
  const viewer = await currentUser(request);
  const { username } = await params;
  const row = await db.prepare("SELECT * FROM users WHERE username=? COLLATE NOCASE AND suspended=0").get(username) as Record<string, unknown> | undefined;
  if (!row) return NextResponse.json({ error: "用户不存在" }, { status: 404 });
  const targetId = String(row.id);
  const [profile, followingRow, followsYouRow, blockedRow, blockedByRow] = await Promise.all([
    publicUser(row, viewer?.id === targetId),
    viewer ? db.prepare("SELECT 1 FROM follows WHERE follower_id=? AND following_id=?").get(viewer.id, targetId) : null,
    viewer ? db.prepare("SELECT 1 FROM follows WHERE follower_id=? AND following_id=?").get(targetId, viewer.id) : null,
    viewer ? db.prepare("SELECT 1 FROM user_blocks WHERE blocker_id=? AND blocked_id=?").get(viewer.id, targetId) : null,
    viewer ? db.prepare("SELECT 1 FROM user_blocks WHERE blocker_id=? AND blocked_id=?").get(targetId, viewer.id) : null,
  ]);
  const following = Boolean(followingRow);
  const followsYou = Boolean(followsYouRow);
  return NextResponse.json({ profile, relationship: {
    following, followsYou, friends: following && followsYou, blocked: Boolean(blockedRow), blockedBy: Boolean(blockedByRow),
  }, isSelf: viewer?.id === targetId }, { headers: { "Cache-Control": "private, no-store" } });
}
