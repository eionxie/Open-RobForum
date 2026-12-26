import { NextRequest, NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  return NextResponse.json({ user: await currentUser(request) }, {
    headers: { "Cache-Control": "private, no-store" },
  });
}
