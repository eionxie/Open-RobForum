import { NextRequest, NextResponse } from "next/server";
import { adminUser } from "@/lib/auth";
import { db } from "@/lib/db";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  if (!await adminUser(request)) return NextResponse.json({ error: "需要管理员权限" }, { status: 403 });
  const requests = await db.prepare(`SELECT vr.*,u.username,u.display_name
    FROM verification_requests vr JOIN users u ON u.id=vr.user_id
    ORDER BY CASE vr.status WHEN 'pending' THEN 0 ELSE 1 END,vr.created_at DESC`).all();
  return NextResponse.json({ requests });
}

export async function PATCH(request: NextRequest) {
  const admin = await adminUser(request);
  if (!admin) return NextResponse.json({ error: "需要管理员权限" }, { status: 403 });
  const body = await request.json().catch(() => null) as { id?: string; decision?: "approved" | "rejected" } | null;
  if (!body?.id || !["approved", "rejected"].includes(body.decision ?? "")) return NextResponse.json({ error: "参数错误" }, { status: 400 });
  const row = await db.prepare("SELECT user_id FROM verification_requests WHERE id=? AND status='pending'").get(body.id) as { user_id: string } | undefined;
  if (!row) return NextResponse.json({ error: "申请不存在或已处理" }, { status: 404 });
  const decision = body.decision as "approved" | "rejected";
  await db.prepare("UPDATE verification_requests SET status=?,reviewed_at=?,reviewer_id=? WHERE id=?")
    .run(decision, new Date().toISOString(), admin.id, body.id);
  if (decision === "approved") await db.prepare("UPDATE users SET verified=1 WHERE id=?").run(row.user_id);
  return NextResponse.json({ ok: true });
}
