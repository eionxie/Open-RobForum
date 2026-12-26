import { NextRequest, NextResponse } from "next/server";
import { currentUser, newId } from "@/lib/auth";
import { db } from "@/lib/db";

export const runtime = "nodejs";

export async function POST(request: NextRequest, { params }: { params: Promise<{ username: string }> }) {
  const user = await currentUser(request);
  if (!user) return NextResponse.json({ error: "请先登录" }, { status: 401 });
  const { username } = await params;
  const other = await db.prepare("SELECT id FROM users WHERE username=? COLLATE NOCASE AND suspended=0").get(username) as { id: string } | undefined;
  if (!other || other.id === user.id) return NextResponse.json({ error: "无法举报该用户" }, { status: 400 });
  const body = await request.json().catch(() => null) as { reason?: string } | null;
  const reason = String(body?.reason || "").trim();
  if (reason.length < 5 || reason.length > 500) return NextResponse.json({ error: "请填写 5–500 字的举报原因" }, { status: 400 });
  await db.prepare("INSERT INTO user_reports (id,reporter_id,reported_user_id,reason,status,created_at) VALUES (?,?,?,?,?,?)")
    .run(newId(), user.id, other.id, reason, "pending", new Date().toISOString());
  return NextResponse.json({ ok: true }, { status: 201 });
}
