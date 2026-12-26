import { NextResponse } from "next/server";
import { db } from "@/lib/db";

export const runtime = "nodejs";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const row = await db.prepare("SELECT media_url FROM posts WHERE id=?").get(id) as { media_url: string | null } | undefined;
  if (!row?.media_url) return NextResponse.json({ error: "图片不存在" }, { status: 404 });
  const match = /^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/.exec(row.media_url);
  if (!match) return NextResponse.json({ error: "图片格式无效" }, { status: 415 });
  return new Response(Buffer.from(match[2], "base64"), { headers: {
    "Content-Type": match[1], "Cache-Control": "public, max-age=31536000, immutable", "X-Content-Type-Options": "nosniff",
  } });
}
