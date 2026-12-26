import { NextRequest, NextResponse } from "next/server";
import { adminUser, currentUser, newId } from "@/lib/auth";
import { db, type PublicUser } from "@/lib/db";

export const runtime = "nodejs";

type Conversation = { id: string; type: "direct" | "group" | "support"; name: string };

async function access(request: NextRequest, params: Promise<{ id: string }>) {
  const user = await currentUser(request);
  if (!user) return null;
  const { id } = await params;
  const conversation = await db.prepare("SELECT * FROM conversations WHERE id=?").get(id) as Conversation | undefined;
  if (!conversation) return null;
  const member = Boolean(await db.prepare("SELECT 1 FROM conversation_members WHERE conversation_id=? AND user_id=?").get(id, user.id));
  if (!member && !(conversation.type === "support" && await adminUser(request))) return null;
  return { user, conversation };
}

async function directPermission(conversationId: string, userId: string, type: string) {
  if (type !== "direct") return { canSend: true, sendHint: "" };
  const other = await db.prepare("SELECT user_id AS id FROM conversation_members WHERE conversation_id=? AND user_id<>? LIMIT 1").get(conversationId, userId) as { id: string } | undefined;
  if (!other) return { canSend: false, sendHint: "会话成员不存在" };
  const [blocked, follows, followsYou, selfSent, otherSent] = await Promise.all([
    db.prepare("SELECT 1 FROM user_blocks WHERE (blocker_id=? AND blocked_id=?) OR (blocker_id=? AND blocked_id=?)").get(userId, other.id, other.id, userId),
    db.prepare("SELECT 1 FROM follows WHERE follower_id=? AND following_id=?").get(userId, other.id),
    db.prepare("SELECT 1 FROM follows WHERE follower_id=? AND following_id=?").get(other.id, userId),
    db.prepare("SELECT 1 FROM messages WHERE conversation_id=? AND sender_id=? LIMIT 1").get(conversationId, userId),
    db.prepare("SELECT 1 FROM messages WHERE conversation_id=? AND sender_id=? LIMIT 1").get(conversationId, other.id),
  ]);
  if (blocked) return { canSend: false, sendHint: "当前无法向该用户发送消息" };
  if (follows && followsYou) return { canSend: true, sendHint: "好友会话" };
  if (selfSent && !otherSent) return { canSend: false, sendHint: "对方回复前，你只能发送一条私信" };
  return {
    canSend: true,
    sendHint: !selfSent && !otherSent ? "你们还不是好友，发送首条私信后需等待对方回复" : "对方已回复，可以继续对话",
  };
}

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await access(request, params);
  if (!ctx) return NextResponse.json({ error: "无权访问该会话" }, { status: 403 });
  const after = request.nextUrl.searchParams.get("after");
  const base = `SELECT m.id,m.content,m.created_at AS "createdAt",u.id AS "userId",u.username,
    u.display_name AS "displayName",u.avatar_url AS "avatarUrl",m.attachment_url AS "attachmentUrl",m.attachment_type AS "attachmentType",m.attachment_name AS "attachmentName"
    FROM messages m JOIN users u ON u.id=m.sender_id WHERE m.conversation_id=?`;
  let messages: Record<string, unknown>[];
  if (after) {
    messages = await db.prepare(`${base} AND m.created_at>? ORDER BY m.created_at ASC LIMIT 200`).all(ctx.conversation.id, after);
  } else {
    messages = (await db.prepare(`${base} ORDER BY m.created_at DESC LIMIT 100`).all(ctx.conversation.id) as Record<string, unknown>[]).reverse();
  }
  const members = await db.prepare('SELECT u.id,u.username,u.display_name AS "displayName" FROM conversation_members cm JOIN users u ON u.id=cm.user_id WHERE cm.conversation_id=?').all(ctx.conversation.id);
  return NextResponse.json({ conversation: ctx.conversation, messages, members, ...await directPermission(ctx.conversation.id, ctx.user.id, ctx.conversation.type) }, {
    headers: { "Cache-Control": "private, no-store" },
  });
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await access(request, params);
  if (!ctx) return NextResponse.json({ error: "无权访问该会话" }, { status: 403 });
  const chat=await db.prepare("SELECT value FROM site_settings WHERE key='chat_open'").get() as {value:string}|undefined;if(chat?.value==="false"&&ctx.user.role!=="admin")return NextResponse.json({error:"交流功能当前已关闭"},{status:503});
  const permission = await directPermission(ctx.conversation.id, ctx.user.id, ctx.conversation.type);
  if (!permission.canSend) return NextResponse.json({ error: permission.sendHint }, { status: 403 });
  const body = await request.json().catch(() => null) as { content?: string;attachmentUrl?:string;attachmentType?:string;attachmentName?:string } | null;
  const content = String(body?.content || "").trim();
  const attachmentUrl=body?.attachmentUrl?String(body.attachmentUrl):null;
  const attachmentType=["image","video","audio","file"].includes(String(body?.attachmentType))?String(body?.attachmentType):null;
  const attachmentName=body?.attachmentName?String(body.attachmentName).slice(0,160):null;
  if ((!content&&!attachmentUrl) || content.length > 2000) return NextResponse.json({ error: "请输入消息或选择附件" }, { status: 400 });
  if(attachmentUrl&&(!attachmentUrl.startsWith("data:")||attachmentUrl.length>9_000_000||!attachmentType))return NextResponse.json({error:"附件格式错误或超过 6MB"},{status:400});
  const id = newId();
  const now = new Date().toISOString();
  await db.prepare("INSERT INTO messages(id,conversation_id,sender_id,content,attachment_url,attachment_type,attachment_name,created_at) VALUES (?,?,?,?,?,?,?,?)").run(id, ctx.conversation.id, ctx.user.id, content, attachmentUrl, attachmentType, attachmentName, now);
  const user: PublicUser = ctx.user;
  return NextResponse.json({ message: {
    id, content, attachmentUrl, attachmentType, attachmentName, createdAt: now, userId: user.id, username: user.username, displayName: user.displayName, avatarUrl: user.avatarUrl,
  }, ...await directPermission(ctx.conversation.id, ctx.user.id, ctx.conversation.type) }, { status: 201 });
}
