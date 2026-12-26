import { NextRequest, NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { db } from "@/lib/db";

export const runtime = "nodejs";

async function target(params: Promise<{ username: string }>) {
  const { username } = await params;
  return await db.prepare("SELECT id FROM users WHERE username=? COLLATE NOCASE AND suspended=0").get(username) as { id: string } | undefined;
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ username: string }> }) {
  const user = await currentUser(request);
  if (!user) return NextResponse.json({ error: "请先登录" }, { status: 401 });
  const other = await target(params);
  if (!other) return NextResponse.json({ error: "用户不存在" }, { status: 404 });
  if (other.id === user.id) return NextResponse.json({ error: "不能屏蔽自己" }, { status: 400 });
  const now = new Date().toISOString();
  await db.prepare("INSERT INTO user_blocks (blocker_id,blocked_id,created_at) VALUES (?,?,?) ON CONFLICT DO NOTHING").run(user.id, other.id, now);
  await db.prepare("DELETE FROM follows WHERE (follower_id=? AND following_id=?) OR (follower_id=? AND following_id=?)")
    .run(user.id, other.id, other.id, user.id);
  return NextResponse.json({ relationship: { following: false, followsYou: false, friends: false, blocked: true, blockedBy: false } });
}

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ username: string }> }) {
  const user = await currentUser(request);
  if (!user) return NextResponse.json({ error: "请先登录" }, { status: 401 });
  const other = await target(params);
  if (!other) return NextResponse.json({ error: "用户不存在" }, { status: 404 });
  await db.prepare("DELETE FROM user_blocks WHERE blocker_id=? AND blocked_id=?").run(user.id, other.id);
  const blockedBy = Boolean(await db.prepare("SELECT 1 FROM user_blocks WHERE blocker_id=? AND blocked_id=?").get(other.id, user.id));
  return NextResponse.json({ relationship: { following: false, followsYou: false, friends: false, blocked: false, blockedBy } });
}
