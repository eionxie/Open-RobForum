import { NextResponse } from "next/server";
import { db } from "@/lib/db";

export const runtime="nodejs";

export async function GET(){
  const categories=await db.query(`SELECT id,slug,name,description,color,sort_order AS "sortOrder" FROM categories WHERE enabled=1 ORDER BY sort_order,name`);
  return NextResponse.json({categories},{headers:{"Cache-Control":"public, max-age=60, stale-while-revalidate=300"}});
}
