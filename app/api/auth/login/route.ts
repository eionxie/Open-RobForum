import { NextRequest, NextResponse } from "next/server";
import { createSession, isRequestIpBanned, verifyPassword } from "@/lib/auth";
import { db, publicUser } from "@/lib/db";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  if(await isRequestIpBanned(request))return NextResponse.json({error:"当前网络地址已被站点封禁"},{status:403});
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  const login = String(body?.login ?? "").trim();
  const password = String(body?.password ?? "");
  const row = await db.prepare("SELECT * FROM users WHERE email = ? OR username = ? COLLATE NOCASE")
    .get(login.toLowerCase(), login) as Record<string, unknown> | undefined;
  if (!row || !verifyPassword(password, String(row.password_salt), String(row.password_hash))) {
    return NextResponse.json({ error: "账号或密码错误" }, { status: 401 });
  }
  const response = NextResponse.json({ user: await publicUser(row, true) });
  await createSession(String(row.id), response);
  return response;
}
