import { NextRequest, NextResponse } from "next/server";
import { currentUser, newId } from "@/lib/auth";
import { db } from "@/lib/db";
import { getPost } from "@/lib/posts";

export const runtime = "nodejs";

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const user = await currentUser(request);
  if (!user) return NextResponse.json({ error: "请先登录" }, { status: 401 });
  const { id } = await params;
  const body = await request.json().catch(() => null) as { action?: string } | null;
  const action = body?.action;
  const post = await db.prepare("SELECT user_id FROM posts WHERE id = ?").get(id) as { user_id: string } | undefined;
  if (!post) return NextResponse.json({ error: "帖子不存在" }, { status: 404 });
  const config = { like: ["likes", "like"], repost: ["reposts", "repost"], bookmark: ["bookmarks", null] } as const;
  if (!action || !(action in config)) return NextResponse.json({ error: "无效操作" }, { status: 400 });
  const [table, notificationType] = config[action as keyof typeof config];
  const exists = await db.prepare(`SELECT 1 FROM ${table} WHERE user_id = ? AND post_id = ?`).get(user.id, id);
  if (exists) {
    await db.prepare(`DELETE FROM ${table} WHERE user_id = ? AND post_id = ?`).run(user.id, id);
  } else {
    const now = new Date().toISOString();
    await db.prepare(`INSERT INTO ${table} (user_id,post_id,created_at) VALUES (?,?,?)`).run(user.id, id, now);
    if (notificationType && post.user_id !== user.id) {
      await db.prepare("INSERT INTO notifications (id,user_id,actor_id,type,post_id,created_at) VALUES (?,?,?,?,?,?)")
        .run(newId(), post.user_id, user.id, notificationType, id, now);
    }
  }
  return NextResponse.json({ post: await getPost(id, user.id) });
}
