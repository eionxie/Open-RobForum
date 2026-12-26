import { NextRequest, NextResponse } from "next/server";
import { currentUser, newId } from "@/lib/auth";
import { db, newPostId } from "@/lib/db";
import { getPost, selectPosts } from "@/lib/posts";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const user = await currentUser(request);
  const sp = request.nextUrl.searchParams;
  const profile = sp.get("profile");
  const profileTab = ["posts", "replies", "media", "likes"].includes(profile || "")
    ? profile as "posts" | "replies" | "media" | "likes"
    : undefined;
  const limit = Math.max(1, Math.min(Number(sp.get("limit")) || 25, 50));
  const posts = await selectPosts(user?.id ?? null, {
    q: sp.get("q")?.slice(0, 100) || undefined,
    author: sp.get("author") || undefined,
    bookmarks: sp.get("view") === "bookmarks",
    parentId: sp.get("parent") || undefined,
    category: sp.get("category") || undefined,
    profileTab,
    before: sp.get("before") || undefined,
    since: sp.get("since") || undefined,
    limit,
  });
  return NextResponse.json({ posts, hasMore: posts.length === limit }, {
    headers: { "Cache-Control": "private, no-store", "Server-Timing": "feed;dur=0" },
  });
}

export async function POST(request: NextRequest) {
  const user = await currentUser(request);
  if (!user) return NextResponse.json({ error: "请先登录" }, { status: 401 });
  const controls=await db.prepare("SELECT key,value FROM site_settings WHERE key IN ('read_only_mode','uploads_open')").all() as {key:string;value:string}[];const control=Object.fromEntries(controls.map(item=>[item.key,item.value]));
  if(control.read_only_mode==="true"&&user.role!=="admin")return NextResponse.json({error:"站点当前为只读模式"},{status:503});
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  let content = String(body?.content ?? "").trim();
  const parentId = body?.parentId ? String(body.parentId) : null;
  const mediaUrl = body?.mediaUrl ? String(body.mediaUrl) : null;
  if(mediaUrl&&control.uploads_open==="false"&&user.role!=="admin")return NextResponse.json({error:"站点当前已关闭上传"},{status:503});
  const replyPolicy = ["everyone", "following", "mentioned"].includes(String(body?.replyPolicy)) ? String(body?.replyPolicy) : "everyone";
  if (!content && !mediaUrl) return NextResponse.json({ error: "帖子不能为空" }, { status: 400 });
  if (mediaUrl && (!mediaUrl.startsWith("data:image/") || mediaUrl.length > 2_800_000)) {
    return NextResponse.json({ error: "图片格式或大小不符合要求" }, { status: 400 });
  }

  const parent = parentId
    ? await db.prepare("SELECT p.user_id,p.reply_policy,p.content,p.category_id,u.username FROM posts p JOIN users u ON u.id=p.user_id WHERE p.id=?").get(parentId) as { user_id: string; reply_policy: string; content: string; category_id:string|null; username:string } | undefined
    : undefined;
  if (parentId && !parent) return NextResponse.json({ error: "原帖不存在" }, { status: 404 });
  if (parent && parent.user_id !== user.id) {
    if (parent.reply_policy === "following" && !await db.prepare("SELECT 1 FROM follows WHERE follower_id=? AND following_id=?").get(parent.user_id, user.id)) {
      return NextResponse.json({ error: "该帖子仅允许作者关注的账号回复" }, { status: 403 });
    }
    if (parent.reply_policy === "mentioned" && !parent.content.toLowerCase().includes(`@${user.username.toLowerCase()}`)) {
      return NextResponse.json({ error: "该帖子仅允许被提及的账号回复" }, { status: 403 });
    }
  }
  if (parent && !content.toLowerCase().startsWith(`@${parent.username.toLowerCase()}`)) content = `@${parent.username} ${content}`.trim();
  if (content.length > 280) return NextResponse.json({ error: "帖子不能超过 280 个字符" }, { status: 400 });

  let categoryId:string|null = parent?.category_id ?? null;
  if (!parent && body?.categoryId) {
    const category = await db.prepare("SELECT id FROM categories WHERE id=? AND enabled=1").get(String(body.categoryId)) as {id:string}|undefined;
    if (!category) return NextResponse.json({error:"板块不存在或已停用"},{status:400});
    categoryId=category.id;
  }

  const id = newId();
  const now = new Date().toISOString();
  let publicId = newPostId();
  while (await db.prepare("SELECT 1 FROM posts WHERE public_id=?").get(publicId)) publicId = newPostId();
  await db.prepare("INSERT INTO posts (id,public_id,user_id,content,media_url,parent_id,category_id,reply_policy,created_at) VALUES (?,?,?,?,?,?,?,?,?)")
    .run(id, publicId, user.id, content, mediaUrl, parentId, categoryId, replyPolicy, now);
  if (parent && parent.user_id !== user.id) {
    await db.prepare("INSERT INTO notifications (id,user_id,actor_id,type,post_id,created_at) VALUES (?,?,?,?,?,?)")
      .run(newId(), parent.user_id, user.id, "reply", parentId, now);
  }
  return NextResponse.json({ post: await getPost(id, user.id) }, { status: 201 });
}
