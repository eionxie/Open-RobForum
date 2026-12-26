import {NextRequest,NextResponse} from "next/server";
import {currentUser} from "@/lib/auth";
import {db} from "@/lib/db";

export const runtime="nodejs";

export async function POST(request:NextRequest){
  const user=await currentUser(request);if(!user)return NextResponse.json({error:"请先登录"},{status:401});
  const body=await request.json().catch(()=>null) as {code?:string}|null;const code=String(body?.code||"").trim().toUpperCase();
  const item=await db.prepare("SELECT code,frame_id,max_uses,uses,expires_at,enabled FROM avatar_frame_codes WHERE code=?").get(code) as {code:string;frame_id:string;max_uses:number;uses:number;expires_at:string|null;enabled:number}|undefined;
  if(!item||!item.enabled)return NextResponse.json({error:"兑换码无效"},{status:404});
  if(item.expires_at&&new Date(item.expires_at).getTime()<Date.now())return NextResponse.json({error:"兑换码已过期"},{status:410});
  if(item.uses>=item.max_uses)return NextResponse.json({error:"兑换码使用次数已耗尽"},{status:409});
  if(await db.prepare("SELECT 1 FROM avatar_frame_redemptions WHERE code=? AND user_id=?").get(code,user.id))return NextResponse.json({error:"你已经使用过这个兑换码"},{status:409});
  const now=new Date().toISOString();
  await db.prepare("INSERT INTO avatar_frame_redemptions(code,user_id,redeemed_at) VALUES (?,?,?)").run(code,user.id,now);
  await db.prepare("INSERT INTO avatar_frame_ownership(user_id,frame_id,source,obtained_at) VALUES (?,?,'code',?) ON CONFLICT DO NOTHING").run(user.id,item.frame_id,now);
  await db.prepare("UPDATE avatar_frame_codes SET uses=uses+1 WHERE code=?").run(code);
  const frame=await db.prepare('SELECT id,name,css_value AS "cssValue",image_url AS "imageUrl" FROM avatar_frames WHERE id=?').get(item.frame_id);
  return NextResponse.json({ok:true,frame});
}
