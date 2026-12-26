import { NextRequest,NextResponse } from "next/server";
import { db } from "@/lib/db";
import { currentUser } from "@/lib/auth";

export const runtime = "nodejs";

export async function GET(request:NextRequest) {
  const user=await currentUser(request);
  if(!user)return NextResponse.json({frames:[]});
  const frames = await db.prepare(`SELECT af.id,af.name,af.css_value AS "cssValue",af.image_url AS "imageUrl",
    EXISTS(SELECT 1 FROM avatar_frame_ownership own WHERE own.frame_id=af.id AND own.user_id=?) AS owned
    FROM avatar_frames af WHERE af.enabled=1 AND (af.id='classic-blue' OR EXISTS(SELECT 1 FROM avatar_frame_ownership own WHERE own.frame_id=af.id AND own.user_id=?)) ORDER BY af.created_at`).all(user.id,user.id);
  return NextResponse.json({ frames }, { headers: { "Cache-Control": "private, no-store" } });
}
