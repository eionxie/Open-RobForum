import { NextRequest, NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { db } from "@/lib/db";

export const runtime = "nodejs";

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await currentUser(request);
  if (!user) return NextResponse.json({ error: "请先登录" }, { status: 401 });
  const { id } = await params;
  const result = await db.prepare("DELETE FROM posts WHERE id = ? AND user_id = ?").run(id, user.id);
  return result.changes ? NextResponse.json({ ok: true }) : NextResponse.json({ error: "无权删除或帖子不存在" }, { status: 404 });
}
