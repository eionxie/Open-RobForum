import { NextResponse } from "next/server";
import { db } from "@/lib/db";

export const runtime = "nodejs";

export async function GET() {
  try {
    const row = await db.prepare("SELECT (SELECT COUNT(*) FROM users) AS users,(SELECT COUNT(*) FROM posts) AS posts").get() as { users:string|number; posts:string|number };
    return NextResponse.json({ ok:true, release:"2026.07.21-r4", database:"postgresql", users:Number(row.users), posts:Number(row.posts) }, {
      headers:{ "Cache-Control":"no-store", "X-RobForum-Release":"2026.07.21-r4" },
    });
  } catch {
    return NextResponse.json({ ok:false, release:"2026.07.21-r4", database:"unavailable" }, { status:503,headers:{"X-RobForum-Release":"2026.07.21-r4"} });
  }
}
