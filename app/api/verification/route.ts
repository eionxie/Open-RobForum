import { NextRequest, NextResponse } from "next/server";
import { currentUser, newId } from "@/lib/auth";
import { db } from "@/lib/db";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const user = await currentUser(request);
  if (!user) return NextResponse.json({ error: "请先登录" }, { status: 401 });
  const application = await db.prepare("SELECT * FROM verification_requests WHERE user_id=? ORDER BY created_at DESC LIMIT 1").get(user.id) ?? null;
  return NextResponse.json({ verified: user.verified, application });
}

export async function POST(request: NextRequest) {
  const user = await currentUser(request);
  if (!user) return NextResponse.json({ error: "请先登录" }, { status: 401 });
  if (user.verified) return NextResponse.json({ error: "账号已经通过认证" }, { status: 409 });
  if (await db.prepare("SELECT 1 FROM verification_requests WHERE user_id=? AND status='pending'").get(user.id)) {
    return NextResponse.json({ error: "已有申请正在审核" }, { status: 409 });
  }
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  const reason = String(body?.reason ?? "").trim();
  const evidence = String(body?.evidence ?? "").trim();
  if (reason.length < 20 || reason.length > 500) return NextResponse.json({ error: "申请理由需为 20–500 个字符" }, { status: 400 });
  if (evidence.length > 500) return NextResponse.json({ error: "证明材料不能超过 500 字符" }, { status: 400 });
  const id = newId();
  await db.prepare("INSERT INTO verification_requests (id,user_id,reason,evidence,created_at) VALUES (?,?,?,?,?)")
    .run(id, user.id, reason, evidence, new Date().toISOString());
  const application = await db.prepare("SELECT * FROM verification_requests WHERE id=?").get(id);
  return NextResponse.json({ application }, { status: 201 });
}
