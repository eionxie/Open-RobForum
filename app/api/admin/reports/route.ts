import { NextRequest, NextResponse } from "next/server";
import { adminUser } from "@/lib/auth";
import { db } from "@/lib/db";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  if (!await adminUser(request)) return NextResponse.json({ error: "需要管理员权限" }, { status: 403 });
  const reports = await db.prepare(`SELECT r.id,r.reason,r.status,r.created_at AS "createdAt",
    reporter.username AS "reporterUsername",reporter.display_name AS "reporterName",
    target.id AS "reportedUserId",target.username AS "reportedUsername",target.display_name AS "reportedName"
    FROM user_reports r JOIN users reporter ON reporter.id=r.reporter_id JOIN users target ON target.id=r.reported_user_id
    ORDER BY CASE r.status WHEN 'pending' THEN 0 ELSE 1 END,r.created_at DESC LIMIT 300`).all();
  return NextResponse.json({ reports });
}

export async function PATCH(request: NextRequest) {
  if (!await adminUser(request)) return NextResponse.json({ error: "需要管理员权限" }, { status: 403 });
  const body = await request.json().catch(() => null) as { id?: string; status?: string } | null;
  const status = String(body?.status || "");
  if (!body?.id || !["reviewed", "dismissed"].includes(status)) return NextResponse.json({ error: "参数错误" }, { status: 400 });
  await db.prepare("UPDATE user_reports SET status=? WHERE id=?").run(status, body.id);
  return NextResponse.json({ ok: true });
}
