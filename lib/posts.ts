import { db } from "./db";
import { withBase } from "./paths";

export type FeedPost = {
  id: string;
  postId: string;
  content: string;
  mediaUrl: string | null;
  parentId: string | null;
  category: { id:string; slug:string; name:string; color:string } | null;
  replyTo: { id:string; username:string; displayName:string } | null;
  replyPolicy: "everyone" | "following" | "mentioned";
  createdAt: string;
  author: { id: string; username: string; displayName: string; verified: boolean; avatarUrl: string | null; avatarFrame: { id:string; name:string; cssValue:string; imageUrl:string|null } | null };
  counts: { replies: number; likes: number; reposts: number };
  viewer: { liked: boolean; reposted: boolean; bookmarked: boolean };
};

export async function selectPosts(viewerId: string | null, options: { q?: string; author?: string; bookmarks?: boolean; parentId?: string | null; category?: string; profileTab?: "posts"|"replies"|"media"|"likes"; before?: string; since?: string; limit?: number } = {}) {
  const conditions: string[] = [];
  const params: (string | number | bigint | null | Uint8Array)[] = [viewerId ?? "", viewerId ?? "", viewerId ?? ""];
  if (options.q) {
    conditions.push("(p.content LIKE ? OR u.username LIKE ? OR u.display_name LIKE ?)");
    const q = `%${options.q}%`;
    params.push(q, q, q);
  }
  if (options.author && options.profileTab === "likes") { conditions.push("EXISTS(SELECT 1 FROM likes pl JOIN users pu ON pu.id=pl.user_id WHERE pl.post_id=p.id AND pu.username=? COLLATE NOCASE)"); params.push(options.author); }
  else if (options.author) { conditions.push("u.username = ? COLLATE NOCASE"); params.push(options.author); }
  if (options.bookmarks) { conditions.push("EXISTS (SELECT 1 FROM bookmarks bx WHERE bx.post_id = p.id AND bx.user_id = ?)"); params.push(viewerId ?? ""); }
  if (options.parentId) { conditions.push("p.parent_id = ?"); params.push(options.parentId); }
  else if (options.profileTab === "replies") conditions.push("p.parent_id IS NOT NULL");
  else conditions.push("p.parent_id IS NULL");
  if (options.profileTab === "media") conditions.push("p.media_url IS NOT NULL");
  if (options.category) { conditions.push("c.slug = ?"); params.push(options.category); }
  if (options.before) { conditions.push("p.created_at < ?"); params.push(options.before); }
  if (options.since) { conditions.push("p.created_at > ?"); params.push(options.since); }
  if (viewerId) {
    conditions.push("NOT EXISTS(SELECT 1 FROM user_blocks ub WHERE (ub.blocker_id=? AND ub.blocked_id=p.user_id) OR (ub.blocker_id=p.user_id AND ub.blocked_id=?))");
    params.push(viewerId, viewerId);
    conditions.push("(u.private_account=0 OR u.id=? OR EXISTS(SELECT 1 FROM follows pf WHERE pf.follower_id=? AND pf.following_id=u.id))");
    params.push(viewerId, viewerId);
  } else {
    conditions.push("u.private_account=0");
  }
  const limit = Math.max(1, Math.min(options.limit ?? 25, 50));
  params.push(limit);

  const rows = await db.prepare(`
    SELECT p.id,p.public_id,p.user_id,p.content,p.parent_id,p.reply_policy,p.created_at,CASE WHEN p.media_url IS NOT NULL THEN 1 ELSE 0 END has_media, u.username, u.display_name, u.verified, u.avatar_url, u.avatar_frame_id, af.name avatar_frame_name, af.css_value avatar_frame_css, af.image_url avatar_frame_image,
      c.id category_id,c.slug category_slug,c.name category_name,c.color category_color,pu.id parent_user_id,pu.username parent_username,pu.display_name parent_display_name,
      (SELECT COUNT(*) FROM posts r WHERE r.parent_id = p.id) AS reply_count,
      (SELECT COUNT(*) FROM likes l WHERE l.post_id = p.id) AS like_count,
      (SELECT COUNT(*) FROM reposts rp WHERE rp.post_id = p.id) AS repost_count,
      EXISTS(SELECT 1 FROM likes vl WHERE vl.post_id = p.id AND vl.user_id = ?) AS viewer_liked,
      EXISTS(SELECT 1 FROM reposts vr WHERE vr.post_id = p.id AND vr.user_id = ?) AS viewer_reposted,
      EXISTS(SELECT 1 FROM bookmarks vb WHERE vb.post_id = p.id AND vb.user_id = ?) AS viewer_bookmarked
    FROM posts p JOIN users u ON u.id = p.user_id LEFT JOIN avatar_frames af ON af.id=u.avatar_frame_id AND af.enabled=1
    LEFT JOIN categories c ON c.id=p.category_id LEFT JOIN posts pp ON pp.id=p.parent_id LEFT JOIN users pu ON pu.id=pp.user_id
    WHERE ${conditions.join(" AND ")}
    ORDER BY p.created_at DESC LIMIT ?
  `).all(...params) as Record<string, unknown>[];
  return rows.map(mapPost);
}

