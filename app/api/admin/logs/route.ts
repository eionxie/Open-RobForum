import {NextRequest,NextResponse} from "next/server";
import {adminUser} from "@/lib/auth";
import {db} from "@/lib/db";
export const runtime="nodejs";
export async function GET(request:NextRequest){if(!await adminUser(request))return NextResponse.json({error:"无权访问"},{status:403});const logs=await db.query(`SELECT l.id,l.action,l.target_type AS "targetType",l.target_id AS "targetId",l.detail,l.ip,l.created_at AS "createdAt",u.username AS admin FROM admin_logs l LEFT JOIN users u ON u.id=l.admin_id ORDER BY l.created_at DESC LIMIT 500`);return NextResponse.json({logs})}
