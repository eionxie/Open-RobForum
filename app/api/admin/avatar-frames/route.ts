import { NextRequest, NextResponse } from "next/server";
import { adminUser, newId } from "@/lib/auth";
import { db } from "@/lib/db";

export const runtime = "nodejs";

function validFrameImage(value: string) {
  return /^data:image\/(png|webp|gif|jpe?g);base64,/i.test(value) && value.length <= 5_600_000;
}

export async function GET(request: NextRequest) {
  if (!await adminUser(request)) return NextResponse.json({ error: "需要管理员权限" }, { status: 403 });
  const frames = await db.prepare('SELECT id,name,css_value AS "cssValue",image_url AS "imageUrl",enabled,created_at AS "createdAt" FROM avatar_frames ORDER BY created_at DESC').all();
  return NextResponse.json({ frames });
}

export async function POST(request: NextRequest) {
  if (!await adminUser(request)) return NextResponse.json({ error: "需要管理员权限" }, { status: 403 });
  const body = await request.json().catch(() => null) as { name?: string; cssValue?: string; imageUrl?: string } | null;
  const name = String(body?.name || "").trim();
  const cssValue = String(body?.cssValue || "linear-gradient(135deg,#1d9bf0,#7856ff)").trim();
  const imageUrl = String(body?.imageUrl || "").trim();
  if (!name || name.length > 30) return NextResponse.json({ error: "头像框名称应为 1–30 个字符" }, { status: 400 });
  if (!validFrameImage(imageUrl)) return NextResponse.json({ error: "请上传 2MB 以内的透明 PNG、WebP 或 GIF" }, { status: 400 });
  const id = newId();
  await db.prepare("INSERT INTO avatar_frames (id,name,css_value,image_url,created_at) VALUES (?,?,?,?,?)")
    .run(id, name, cssValue, imageUrl, new Date().toISOString());
  return NextResponse.json({ ok: true, id }, { status: 201 });
}

export async function PATCH(request: NextRequest) {
  if (!await adminUser(request)) return NextResponse.json({ error: "需要管理员权限" }, { status: 403 });
  const body = await request.json().catch(() => null) as { id?: string; enabled?: boolean } | null;
  if (!body?.id) return NextResponse.json({ error: "参数错误" }, { status: 400 });
  await db.prepare("UPDATE avatar_frames SET enabled=? WHERE id=?").run(body.enabled ? 1 : 0, body.id);
  return NextResponse.json({ ok: true });
}

export async function DELETE(request:NextRequest){
  if(!await adminUser(request))return NextResponse.json({error:"需要管理员权限"},{status:403});
  const id=request.nextUrl.searchParams.get("id")||"";
  if(id==="classic-blue")return NextResponse.json({error:"默认头像框不能删除"},{status:400});
  await db.prepare("UPDATE users SET avatar_frame_id=NULL WHERE avatar_frame_id=?").run(id);
  await db.prepare("DELETE FROM avatar_frames WHERE id=?").run(id);
  return NextResponse.json({ok:true});
}
