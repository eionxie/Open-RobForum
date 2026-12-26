import { NextRequest, NextResponse } from "next/server";
import { adminUser, newId, requestIp } from "@/lib/auth";
import { db, publicUser } from "@/lib/db";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  if (!await adminUser(request)) return NextResponse.json({ error: "需要管理员权限" }, { status: 403 });
  const rows = await db.prepare(`SELECT u.*,(SELECT COUNT(*) FROM posts p WHERE p.user_id=u.id) AS post_count
    FROM users u ORDER BY created_at DESC LIMIT 200`).all() as Record<string, unknown>[];
  const users = await Promise.all(rows.map(async (row) => ({ ...await publicUser(row, true), postCount: Number(row.post_count),lastIp:row.last_ip?String(row.last_ip):null,lastSeenAt:row.last_seen_at?String(row.last_seen_at):null })));
  return NextResponse.json({ users });
}

export async function PATCH(request: NextRequest) {
  const admin = await adminUser(request);
  if (!admin) return NextResponse.json({ error: "需要管理员权限" }, { status: 403 });
  const body = await request.json().catch(() => null) as { userId?: string; action?: string } | null;
  if (!body?.userId || !body.action) return NextResponse.json({ error: "参数错误" }, { status: 400 });
  if (body.userId === admin.id && ["suspend", "demote"].includes(body.action)) {
    return NextResponse.json({ error: "不能对当前管理员执行此操作" }, { status: 400 });
  }
  const actions: Record<string, [string, unknown]> = {
    verify: ["verified", 1], unverify: ["verified", 0], suspend: ["suspended", 1], unsuspend: ["suspended", 0],
    promote: ["role", "admin"], demote: ["role", "user"],
  };
  const update = actions[body.action];
  if (!update) return NextResponse.json({ error: "无效操作" }, { status: 400 });
  const [column, value] = update;
  await db.prepare(`UPDATE users SET ${column}=? WHERE id=?`).run(value, body.userId);
  await db.prepare("INSERT INTO admin_logs(id,admin_id,action,target_type,target_id,detail,ip,created_at) VALUES (?,?,?,?,?,?,?,?)").run(newId(),admin.id,`user.${body.action}`,"user",body.userId,String(value),requestIp(request),new Date().toISOString());
  return NextResponse.json({ ok: true });
}
