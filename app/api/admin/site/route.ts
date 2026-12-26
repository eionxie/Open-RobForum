import { NextRequest, NextResponse } from "next/server";
import { adminUser } from "@/lib/auth";
import { db } from "@/lib/db";

export const runtime = "nodejs";

async function settings() {
  const rows = await db.prepare("SELECT key,value FROM site_settings").all() as { key: string; value: string }[];
  return Object.fromEntries(rows.map((row) => [row.key, row.value]));
}

export async function GET(request: NextRequest) {
  if (!await adminUser(request)) return NextResponse.json({ error: "需要管理员权限" }, { status: 403 });
  return NextResponse.json({ settings: await settings() });
}

export async function PATCH(request: NextRequest) {
  if (!await adminUser(request)) return NextResponse.json({ error: "需要管理员权限" }, { status: 403 });
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  const allowed = ["site_name", "registration_open", "maintenance_mode", "site_closed", "read_only_mode", "uploads_open", "chat_open", "maintenance_message", "site_notice"];
  for (const key of allowed) {
    if (body && key in body) {
      await db.prepare("INSERT INTO site_settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value")
        .run(key, String(body[key]).slice(0, 500));
    }
  }
  return NextResponse.json({ settings: await settings() });
}
