import { randomBytes } from "node:crypto";
import { Pool, type PoolClient, type QueryResultRow } from "pg";

const buildMode = process.env.ROBFORUM_BUILD === "1";
const connectionString = process.env.DATABASE_URL;

const globalForDb = globalThis as unknown as {
  robforumPool?: Pool;
  robforumReady?: Promise<void>;
};

function createPool() {
  if (!connectionString) {
    throw new Error("DATABASE_URL 未配置。RobForum 生产环境现已使用 PostgreSQL。");
  }
  return new Pool({
    connectionString,
    max: Number(process.env.PG_POOL_MAX || 20),
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
    statement_timeout: 5_000,
    ssl: process.env.DATABASE_SSL === "true" ? { rejectUnauthorized:false } : undefined,
  });
}

function pool() {
  if (!globalForDb.robforumPool) globalForDb.robforumPool = createPool();
  return globalForDb.robforumPool;
}

export function newPostId() {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  let value = "";
  for (const byte of randomBytes(28)) value += alphabet[byte % alphabet.length];
  return value;
}

async function initialize(client:PoolClient) {
  await client.query("BEGIN");
  try {
    await client.query("SELECT pg_advisory_xact_lock(726663672)");
    await client.query(`
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        email TEXT NOT NULL UNIQUE,
        username TEXT NOT NULL,
        display_name TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        password_salt TEXT NOT NULL,
        bio TEXT NOT NULL DEFAULT '',
        role TEXT NOT NULL DEFAULT 'user',
        verified INTEGER NOT NULL DEFAULT 0,
        suspended INTEGER NOT NULL DEFAULT 0,
        avatar_url TEXT,
        cover_url TEXT,
        avatar_frame_id TEXT,
        created_at TEXT NOT NULL
      );
      CREATE UNIQUE INDEX IF NOT EXISTS idx_users_username_lower ON users(LOWER(username));
      CREATE TABLE IF NOT EXISTS sessions (
        token_hash TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        expires_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_sessions_expiry ON sessions(expires_at);

      CREATE TABLE IF NOT EXISTS categories (
        id TEXT PRIMARY KEY,
        slug TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        color TEXT NOT NULL DEFAULT '#1d9bf0',
        sort_order INTEGER NOT NULL DEFAULT 0,
        enabled INTEGER NOT NULL DEFAULT 1,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

      CREATE TABLE IF NOT EXISTS posts (
        id TEXT PRIMARY KEY,
        public_id TEXT UNIQUE CHECK(public_id IS NULL OR public_id ~ '^[A-Za-z0-9]{28}$'),
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        content TEXT NOT NULL,
        media_url TEXT,
        parent_id TEXT REFERENCES posts(id) ON DELETE CASCADE,
        category_id TEXT REFERENCES categories(id) ON DELETE SET NULL,
        reply_policy TEXT NOT NULL DEFAULT 'everyone',
        created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS likes (user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,post_id TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,created_at TEXT NOT NULL,PRIMARY KEY(user_id,post_id));
      CREATE TABLE IF NOT EXISTS reposts (user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,post_id TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,created_at TEXT NOT NULL,PRIMARY KEY(user_id,post_id));
      CREATE TABLE IF NOT EXISTS bookmarks (user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,post_id TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,created_at TEXT NOT NULL,PRIMARY KEY(user_id,post_id));
      CREATE TABLE IF NOT EXISTS follows (follower_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,following_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,created_at TEXT NOT NULL,PRIMARY KEY(follower_id,following_id),CHECK(follower_id<>following_id));
      CREATE TABLE IF NOT EXISTS user_blocks (blocker_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,blocked_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,created_at TEXT NOT NULL,PRIMARY KEY(blocker_id,blocked_id),CHECK(blocker_id<>blocked_id));
      CREATE TABLE IF NOT EXISTS user_reports (id TEXT PRIMARY KEY,reporter_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,reported_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,reason TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','reviewed','dismissed')),created_at TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS notifications (id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,actor_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,type TEXT NOT NULL CHECK(type IN ('like','reply','repost','follow')),post_id TEXT REFERENCES posts(id) ON DELETE CASCADE,is_read INTEGER NOT NULL DEFAULT 0,created_at TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS verification_requests (id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,reason TEXT NOT NULL,evidence TEXT NOT NULL DEFAULT '',status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected')),created_at TEXT NOT NULL,reviewed_at TEXT,reviewer_id TEXT REFERENCES users(id) ON DELETE SET NULL);
      CREATE TABLE IF NOT EXISTS site_settings (key TEXT PRIMARY KEY,value TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS avatar_frames (id TEXT PRIMARY KEY,name TEXT NOT NULL,css_value TEXT NOT NULL,image_url TEXT,enabled INTEGER NOT NULL DEFAULT 1,created_at TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS avatar_frame_ownership (user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,frame_id TEXT NOT NULL REFERENCES avatar_frames(id) ON DELETE CASCADE,source TEXT NOT NULL DEFAULT 'grant',granted_by TEXT REFERENCES users(id) ON DELETE SET NULL,obtained_at TEXT NOT NULL,PRIMARY KEY(user_id,frame_id));
      CREATE TABLE IF NOT EXISTS avatar_frame_codes (code TEXT PRIMARY KEY,frame_id TEXT NOT NULL REFERENCES avatar_frames(id) ON DELETE CASCADE,max_uses INTEGER NOT NULL DEFAULT 1,uses INTEGER NOT NULL DEFAULT 0,expires_at TEXT,enabled INTEGER NOT NULL DEFAULT 1,created_by TEXT REFERENCES users(id) ON DELETE SET NULL,created_at TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS avatar_frame_redemptions (code TEXT NOT NULL REFERENCES avatar_frame_codes(code) ON DELETE CASCADE,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,redeemed_at TEXT NOT NULL,PRIMARY KEY(code,user_id));
      CREATE TABLE IF NOT EXISTS conversations (id TEXT PRIMARY KEY,type TEXT NOT NULL CHECK(type IN ('direct','group','support')),name TEXT NOT NULL DEFAULT '',created_by TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,created_at TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS conversation_members (conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,joined_at TEXT NOT NULL,PRIMARY KEY(conversation_id,user_id));
      CREATE TABLE IF NOT EXISTS messages (id TEXT PRIMARY KEY,conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,sender_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,content TEXT NOT NULL DEFAULT '',attachment_url TEXT,attachment_type TEXT,attachment_name TEXT,created_at TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS ip_bans (id TEXT PRIMARY KEY,ip_cidr TEXT NOT NULL UNIQUE,reason TEXT NOT NULL DEFAULT '',expires_at TEXT,created_by TEXT REFERENCES users(id) ON DELETE SET NULL,created_at TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS user_presence (user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,last_seen_at TEXT NOT NULL,ip TEXT,route TEXT NOT NULL DEFAULT '/');
      CREATE TABLE IF NOT EXISTS analytics_events (id TEXT PRIMARY KEY,user_id TEXT REFERENCES users(id) ON DELETE SET NULL,path TEXT NOT NULL,event_type TEXT NOT NULL,ip TEXT,user_agent TEXT,created_at TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS admin_logs (id TEXT PRIMARY KEY,admin_id TEXT REFERENCES users(id) ON DELETE SET NULL,action TEXT NOT NULL,target_type TEXT NOT NULL,target_id TEXT,detail TEXT NOT NULL DEFAULT '',ip TEXT,created_at TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS announcements (id TEXT PRIMARY KEY,title TEXT NOT NULL,content TEXT NOT NULL,level TEXT NOT NULL DEFAULT 'info',enabled INTEGER NOT NULL DEFAULT 1,start_at TEXT,end_at TEXT,created_by TEXT REFERENCES users(id) ON DELETE SET NULL,created_at TEXT NOT NULL);

      ALTER TABLE users ADD COLUMN IF NOT EXISTS private_account INTEGER NOT NULL DEFAULT 0;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS last_seen_at TEXT;
      ALTER TABLE users ADD COLUMN IF NOT EXISTS last_ip TEXT;
      ALTER TABLE posts ADD COLUMN IF NOT EXISTS category_id TEXT REFERENCES categories(id) ON DELETE SET NULL;
      ALTER TABLE messages ADD COLUMN IF NOT EXISTS attachment_url TEXT;
      ALTER TABLE messages ADD COLUMN IF NOT EXISTS attachment_type TEXT;
      ALTER TABLE messages ADD COLUMN IF NOT EXISTS attachment_name TEXT;

      CREATE INDEX IF NOT EXISTS idx_posts_created ON posts(created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_posts_user ON posts(user_id,created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_posts_parent ON posts(parent_id,created_at ASC);
      CREATE INDEX IF NOT EXISTS idx_likes_post ON likes(post_id,user_id);
      CREATE INDEX IF NOT EXISTS idx_reposts_post ON reposts(post_id,user_id);
      CREATE INDEX IF NOT EXISTS idx_bookmarks_post ON bookmarks(post_id,user_id);
      CREATE INDEX IF NOT EXISTS idx_follows_following ON follows(following_id,follower_id);
      CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id,created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_user_blocks_blocked ON user_blocks(blocked_id,blocker_id);
      CREATE INDEX IF NOT EXISTS idx_user_reports_status ON user_reports(status,created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_messages_conversation ON messages(conversation_id,created_at);
      CREATE INDEX IF NOT EXISTS idx_conversation_members_user ON conversation_members(user_id,conversation_id);
      CREATE INDEX IF NOT EXISTS idx_posts_category ON posts(category_id,created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_presence_seen ON user_presence(last_seen_at DESC);
      CREATE INDEX IF NOT EXISTS idx_analytics_created ON analytics_events(created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_admin_logs_created ON admin_logs(created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_announcements_enabled ON announcements(enabled,created_at DESC);
      CREATE INDEX IF NOT EXISTS idx_frame_ownership_user ON avatar_frame_ownership(user_id,obtained_at DESC);
    `);
    await client.query("INSERT INTO site_settings(key,value) VALUES ('site_name','RobForum'),('registration_open','true'),('maintenance_mode','false'),('site_closed','false'),('read_only_mode','false'),('uploads_open','true'),('chat_open','true'),('maintenance_message','站点正在维护，请稍后再来。'),('site_notice','') ON CONFLICT(key) DO NOTHING");
    await client.query("INSERT INTO avatar_frames(id,name,css_value,enabled,created_at) VALUES ($1,$2,$3,1,$4) ON CONFLICT(id) DO NOTHING", ["classic-blue","经典蓝环","linear-gradient(135deg,#1d9bf0,#7856ff,#00ba7c)",new Date().toISOString()]);
    await client.query("INSERT INTO avatar_frame_ownership(user_id,frame_id,source,obtained_at) SELECT id,avatar_frame_id,'legacy',$1 FROM users WHERE avatar_frame_id IS NOT NULL ON CONFLICT DO NOTHING", [new Date().toISOString()]);
    const categoryNow = new Date().toISOString();
    await client.query(`INSERT INTO categories(id,slug,name,description,color,sort_order,enabled,created_at,updated_at) VALUES
      ('cat-friends','friends','交友','寻找一起玩的朋友','#f91880',10,1,$1,$1),
      ('cat-daily','daily','日常','分享 Roblox 日常','#1d9bf0',20,1,$1,$1),
      ('cat-resources','resources','资源','模型、脚本与实用资源','#00ba7c',30,1,$1,$1),
      ('cat-guides','guides','教程','经验、技巧与制作教程','#7856ff',40,1,$1,$1),
      ('cat-outfits','outfits','穿搭','角色造型与搭配灵感','#ff7a00',50,1,$1,$1)
      ON CONFLICT(id) DO NOTHING`, [categoryNow]);
    await client.query("UPDATE users SET role='admin' WHERE id=(SELECT id FROM users ORDER BY created_at LIMIT 1) AND NOT EXISTS(SELECT 1 FROM users WHERE role='admin')");
    const invalid = await client.query<{id:string}>("SELECT id FROM posts WHERE public_id IS NULL OR public_id !~ '^[A-Za-z0-9]{28}$'");
    for (const row of invalid.rows) {
      let publicId = newPostId();
      while ((await client.query("SELECT 1 FROM posts WHERE public_id=$1", [publicId])).rowCount) publicId = newPostId();
      await client.query("UPDATE posts SET public_id=$1 WHERE id=$2", [publicId,row.id]);
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  }
}

async function ready() {
  if (buildMode && !connectionString) return;
  if (!globalForDb.robforumReady) {
    globalForDb.robforumReady = (async () => {
      const client = await pool().connect();
      try { await initialize(client); } finally { client.release(); }
    })();
  }
  await globalForDb.robforumReady;
}

function postgresSql(text:string) {
  let index = 0;
  return text
    .replace(/([A-Za-z_][A-Za-z0-9_.]*)\s*=\s*\?\s+COLLATE\s+NOCASE/gi, "LOWER($1)=LOWER(?)")
    .replace(/\?/g, () => `$${++index}`);
}

type RunResult = { changes:number };

export const db = {
  prepare(text:string) {
    const statement = postgresSql(text);
    return {
      async get<T extends QueryResultRow = QueryResultRow>(...params:unknown[]):Promise<T|undefined> {
        await ready();
        return (await pool().query<T>(statement, params)).rows[0];
      },
      async all<T extends QueryResultRow = QueryResultRow>(...params:unknown[]):Promise<T[]> {
        await ready();
        return (await pool().query<T>(statement, params)).rows;
      },
      async run(...params:unknown[]):Promise<RunResult> {
        await ready();
        const result = await pool().query(statement, params);
        return { changes:result.rowCount || 0 };
      },
    };
  },
  async query<T extends QueryResultRow = QueryResultRow>(text:string, params:unknown[]=[]):Promise<T[]> {
    await ready();
    return (await pool().query<T>(text, params)).rows;
  },
};

export type PublicUser = {
  id:string; email?:string; username:string; displayName:string; bio:string; createdAt:string;
  role:"user"|"admin"; verified:boolean; suspended:boolean; avatarUrl:string|null; coverUrl:string|null;
  avatarFrameId:string|null; avatarFrame:{id:string;name:string;cssValue:string;imageUrl:string|null}|null;
  followingCount:number; followerCount:number; privateAccount:boolean;
};

export async function publicUser(row:Record<string,unknown>, includeEmail=false):Promise<PublicUser> {
  const id = String(row.id);
  const embedded = Object.prototype.hasOwnProperty.call(row,"following_count");
  const extra = embedded ? {
    frame_id:row.frame_id as string|null,frame_name:row.frame_name as string|null,css_value:row.css_value as string|null,image_url:row.image_url as string|null,
    following_count:String(row.following_count || 0),follower_count:String(row.follower_count || 0),
  } : (await db.query<{
    frame_id:string|null; frame_name:string|null; css_value:string|null; image_url:string|null;
    following_count:string; follower_count:string;
  }>(`SELECT af.id frame_id,af.name frame_name,af.css_value,af.image_url,
      (SELECT COUNT(*) FROM follows WHERE follower_id=$1)::text following_count,
      (SELECT COUNT(*) FROM follows WHERE following_id=$1)::text follower_count
    FROM (SELECT 1) seed
    LEFT JOIN avatar_frames af ON af.id=$2 AND af.enabled=1`, [id,row.avatar_frame_id || null]))[0];
  return {
    id,
    ...(includeEmail ? { email:String(row.email) } : {}),
    username:String(row.username), displayName:String(row.display_name), bio:String(row.bio ?? ""), createdAt:String(row.created_at),
    role:String(row.role ?? "user") as "user"|"admin", verified:Boolean(row.verified), suspended:Boolean(row.suspended), privateAccount:Boolean(row.private_account),
    avatarUrl:row.avatar_url ? String(row.avatar_url) : null, coverUrl:row.cover_url ? String(row.cover_url) : null,
    avatarFrameId:row.avatar_frame_id ? String(row.avatar_frame_id) : null,
    avatarFrame:extra?.frame_id ? { id:extra.frame_id, name:String(extra.frame_name), cssValue:String(extra.css_value), imageUrl:extra.image_url } : null,
    followingCount:Number(extra?.following_count || 0), followerCount:Number(extra?.follower_count || 0),
  };
}
