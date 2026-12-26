import { NextRequest, NextResponse } from "next/server";
import { createSession, hashPassword, isRequestIpBanned, newId } from "@/lib/auth";
import { db, publicUser } from "@/lib/db";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  if(await isRequestIpBanned(request))return NextResponse.json({error:"当前网络地址已被站点封禁"},{status:403});
  const registration = await db.prepare("SELECT value FROM site_settings WHERE key='registration_open'").get() as { value: string } | undefined;
  if (registration?.value === "false") return NextResponse.json({ error: "站点当前暂停注册" }, { status: 403 });

  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  const email = String(body?.email ?? "").trim().toLowerCase();
  const username = String(body?.username ?? "").trim();
  const displayName = String(body?.displayName ?? "").trim();
  const password = String(body?.password ?? "");
  if (!/^\S+@\S+\.\S+$/.test(email)) return NextResponse.json({ error: "请输入有效邮箱" }, { status: 400 });
  if (!/^[A-Za-z0-9_]{3,20}$/.test(username)) return NextResponse.json({ error: "用户名需为 3–20 位字母、数字或下划线" }, { status: 400 });
  if (displayName.length < 1 || displayName.length > 30) return NextResponse.json({ error: "显示名称需为 1–30 个字符" }, { status: 400 });
  if (password.length < 8 || password.length > 128) return NextResponse.json({ error: "密码至少 8 位" }, { status: 400 });
  if (await db.prepare("SELECT 1 FROM users WHERE email = ? OR username = ? COLLATE NOCASE").get(email, username)) {
    return NextResponse.json({ error: "邮箱或用户名已被使用" }, { status: 409 });
  }

  const id = newId();
  const { salt, hash } = hashPassword(password);
  const now = new Date().toISOString();
  const count = await db.prepare("SELECT COUNT(*) AS count FROM users").get() as { count: string | number };
  const role = Number(count.count) === 0 ? "admin" : "user";
  await db.prepare("INSERT INTO users (id,email,username,display_name,password_hash,password_salt,role,created_at) VALUES (?,?,?,?,?,?,?,?)")
    .run(id, email, username, displayName, hash, salt, role, now);
  await db.prepare("INSERT INTO conversation_members(conversation_id,user_id,joined_at) SELECT id,?,? FROM conversations WHERE id='robforum-global-lobby' ON CONFLICT DO NOTHING").run(id,now);
  const row = await db.prepare("SELECT * FROM users WHERE id = ?").get(id) as Record<string, unknown>;
  const response = NextResponse.json({ user: await publicUser(row, true) }, { status: 201 });
  await createSession(id, response);
  return response;
}