export async function getPost(postId: string, viewerId: string | null) {
  const row = await db.prepare(`
    SELECT p.id,p.public_id,p.user_id,p.content,p.parent_id,p.reply_policy,p.created_at,CASE WHEN p.media_url IS NOT NULL THEN 1 ELSE 0 END has_media, u.username, u.display_name, u.verified, u.avatar_url, u.avatar_frame_id, af.name avatar_frame_name, af.css_value avatar_frame_css, af.image_url avatar_frame_image,
      c.id category_id,c.slug category_slug,c.name category_name,c.color category_color,pu.id parent_user_id,pu.username parent_username,pu.display_name parent_display_name,
      (SELECT COUNT(*) FROM posts r WHERE r.parent_id = p.id) AS reply_count,
      (SELECT COUNT(*) FROM likes l WHERE l.post_id = p.id) AS like_count,
      (SELECT COUNT(*) FROM reposts rp WHERE rp.post_id = p.id) AS repost_count,
      EXISTS(SELECT 1 FROM likes vl WHERE vl.post_id = p.id AND vl.user_id = ?) AS viewer_liked,
      EXISTS(SELECT 1 FROM reposts vr WHERE vr.post_id = p.id AND vr.user_id = ?) AS viewer_reposted,
      EXISTS(SELECT 1 FROM bookmarks vb WHERE vb.post_id = p.id AND vb.user_id = ?) AS viewer_bookmarked
    FROM posts p JOIN users u ON u.id = p.user_id LEFT JOIN avatar_frames af ON af.id=u.avatar_frame_id AND af.enabled=1 LEFT JOIN categories c ON c.id=p.category_id LEFT JOIN posts pp ON pp.id=p.parent_id LEFT JOIN users pu ON pu.id=pp.user_id WHERE p.id = ? AND (u.private_account=0 OR u.id=? OR EXISTS(SELECT 1 FROM follows pf WHERE pf.follower_id=? AND pf.following_id=u.id))
  `).get(viewerId ?? "", viewerId ?? "", viewerId ?? "", postId, viewerId??"", viewerId??"") as Record<string, unknown> | undefined;
  return row ? mapPost(row) : null;
}

export async function getPostByPublicId(publicId: string, viewerId: string | null) {
  const row = await db.prepare(`
    SELECT p.id,p.public_id,p.user_id,p.content,p.parent_id,p.reply_policy,p.created_at,CASE WHEN p.media_url IS NOT NULL THEN 1 ELSE 0 END has_media, u.username, u.display_name, u.verified, u.avatar_url, u.avatar_frame_id, af.name avatar_frame_name, af.css_value avatar_frame_css, af.image_url avatar_frame_image,
      c.id category_id,c.slug category_slug,c.name category_name,c.color category_color,pu.id parent_user_id,pu.username parent_username,pu.display_name parent_display_name,
      (SELECT COUNT(*) FROM posts r WHERE r.parent_id = p.id) AS reply_count,
      (SELECT COUNT(*) FROM likes l WHERE l.post_id = p.id) AS like_count,
      (SELECT COUNT(*) FROM reposts rp WHERE rp.post_id = p.id) AS repost_count,
      EXISTS(SELECT 1 FROM likes vl WHERE vl.post_id = p.id AND vl.user_id = ?) AS viewer_liked,
      EXISTS(SELECT 1 FROM reposts vr WHERE vr.post_id = p.id AND vr.user_id = ?) AS viewer_reposted,
      EXISTS(SELECT 1 FROM bookmarks vb WHERE vb.post_id = p.id AND vb.user_id = ?) AS viewer_bookmarked
    FROM posts p JOIN users u ON u.id = p.user_id LEFT JOIN avatar_frames af ON af.id=u.avatar_frame_id AND af.enabled=1 LEFT JOIN categories c ON c.id=p.category_id LEFT JOIN posts pp ON pp.id=p.parent_id LEFT JOIN users pu ON pu.id=pp.user_id WHERE p.public_id = ? AND (u.private_account=0 OR u.id=? OR EXISTS(SELECT 1 FROM follows pf WHERE pf.follower_id=? AND pf.following_id=u.id))
  `).get(viewerId ?? "", viewerId ?? "", viewerId ?? "", publicId, viewerId??"", viewerId??"") as Record<string, unknown> | undefined;
  return row ? mapPost(row) : null;
}

