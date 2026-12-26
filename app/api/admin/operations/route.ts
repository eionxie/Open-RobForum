import {NextRequest,NextResponse} from "next/server";
import {adminUser,newId} from "@/lib/auth";
import {db} from "@/lib/db";
import {adminFeatures} from "@/lib/admin-features";

export const runtime="nodejs";
async function state(){const rows=await db.query<{key:string;value:string}>("SELECT key,value FROM site_settings WHERE key LIKE 'feature.%'");const values=Object.fromEntries(rows.map(row=>[row.key.slice(8),row.value!=="false"]));return adminFeatures.map(item=>({...item,enabled:values[item.key]??true}))}
export async function GET(request:NextRequest){if(!await adminUser(request))return NextResponse.json({error:"无权访问"},{status:403});return NextResponse.json({features:await state(),count:adminFeatures.length})}
export async function PATCH(request:NextRequest){const admin=await adminUser(request);if(!admin)return NextResponse.json({error:"无权访问"},{status:403});const body=await request.json().catch(()=>null) as {key?:string;enabled?:boolean}|null;const item=adminFeatures.find(feature=>feature.key===body?.key);if(!item)return NextResponse.json({error:"功能不存在"},{status:404});await db.prepare("INSERT INTO site_settings(key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(`feature.${item.key}`,body?.enabled?"true":"false");await db.prepare("INSERT INTO admin_logs(id,admin_id,action,target_type,target_id,detail,created_at) VALUES (?,?,?,?,?,?,?)").run(newId(),admin.id,"feature.toggle","feature",item.key,body?.enabled?"enabled":"disabled",new Date().toISOString());return NextResponse.json({features:await state(),count:adminFeatures.length})}
