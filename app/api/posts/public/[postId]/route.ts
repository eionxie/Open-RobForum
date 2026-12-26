import { NextRequest, NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { getPostByPublicId, getThreadReplies } from "@/lib/posts";

export const runtime = "nodejs";

export async function GET(request: NextRequest, { params }: { params: Promise<{ postId: string }> }) {
  const user = await currentUser(request);
  const { postId } = await params;
  if (!/^[A-Za-z0-9]{28}$/.test(postId)) return NextResponse.json({ error: "帖子 ID 格式错误" }, { status: 400 });
  const post = await getPostByPublicId(postId, user?.id ?? null);
  if (!post) return NextResponse.json({ error: "帖子不存在" }, { status: 404 });
  const replies = await getThreadReplies(post.id, user?.id ?? null);
  return NextResponse.json({ post, replies }, { headers: { "Cache-Control": "private, no-store" } });
}