export async function getThreadReplies(rootId:string, viewerId:string|null) {
  const rows = await db.query<Record<string,unknown>>(`
    WITH RECURSIVE thread AS (
      SELECT * FROM posts WHERE parent_id=$4
      UNION ALL
      SELECT child.* FROM posts child JOIN thread parent ON child.parent_id=parent.id
    )
    SELECT p.id,p.public_id,p.user_id,p.content,p.parent_id,p.reply_policy,p.created_at,
      CASE WHEN p.media_url IS NOT NULL THEN 1 ELSE 0 END has_media,
      u.username,u.display_name,u.verified,u.avatar_url,u.avatar_frame_id,
      af.name avatar_frame_name,af.css_value avatar_frame_css,af.image_url avatar_frame_image,
      c.id category_id,c.slug category_slug,c.name category_name,c.color category_color,
      pu.id parent_user_id,pu.username parent_username,pu.display_name parent_display_name,
      (SELECT COUNT(*) FROM posts r WHERE r.parent_id=p.id) reply_count,
      (SELECT COUNT(*) FROM likes l WHERE l.post_id=p.id) like_count,
      (SELECT COUNT(*) FROM reposts rp WHERE rp.post_id=p.id) repost_count,
      EXISTS(SELECT 1 FROM likes vl WHERE vl.post_id=p.id AND vl.user_id=$1) viewer_liked,
      EXISTS(SELECT 1 FROM reposts vr WHERE vr.post_id=p.id AND vr.user_id=$2) viewer_reposted,
      EXISTS(SELECT 1 FROM bookmarks vb WHERE vb.post_id=p.id AND vb.user_id=$3) viewer_bookmarked
    FROM thread p JOIN users u ON u.id=p.user_id
    LEFT JOIN avatar_frames af ON af.id=u.avatar_frame_id AND af.enabled=1
    LEFT JOIN categories c ON c.id=p.category_id
    LEFT JOIN posts pp ON pp.id=p.parent_id LEFT JOIN users pu ON pu.id=pp.user_id
    ORDER BY p.created_at ASC LIMIT 500
  `,[viewerId??"",viewerId??"",viewerId??"",rootId]);
  return rows.map(mapPost);
}

function mapPost(row: Record<string, unknown>): FeedPost {
  return {
    id: String(row.id), postId: String(row.public_id), content: String(row.content), mediaUrl: row.has_media ? withBase(`/api/posts/${String(row.id)}/media`) : null,
    parentId: row.parent_id ? String(row.parent_id) : null, replyPolicy: (String(row.reply_policy || "everyone") as FeedPost["replyPolicy"]), createdAt: String(row.created_at),
    category: row.category_id ? {id:String(row.category_id),slug:String(row.category_slug),name:String(row.category_name),color:String(row.category_color)} : null,
    replyTo: row.parent_user_id ? {id:String(row.parent_user_id),username:String(row.parent_username),displayName:String(row.parent_display_name)} : null,
    author: { id: String(row.user_id), username: String(row.username), displayName: String(row.display_name), verified: Boolean(row.verified), avatarUrl: row.avatar_url ? String(row.avatar_url) : null, avatarFrame: row.avatar_frame_id && row.avatar_frame_css ? {id:String(row.avatar_frame_id),name:String(row.avatar_frame_name),cssValue:String(row.avatar_frame_css),imageUrl:row.avatar_frame_image?String(row.avatar_frame_image):null} : null },
    counts: { replies: Number(row.reply_count), likes: Number(row.like_count), reposts: Number(row.repost_count) },
    viewer: { liked: Boolean(row.viewer_liked), reposted: Boolean(row.viewer_reposted), bookmarked: Boolean(row.viewer_bookmarked) },
  };
}
