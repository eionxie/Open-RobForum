import { NextRequest, NextResponse } from "next/server";
import { adminUser } from "@/lib/auth";
import { db } from "@/lib/db";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  if (!await adminUser(request)) return NextResponse.json({ error: "需要管理员权限" }, { status: 403 });
  const conversations = await db.prepare(`SELECT c.id,c.name,c.created_at AS "createdAt",u.username,u.display_name AS "displayName",
    latest.content AS "lastMessage",latest.created_at AS "lastMessageAt"
    FROM conversations c JOIN users u ON u.id=c.created_by
    LEFT JOIN LATERAL (SELECT content,created_at FROM messages WHERE conversation_id=c.id ORDER BY created_at DESC LIMIT 1) latest ON true
    WHERE c.type='support' ORDER BY COALESCE(latest.created_at,c.created_at) DESC`).all();
  return NextResponse.json({ conversations });
}
