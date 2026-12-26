import { NextRequest, NextResponse } from "next/server";
import { currentUser, newId } from "@/lib/auth";
import { db } from "@/lib/db";

export const runtime = "nodejs";
const LOBBY_ID="robforum-global-lobby";

async function list(userId: string) {
  return await db.prepare(`SELECT c.id,c.type,c.name,c.created_at AS "createdAt",
    latest.content AS "lastMessage",latest.created_at AS "lastMessageAt",
    CASE WHEN c.id='${LOBBY_ID}' THEN '全体用户' ELSE (SELECT STRING_AGG(u.display_name,'、' ORDER BY u.display_name) FROM conversation_members cm2
      JOIN users u ON u.id=cm2.user_id WHERE cm2.conversation_id=c.id AND u.id<>?) END AS members
    FROM conversations c JOIN conversation_members cm ON cm.conversation_id=c.id
    LEFT JOIN LATERAL (SELECT content,created_at FROM messages WHERE conversation_id=c.id ORDER BY created_at DESC LIMIT 1) latest ON true
    WHERE cm.user_id=? ORDER BY COALESCE(latest.created_at,c.created_at) DESC`).all(userId, userId);
}

async function ensureLobby(userId:string){
  const now=new Date().toISOString();
  await db.prepare("INSERT INTO conversations(id,type,name,created_by,created_at) VALUES (?,?,?,?,?) ON CONFLICT DO NOTHING").run(LOBBY_ID,"group","闲聊大厅",userId,now);
  await db.prepare(`INSERT INTO conversation_members(conversation_id,user_id,joined_at) SELECT ?,id,? FROM users WHERE suspended=0 ON CONFLICT DO NOTHING`).run(LOBBY_ID,now);
}

async function ensureFriendConversations(userId: string) {
  const friends = await db.prepare(`SELECT mine.following_id AS id FROM follows mine
    JOIN follows theirs ON theirs.follower_id=mine.following_id AND theirs.following_id=mine.follower_id
    WHERE mine.follower_id=?`).all(userId) as { id: string }[];
  const now = new Date().toISOString();
  for (const friend of friends) {
    const blocked = await db.prepare("SELECT 1 FROM user_blocks WHERE (blocker_id=? AND blocked_id=?) OR (blocker_id=? AND blocked_id=?)")
      .get(userId, friend.id, friend.id, userId);
    if (blocked) continue;
    const existing = await db.prepare(`SELECT c.id FROM conversations c
      JOIN conversation_members a ON a.conversation_id=c.id AND a.user_id=?
      JOIN conversation_members b ON b.conversation_id=c.id AND b.user_id=? WHERE c.type='direct' LIMIT 1`).get(userId, friend.id);
    if (existing) continue;
    const id = newId();
    await db.prepare("INSERT INTO conversations (id,type,name,created_by,created_at) VALUES (?,?,?,?,?)").run(id, "direct", "", userId, now);
    await db.prepare("INSERT INTO conversation_members VALUES (?,?,?)").run(id, userId, now);
    await db.prepare("INSERT INTO conversation_members VALUES (?,?,?)").run(id, friend.id, now);
  }
}

export async function GET(request: NextRequest) {
  const user = await currentUser(request);
  if (!user) return NextResponse.json({ error: "请先登录" }, { status: 401 });
  await ensureLobby(user.id);
  await ensureFriendConversations(user.id);
  return NextResponse.json({ conversations: await list(user.id) }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(request: NextRequest) {
  const user = await currentUser(request);
  if (!user) return NextResponse.json({ error: "请先登录" }, { status: 401 });
  const body = await request.json().catch(() => null) as { type?: string; username?: string; name?: string; members?: string[] } | null;
  const type = String(body?.type || "direct");
  const now = new Date().toISOString();

  if (type === "support") {
    const existing = await db.prepare("SELECT c.id FROM conversations c JOIN conversation_members cm ON cm.conversation_id=c.id WHERE c.type='support' AND cm.user_id=? LIMIT 1").get(user.id) as { id: string } | undefined;
    if (existing) return NextResponse.json({ id: existing.id });
    const id = newId();
    await db.prepare("INSERT INTO conversations (id,type,name,created_by,created_at) VALUES (?,?,?,?,?)").run(id, "support", "RobForum 客服", user.id, now);
    await db.prepare("INSERT INTO conversation_members VALUES (?,?,?)").run(id, user.id, now);
    return NextResponse.json({ id }, { status: 201 });
  }

  if (type === "direct") {
    const username = String(body?.username || "").replace(/^@/, "").trim();
    const target = await db.prepare("SELECT id FROM users WHERE username=? COLLATE NOCASE AND suspended=0").get(username) as { id: string } | undefined;
    if (!target || target.id === user.id) return NextResponse.json({ error: "找不到该用户" }, { status: 404 });
    if (await db.prepare("SELECT 1 FROM user_blocks WHERE (blocker_id=? AND blocked_id=?) OR (blocker_id=? AND blocked_id=?)").get(user.id, target.id, target.id, user.id)) {
      return NextResponse.json({ error: "当前无法向该用户发起私信" }, { status: 403 });
    }
    const existing = await db.prepare(`SELECT c.id FROM conversations c
      JOIN conversation_members a ON a.conversation_id=c.id AND a.user_id=?
      JOIN conversation_members b ON b.conversation_id=c.id AND b.user_id=? WHERE c.type='direct' LIMIT 1`).get(user.id, target.id) as { id: string } | undefined;
    if (existing) return NextResponse.json({ id: existing.id });
    const id = newId();
    await db.prepare("INSERT INTO conversations (id,type,name,created_by,created_at) VALUES (?,?,?,?,?)").run(id, "direct", "", user.id, now);
    await db.prepare("INSERT INTO conversation_members VALUES (?,?,?)").run(id, user.id, now);
    await db.prepare("INSERT INTO conversation_members VALUES (?,?,?)").run(id, target.id, now);
    return NextResponse.json({ id }, { status: 201 });
  }

  if (type === "group") {
    const name = String(body?.name || "").trim();
    const usernames = Array.isArray(body?.members)
      ? [...new Set(body.members.map((value) => String(value).replace(/^@/, "").trim().toLowerCase()).filter(Boolean))]
      : [];
    if (!name || name.length > 40 || !usernames.length || usernames.length > 30) {
      return NextResponse.json({ error: "请输入群名和 1–30 位成员用户名" }, { status: 400 });
    }
    const placeholders = usernames.map(() => "?").join(",");
    const rows = await db.prepare(`SELECT id FROM users WHERE LOWER(username) IN (${placeholders}) AND suspended=0`).all(...usernames) as { id: string }[];
    if (!rows.length) return NextResponse.json({ error: "没有找到有效群成员" }, { status: 400 });
    const id = newId();
    await db.prepare("INSERT INTO conversations (id,type,name,created_by,created_at) VALUES (?,?,?,?,?)").run(id, "group", name, user.id, now);
    await db.prepare("INSERT INTO conversation_members VALUES (?,?,?) ON CONFLICT DO NOTHING").run(id, user.id, now);
    for (const row of rows) await db.prepare("INSERT INTO conversation_members VALUES (?,?,?) ON CONFLICT DO NOTHING").run(id, row.id, now);
    return NextResponse.json({ id }, { status: 201 });
  }

  return NextResponse.json({ error: "会话类型错误" }, { status: 400 });
}
