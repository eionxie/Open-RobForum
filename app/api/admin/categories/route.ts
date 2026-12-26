import { NextRequest,NextResponse } from "next/server";
import { adminUser,newId } from "@/lib/auth";
import { db } from "@/lib/db";

export const runtime="nodejs";

async function allowed(request:NextRequest){return await adminUser(request)}
async function list(){return await db.query(`SELECT id,slug,name,description,color,sort_order AS "sortOrder",enabled FROM categories ORDER BY sort_order,name`)}

export async function GET(request:NextRequest){
  if(!await allowed(request))return NextResponse.json({error:"无权访问"},{status:403});
  return NextResponse.json({categories:await list()});
}

export async function POST(request:NextRequest){
  const admin=await allowed(request);if(!admin)return NextResponse.json({error:"无权访问"},{status:403});
  const body=await request.json().catch(()=>null) as Record<string,unknown>|null;
  const name=String(body?.name||"").trim();const slug=String(body?.slug||name).trim().toLowerCase().replace(/[^a-z0-9-]/g,"-").replace(/-+/g,"-").slice(0,32);
  const description=String(body?.description||"").trim().slice(0,160);const color=/^#[0-9a-f]{6}$/i.test(String(body?.color))?String(body?.color):"#1d9bf0";
  if(!name||!slug)return NextResponse.json({error:"板块名称不能为空"},{status:400});
  const id=newId(),now=new Date().toISOString();
  await db.prepare("INSERT INTO categories(id,slug,name,description,color,sort_order,enabled,created_at,updated_at) VALUES (?,?,?,?,?,?,1,?,?)").run(id,slug,name,description,color,Number(body?.sortOrder)||0,now,now);
  await db.prepare("INSERT INTO admin_logs(id,admin_id,action,target_type,target_id,detail,created_at) VALUES (?,?,?,?,?,?,?)").run(newId(),admin.id,"category.create","category",id,name,now);
  return NextResponse.json({categories:await list()},{status:201});
}

export async function PATCH(request:NextRequest){
  const admin=await allowed(request);if(!admin)return NextResponse.json({error:"无权访问"},{status:403});
  const body=await request.json().catch(()=>null) as Record<string,unknown>|null;const id=String(body?.id||"");
  const current=await db.prepare("SELECT * FROM categories WHERE id=?").get(id) as Record<string,unknown>|undefined;if(!current)return NextResponse.json({error:"板块不存在"},{status:404});
  const name=String(body?.name??current.name).trim();const slug=String(body?.slug??current.slug).trim().toLowerCase().replace(/[^a-z0-9-]/g,"-");const color=/^#[0-9a-f]{6}$/i.test(String(body?.color??current.color))?String(body?.color??current.color):String(current.color);
  await db.prepare("UPDATE categories SET name=?,slug=?,description=?,color=?,sort_order=?,enabled=?,updated_at=? WHERE id=?").run(name,slug,String(body?.description??current.description).slice(0,160),color,Number(body?.sortOrder??current.sort_order),body?.enabled===undefined?Number(current.enabled):body.enabled?1:0,new Date().toISOString(),id);
  await db.prepare("INSERT INTO admin_logs(id,admin_id,action,target_type,target_id,detail,created_at) VALUES (?,?,?,?,?,?,?)").run(newId(),admin.id,"category.update","category",id,name,new Date().toISOString());
  return NextResponse.json({categories:await list()});
}

export async function DELETE(request:NextRequest){
  const admin=await allowed(request);if(!admin)return NextResponse.json({error:"无权访问"},{status:403});
  const id=request.nextUrl.searchParams.get("id")||"";await db.prepare("UPDATE posts SET category_id=NULL WHERE category_id=?").run(id);await db.prepare("DELETE FROM categories WHERE id=?").run(id);
  await db.prepare("INSERT INTO admin_logs(id,admin_id,action,target_type,target_id,created_at) VALUES (?,?,?,?,?,?)").run(newId(),admin.id,"category.delete","category",id,new Date().toISOString());
  return NextResponse.json({categories:await list()});
}
