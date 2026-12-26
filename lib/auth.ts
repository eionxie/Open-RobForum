import { createHash, randomBytes, randomUUID, scryptSync, timingSafeEqual } from "node:crypto";
import type { NextRequest, NextResponse } from "next/server";
import { db, publicUser, type PublicUser } from "./db";

const COOKIE_NAME = process.env.ROBFORUM_COOKIE_NAME || "robforum_session";
const COOKIE_PATH = (process.env.NEXT_PUBLIC_BASE_PATH || "").replace(/\/$/, "") || "/";
const THIRTY_DAYS = 30 * 24 * 60 * 60 * 1000;

function tokenHash(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export function hashPassword(password: string, salt = randomBytes(16).toString("hex")) {
  return { salt, hash: scryptSync(password, salt, 64).toString("hex") };
}

export function verifyPassword(password: string, salt: string, storedHash: string) {
  const candidate = scryptSync(password, salt, 64);
  const stored = Buffer.from(storedHash, "hex");
  return stored.length === candidate.length && timingSafeEqual(stored, candidate);
}

export async function createSession(userId: string, response: NextResponse) {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + THIRTY_DAYS);
  await db.prepare("INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)").run(tokenHash(token), userId, expiresAt.toISOString());
  response.cookies.set(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    // HTTP-only deployments (for example an IP behind BaoTa before HTTPS is enabled)
    // must not receive a Secure cookie or the browser silently discards the session.
    secure: process.env.ROBFORUM_COOKIE_SECURE === "true",
    expires: expiresAt,
    path: COOKIE_PATH,
  });
}

export async function destroySession(request: NextRequest, response: NextResponse) {
  const token = request.cookies.get(COOKIE_NAME)?.value;
  if (token) await db.prepare("DELETE FROM sessions WHERE token_hash = ?").run(tokenHash(token));
  response.cookies.set(COOKIE_NAME, "", { httpOnly: true, expires: new Date(0), path: COOKIE_PATH });
}

export async function currentUser(request: NextRequest): Promise<PublicUser | null> {
  const token = request.cookies.get(COOKIE_NAME)?.value;
  if (!token) return null;
  const row = await db.prepare(`
    SELECT u.*,af.id AS frame_id,af.name AS frame_name,af.css_value,af.image_url,
      (SELECT COUNT(*) FROM follows WHERE follower_id=u.id)::text AS following_count,
      (SELECT COUNT(*) FROM follows WHERE following_id=u.id)::text AS follower_count
    FROM sessions s JOIN users u ON u.id = s.user_id
    LEFT JOIN avatar_frames af ON af.id=u.avatar_frame_id AND af.enabled=1
    WHERE s.token_hash = ? AND s.expires_at > ? AND u.suspended = 0
  `).get(tokenHash(token), new Date().toISOString()) as Record<string, unknown> | undefined;
  if(!row)return null;
  const user=await publicUser(row,true);
  if(user.role!=="admin"&&await isRequestIpBanned(request))return null;
  return user;
}

export async function cleanExpiredSessions() {
  await db.prepare("DELETE FROM sessions WHERE expires_at <= ?").run(new Date().toISOString());
}

export function newId() {
  return randomUUID();
}

export async function adminUser(request: NextRequest) {
  const user = await currentUser(request);
  return user?.role === "admin" ? user : null;
}

export function requestIp(request:NextRequest){return (request.headers.get("cf-connecting-ip")||request.headers.get("x-forwarded-for")?.split(",")[0]||request.headers.get("x-real-ip")||"").trim().slice(0,64)}

export async function isRequestIpBanned(request:NextRequest){
  const ip=requestIp(request);if(!ip)return false;
  try{return Boolean(await db.prepare("SELECT 1 FROM ip_bans WHERE ?::inet <<= ip_cidr::cidr AND (expires_at IS NULL OR expires_at::timestamptz>NOW()) LIMIT 1").get(ip))}catch{return false}
}
