import { NextRequest, NextResponse } from "next/server";
import { adminUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { selectPosts } from "@/lib/posts";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const admin = await adminUser(request);
  if (!admin) return NextResponse.json({ error: "需要管理员权限" }, { status: 403 });
  return NextResponse.json({ posts: await selectPosts(admin.id, { limit: 50 }) });
}

export async function DELETE(request: NextRequest) {
  if (!await adminUser(request)) return NextResponse.json({ error: "需要管理员权限" }, { status: 403 });
  const id = request.nextUrl.searchParams.get("id");
  if (!id) return NextResponse.json({ error: "缺少帖子 ID" }, { status: 400 });
  await db.prepare("DELETE FROM posts WHERE id=?").run(id);
  return NextResponse.json({ ok: true });
}
