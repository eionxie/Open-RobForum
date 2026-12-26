import { existsSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import pg from "pg";

const sqlitePath = process.env.SQLITE_PATH || "/www/robforum-data/robforum.db";
const connectionString = process.env.DATABASE_URL;
if (!connectionString) throw new Error("缺少 DATABASE_URL");
if (!existsSync(sqlitePath)) throw new Error(`找不到 SQLite 数据库：${sqlitePath}`);

const source = new DatabaseSync(sqlitePath, { readOnly:true });
const pool = new pg.Pool({ connectionString, ssl:process.env.DATABASE_SSL === "true" ? { rejectUnauthorized:false } : undefined });
const client = await pool.connect();
const tables = ["users","sessions","posts","likes","reposts","bookmarks","follows","user_blocks","user_reports","notifications","verification_requests","site_settings","avatar_frames","conversations","conversation_members","messages"];

const schema = `
CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY,email TEXT NOT NULL UNIQUE,username TEXT NOT NULL,display_name TEXT NOT NULL,password_hash TEXT NOT NULL,password_salt TEXT NOT NULL,bio TEXT NOT NULL DEFAULT '',role TEXT NOT NULL DEFAULT 'user',verified INTEGER NOT NULL DEFAULT 0,suspended INTEGER NOT NULL DEFAULT 0,avatar_url TEXT,cover_url TEXT,avatar_frame_id TEXT,created_at TEXT NOT NULL);
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_username_lower ON users(LOWER(username));
CREATE TABLE IF NOT EXISTS sessions(token_hash TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,expires_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS posts(id TEXT PRIMARY KEY,public_id TEXT UNIQUE,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,content TEXT NOT NULL,media_url TEXT,parent_id TEXT REFERENCES posts(id) ON DELETE CASCADE,reply_policy TEXT NOT NULL DEFAULT 'everyone',created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS likes(user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,post_id TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,created_at TEXT NOT NULL,PRIMARY KEY(user_id,post_id));
CREATE TABLE IF NOT EXISTS reposts(user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,post_id TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,created_at TEXT NOT NULL,PRIMARY KEY(user_id,post_id));
CREATE TABLE IF NOT EXISTS bookmarks(user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,post_id TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,created_at TEXT NOT NULL,PRIMARY KEY(user_id,post_id));
CREATE TABLE IF NOT EXISTS follows(follower_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,following_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,created_at TEXT NOT NULL,PRIMARY KEY(follower_id,following_id));
CREATE TABLE IF NOT EXISTS user_blocks(blocker_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,blocked_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,created_at TEXT NOT NULL,PRIMARY KEY(blocker_id,blocked_id));
CREATE TABLE IF NOT EXISTS user_reports(id TEXT PRIMARY KEY,reporter_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,reported_user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,reason TEXT NOT NULL,status TEXT NOT NULL DEFAULT 'pending',created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS notifications(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,actor_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,type TEXT NOT NULL,post_id TEXT REFERENCES posts(id) ON DELETE CASCADE,is_read INTEGER NOT NULL DEFAULT 0,created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS verification_requests(id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,reason TEXT NOT NULL,evidence TEXT NOT NULL DEFAULT '',status TEXT NOT NULL DEFAULT 'pending',created_at TEXT NOT NULL,reviewed_at TEXT,reviewer_id TEXT REFERENCES users(id) ON DELETE SET NULL);
CREATE TABLE IF NOT EXISTS site_settings(key TEXT PRIMARY KEY,value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS avatar_frames(id TEXT PRIMARY KEY,name TEXT NOT NULL,css_value TEXT NOT NULL,image_url TEXT,enabled INTEGER NOT NULL DEFAULT 1,created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS conversations(id TEXT PRIMARY KEY,type TEXT NOT NULL,name TEXT NOT NULL DEFAULT '',created_by TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS conversation_members(conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,joined_at TEXT NOT NULL,PRIMARY KEY(conversation_id,user_id));
CREATE TABLE IF NOT EXISTS messages(id TEXT PRIMARY KEY,conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,sender_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,content TEXT NOT NULL,created_at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS idx_posts_created ON posts(created_at DESC);CREATE INDEX IF NOT EXISTS idx_posts_user ON posts(user_id,created_at DESC);CREATE INDEX IF NOT EXISTS idx_posts_parent ON posts(parent_id,created_at);CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id,created_at DESC);CREATE INDEX IF NOT EXISTS idx_messages_conversation ON messages(conversation_id,created_at);CREATE INDEX IF NOT EXISTS idx_conversation_members_user ON conversation_members(user_id,conversation_id);
`;

try {
  const integrity = source.prepare("PRAGMA integrity_check").get();
  if (integrity.integrity_check !== "ok") throw new Error(`SQLite 完整性检查失败：${JSON.stringify(integrity)}`);
  await client.query("BEGIN");
  await client.query(schema);
  for (const table of tables) {
    const exists = source.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(table);
    if (!exists) { console.log(`${table}: source table missing, skipped`); continue; }
    const rows = source.prepare(`SELECT * FROM "${table}"`).all();
    const target = await client.query("SELECT column_name FROM information_schema.columns WHERE table_schema='public' AND table_name=$1 ORDER BY ordinal_position", [table]);
    const allowed = new Set(target.rows.map(row => row.column_name));
    let inserted = 0;
    for (const row of rows) {
      const columns = Object.keys(row).filter(column => allowed.has(column));
      if (!columns.length) continue;
      const quoted = columns.map(column => `"${column}"`).join(",");
      const values = columns.map((_, index) => `$${index + 1}`).join(",");
      const result = await client.query(`INSERT INTO "${table}" (${quoted}) VALUES (${values}) ON CONFLICT DO NOTHING`, columns.map(column => row[column]));
      inserted += result.rowCount || 0;
    }
    const total = await client.query(`SELECT COUNT(*)::int AS count FROM "${table}"`);
    console.log(`${table}: SQLite=${rows.length}, inserted=${inserted}, PostgreSQL=${total.rows[0].count}`);
  }
  await client.query("COMMIT");
  console.log("MIGRATION_OK: SQLite 原库未修改，PostgreSQL 事务迁移完成。");
} catch (error) {
  await client.query("ROLLBACK").catch(() => {});
  throw error;
} finally {
  source.close(); client.release(); await pool.end();
}
