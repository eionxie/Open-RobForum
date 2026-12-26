import { NextRequest, NextResponse } from "next/server";
import { currentUser, newId } from "@/lib/auth";
import { db } from "@/lib/db";

export const runtime = "nodejs";

async function target(params: Promise<{ username: string }>) {
  const { username } = await params;
  return await db.prepare("SELECT id FROM users WHERE username=? COLLATE NOCASE AND suspended=0").get(username) as { id: string } | undefined;
}

async function state(userId: string, otherId: string) {
  const [following, followsYou] = await Promise.all([
    db.prepare("SELECT 1 FROM follows WHERE follower_id=? AND following_id=?").get(userId, otherId),
    db.prepare("SELECT 1 FROM follows WHERE follower_id=? AND following_id=?").get(otherId, userId),
  ]);
  return { following: Boolean(following), followsYou: Boolean(followsYou), friends: Boolean(following && followsYou) };
}

async function ensureConversation(userId: string, otherId: string, now: string) {
  const existing = await db.prepare(`SELECT c.id FROM conversations c
    JOIN conversation_members a ON a.conversation_id=c.id AND a.user_id=?
    JOIN conversation_members b ON b.conversation_id=c.id AND b.user_id=? WHERE c.type='direct' LIMIT 1`).get(userId, otherId);
  if (existing) return;
  const id = newId();
  await db.prepare("INSERT INTO conversations (id,type,name,created_by,created_at) VALUES (?,?,?,?,?)").run(id, "direct", "", userId, now);
  await db.prepare("INSERT INTO conversation_members VALUES (?,?,?)").run(id, userId, now);
  await db.prepare("INSERT INTO conversation_members VALUES (?,?,?)").run(id, otherId, now);
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ username: string }> }) {
  const user = await currentUser(request);
  if (!user) return NextResponse.json({ error: "请先登录" }, { status: 401 });
  const other = await target(params);
  if (!other) return NextResponse.json({ error: "用户不存在" }, { status: 404 });
  if (other.id === user.id) return NextResponse.json({ error: "不能关注自己" }, { status: 400 });
  if (await db.prepare("SELECT 1 FROM user_blocks WHERE (blocker_id=? AND blocked_id=?) OR (blocker_id=? AND blocked_id=?)").get(user.id, other.id, other.id, user.id)) {
    return NextResponse.json({ error: "当前无法关注该用户" }, { status: 403 });
  }
  const now = new Date().toISOString();
  await db.prepare("INSERT INTO follows (follower_id,following_id,created_at) VALUES (?,?,?) ON CONFLICT DO NOTHING").run(user.id, other.id, now);
  if (!await db.prepare("SELECT 1 FROM notifications WHERE user_id=? AND actor_id=? AND type='follow'").get(other.id, user.id)) {
    await db.prepare("INSERT INTO notifications (id,user_id,actor_id,type,created_at) VALUES (?,?,?,?,?)").run(newId(), other.id, user.id, "follow", now);
  }
  const relationship = await state(user.id, other.id);
  if (relationship.friends) await ensureConversation(user.id, other.id, now);
  return NextResponse.json({ relationship });
}

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ username: string }> }) {
  const user = await currentUser(request);
  if (!user) return NextResponse.json({ error: "请先登录" }, { status: 401 });
  const other = await target(params);
  if (!other) return NextResponse.json({ error: "用户不存在" }, { status: 404 });
  await db.prepare("DELETE FROM follows WHERE follower_id=? AND following_id=?").run(user.id, other.id);
  return NextResponse.json({ relationship: await state(user.id, other.id) });
}
