import { NextRequest, NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { db, publicUser } from "@/lib/db";

export const runtime = "nodejs";

function validImage(value: string | null) {
  return value === null || (value.startsWith("data:image/") && value.length <= 3_000_000);
}

export async function PATCH(request: NextRequest) {
  const user = await currentUser(request);
  if (!user) return NextResponse.json({ error: "请先登录" }, { status: 401 });
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  const displayName = String(body?.displayName ?? user.displayName).trim();
  const bio = String(body?.bio ?? user.bio).trim();
  const avatarUrl = body?.avatarUrl === null ? null : body?.avatarUrl ? String(body.avatarUrl) : user.avatarUrl;
  const coverUrl = body?.coverUrl === null ? null : body?.coverUrl ? String(body.coverUrl) : user.coverUrl;
  const avatarFrameId = body?.avatarFrameId === null ? null : body?.avatarFrameId ? String(body.avatarFrameId) : user.avatarFrameId;
  const privateAccount = body?.privateAccount === undefined ? user.privateAccount : Boolean(body.privateAccount);
  if (!displayName || displayName.length > 30 || bio.length > 160) return NextResponse.json({ error: "资料长度不符合要求" }, { status: 400 });
  if (!validImage(avatarUrl) || !validImage(coverUrl)) return NextResponse.json({ error: "图片格式不支持或超过 3MB" }, { status: 400 });
  if (avatarFrameId && !await db.prepare("SELECT 1 FROM avatar_frames af WHERE af.id=? AND af.enabled=1 AND (af.id='classic-blue' OR EXISTS(SELECT 1 FROM avatar_frame_ownership own WHERE own.frame_id=af.id AND own.user_id=?))").get(avatarFrameId,user.id)) {
    return NextResponse.json({ error: "头像框不可用" }, { status: 400 });
  }
  await db.prepare("UPDATE users SET display_name=?,bio=?,avatar_url=?,cover_url=?,avatar_frame_id=?,private_account=? WHERE id=?")
    .run(displayName, bio, avatarUrl, coverUrl, avatarFrameId, privateAccount?1:0, user.id);
  const row = await db.prepare("SELECT * FROM users WHERE id=?").get(user.id) as Record<string, unknown>;
  return NextResponse.json({ user: await publicUser(row, true) });
}
