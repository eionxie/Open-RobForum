import {NextRequest,NextResponse} from "next/server";
import {adminUser} from "@/lib/auth";
import {db} from "@/lib/db";

export const runtime="nodejs";
export async function POST(request:NextRequest){const admin=await adminUser(request);if(!admin)return NextResponse.json({error:"无权访问"},{status:403});const body=await request.json().catch(()=>null) as {username?:string;frameId?:string}|null;const user=await db.prepare("SELECT id FROM users WHERE username=? COLLATE NOCASE").get(String(body?.username||"").replace(/^@/,"")) as {id:string}|undefined;if(!user)return NextResponse.json({error:"用户不存在"},{status:404});if(!await db.prepare("SELECT 1 FROM avatar_frames WHERE id=?").get(String(body?.frameId||"")))return NextResponse.json({error:"头像框不存在"},{status:404});await db.prepare("INSERT INTO avatar_frame_ownership(user_id,frame_id,source,granted_by,obtained_at) VALUES (?,?,'admin',?,?) ON CONFLICT DO NOTHING").run(user.id,String(body?.frameId),admin.id,new Date().toISOString());return NextResponse.json({ok:true})}
