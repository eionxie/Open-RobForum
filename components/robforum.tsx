"use client";

import {
  BadgeCheck, Ban, Bell, Bookmark, CalendarDays, ChevronLeft, CircleEllipsis, Feather, Flag, Heart,
  Home, Image as ImageIcon, LogOut, Mail, Menu, MessageCircle, MoreHorizontal,
  AtSign, Globe2, Moon, Palette, Repeat2, Search, Settings, ShieldCheck, Smile, Sun, Trash2, User, UserCheck, UserRoundPlus, X,
} from "lucide-react";
import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { MessagesPanel } from "./messages-panel";
import { MentionText } from "./mention-text";
import { withBase } from "@/lib/paths";

type Frame = { id:string; name:string; cssValue:string; imageUrl:string|null };
type Category={id:string;slug:string;name:string;description:string;color:string;sortOrder:number};
type Viewer = { id: string; email?: string; username: string; displayName: string; bio: string; createdAt: string; role: "user" | "admin"; verified: boolean; suspended: boolean; privateAccount:boolean; avatarUrl:string|null; coverUrl:string|null; avatarFrameId:string|null; avatarFrame:Frame|null; followingCount:number; followerCount:number };
type Post = {
  id: string; postId: string; content: string; mediaUrl: string | null; parentId: string | null; replyPolicy:"everyone"|"following"|"mentioned"; createdAt: string;category:Category|null;replyTo:{id:string;username:string;displayName:string}|null;
  author: { id: string; username: string; displayName: string; verified: boolean; avatarUrl:string|null; avatarFrame:Frame|null };
  counts: { replies: number; likes: number; reposts: number };
  viewer: { liked: boolean; reposted: boolean; bookmarked: boolean };
};
type Notice = { id: string; type: "like" | "reply" | "repost" | "follow"; post_id: string | null; username: string; display_name: string; created_at: string; is_read: number };
type Relationship = { following:boolean; followsYou:boolean; friends:boolean; blocked:boolean; blockedBy:boolean };
type ProfileResult = { profile:Viewer; relationship:Relationship; isSelf:boolean };
type View = "home" | "explore" | "notifications" | "messages" | "bookmarks" | "profile" | "settings";

const nav = [
  { id: "home" as View, label: "主页", icon: Home },
  { id: "explore" as View, label: "探索", icon: Search },
  { id: "notifications" as View, label: "通知", icon: Bell },
  { id: "messages" as View, label: "交流", icon: Mail },
  { id: "bookmarks" as View, label: "书签", icon: Bookmark },
  { id: "profile" as View, label: "个人资料", icon: User },
  { id: "settings" as View, label: "设置", icon: Settings },
];

async function api<T>(url: string, options?: RequestInit): Promise<T> {
  const response = await fetch(withBase(url), { ...options, cache:"no-store", credentials:"include", headers: { "Content-Type": "application/json", ...options?.headers } });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error || "请求失败");
  return body;
}

function Mark() {
  return <img className="rf-mark" src={withBase("/brand/robforum-glass-logo.png")} alt="RobForum" />;
}

function Avatar({ user, size = "md" }: { user: { username: string; displayName: string; avatarUrl?:string|null; avatarFrame?:Frame|null }; size?: "sm" | "md" | "lg" }) {
  const seed = [...user.username].reduce((sum, char) => sum + char.charCodeAt(0), 0) % 6;
  return <div className={`x-avatar avatar-${seed} avatar-${size} ${user.avatarFrame?'has-frame':''} ${user.avatarFrame?.imageUrl?'has-image-frame':''}`} style={user.avatarFrame?{"--avatar-frame":user.avatarFrame.cssValue} as React.CSSProperties:undefined}>{user.avatarUrl?<img className="avatar-photo" src={user.avatarUrl} alt={user.displayName}/>:<span className="avatar-fallback">{user.displayName.slice(0, 1).toUpperCase()}</span>}{user.avatarFrame?.imageUrl&&<img className="avatar-frame-image" src={user.avatarFrame.imageUrl} alt="" aria-hidden="true"/>}</div>;
}

function relativeTime(value: string) {
  const seconds = Math.floor((Date.now() - new Date(value).getTime()) / 1000);
  if (seconds < 60) return "刚刚";
  if (seconds < 3600) return `${Math.floor(seconds / 60)}分钟`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}小时`;
  if (seconds < 604800) return `${Math.floor(seconds / 86400)}天`;
  return new Date(value).toLocaleDateString("zh-CN", { month: "short", day: "numeric" });
}

function AuthModal({ initialMode, onClose, onSuccess }: { initialMode: "login" | "register"; onClose: () => void; onSuccess: (user: Viewer) => void }) {
  const [mode, setMode] = useState(initialMode); const [step, setStep] = useState(1); const [busy, setBusy] = useState(false); const [error, setError] = useState("");
  const [form, setForm] = useState({ email: "", username: "", displayName: "", password: "", login: "" });
  const submit = async (event: FormEvent) => {
    event.preventDefault(); setError("");
    if (mode === "register" && step === 1) { setStep(2); return; }
    setBusy(true);
    try {
      const result = mode === "login"
        ? await api<{ user: Viewer }>("/api/auth/login", { method: "POST", body: JSON.stringify({ login: form.login, password: form.password }) })
        : await api<{ user: Viewer }>("/api/auth/register", { method: "POST", body: JSON.stringify(form) });
      onSuccess(result.user);
    } catch (err) { setError(err instanceof Error ? err.message : "操作失败"); }
    finally { setBusy(false); }
  };
  const update = (key: keyof typeof form) => (event: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [key]: event.target.value });
  return <div className="overlay" onMouseDown={onClose}>
    <section className="auth-dialog" onMouseDown={(e) => e.stopPropagation()}>
      <header><button className="round-button" onClick={step === 2 ? () => setStep(1) : onClose}>{step === 2 ? <ChevronLeft /> : <X />}</button><Mark /><span /></header>
      <div className="auth-body">
        <h1>{mode === "login" ? "登录 RobForum" : step === 1 ? "创建你的账号" : "设置用户名和密码"}</h1>
        <form onSubmit={submit}>
          {mode === "login" ? <>
            <label className="field"><input autoFocus value={form.login} onChange={update("login")} required placeholder=" " /><span>邮箱或用户名</span></label>
            <label className="field"><input type="password" value={form.password} onChange={update("password")} required minLength={8} placeholder=" " /><span>密码</span></label>
          </> : step === 1 ? <>
            <label className="field"><input autoFocus value={form.displayName} onChange={update("displayName")} required maxLength={30} placeholder=" " /><span>名称</span><b>{form.displayName.length}/30</b></label>
            <label className="field"><input type="email" value={form.email} onChange={update("email")} required placeholder=" " /><span>邮箱</span></label>
          </> : <>
            <label className="field"><input autoFocus value={form.username} onChange={(event)=>setForm({...form,username:event.target.value.replace(/^@+/,"")})} required pattern="[A-Za-z0-9_]{3,20}" placeholder=" " /><span>用户名</span></label>
            <label className="field"><input type="password" value={form.password} onChange={update("password")} required minLength={8} maxLength={128} placeholder=" " /><span>密码（至少 8 位）</span></label>
          </>}
          {error && <p className="form-error">{error}</p>}
          <button className="x-primary auth-submit" disabled={busy}>{busy ? "处理中…" : mode === "register" && step === 1 ? "下一步" : mode === "login" ? "登录" : "注册"}</button>
        </form>
        <p className="auth-switch">{mode === "login" ? "还没有账号？" : "已经有账号？"}<button onClick={() => { setMode(mode === "login" ? "register" : "login"); setStep(1); setError(""); }}>{mode === "login" ? "注册" : "登录"}</button></p>
      </div>
    </section>
  </div>;
}

function Composer({ viewer, parentId, compact = false, onNeedAuth, onCreated, onCancel }: { viewer: Viewer | null; parentId?: string; compact?: boolean; onNeedAuth: () => void; onCreated: (post: Post) => void; onCancel?: () => void }) {
  const [content, setContent] = useState(""); const [media, setMedia] = useState<string | null>(null); const [busy, setBusy] = useState(false); const [error, setError] = useState(""); const [emojiOpen,setEmojiOpen]=useState(false); const [policyOpen,setPolicyOpen]=useState(false);const [replyPolicy,setReplyPolicy]=useState<"everyone"|"following"|"mentioned">("everyone"); const inputRef = useRef<HTMLInputElement>(null);const [categories,setCategories]=useState<Category[]>([]);const [categoryId,setCategoryId]=useState("");
  useEffect(()=>{if(!parentId)api<{categories:Category[]}>("/api/categories").then(result=>setCategories(result.categories)).catch(()=>{})},[parentId]);
  const emojis=["😀","😃","😄","😁","😂","🥹","😊","😍","🥰","😎","🤩","🥳","😭","😤","🤔","🫡","👍","👎","👏","🙌","🤝","💪","🔥","✨","🎉","❤️","💙","💯","🚀","🎮","🕹️","🧱","🌟","👀","🙏","✅"];
  const publish = async () => {
    if (!viewer) { onNeedAuth(); return; }
    if (!content.trim() && !media) return;
    setBusy(true); setError("");
    try { const result = await api<{ post: Post }>("/api/posts", { method: "POST", body: JSON.stringify({ content, mediaUrl: media, parentId, replyPolicy,categoryId:categoryId||null }) }); setContent(""); setMedia(null); onCreated(result.post); onCancel?.(); }
    catch (err) { setError(err instanceof Error ? err.message : "发布失败"); }
    finally { setBusy(false); }
  };
  const chooseImage = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]; if (!file) return;
    if (!file.type.startsWith("image/") || file.size > 2_000_000) { setError("请选择 2MB 以内的图片"); return; }
    const reader = new FileReader(); reader.onload = () => setMedia(String(reader.result)); reader.readAsDataURL(file);
  };
  return <div className={`composer ${compact ? "compact" : ""}`}>
    {viewer ? <Avatar user={viewer} /> : <button className="guest-avatar" onClick={onNeedAuth}><UserRoundPlus /></button>}
    <div className="composer-main">
      <textarea value={content} maxLength={280} onChange={(e) => setContent(e.target.value)} onFocus={() => !viewer && onNeedAuth()} placeholder={parentId ? "发布你的回复" : "有什么新鲜事？"} rows={compact ? 2 : 3} />
      {media && <div className="media-preview"><img src={media} alt="待发布图片" /><button onClick={() => setMedia(null)}><X /></button></div>}
      {!compact&&categories.length>0&&<div className="composer-categories"><span>发布到</span><div><button className={!categoryId?"selected":""} onClick={()=>setCategoryId("")}>综合</button>{categories.map(category=><button key={category.id} className={categoryId===category.id?"selected":""} style={{"--category-color":category.color} as React.CSSProperties} onClick={()=>setCategoryId(category.id)}>{category.name}</button>)}</div></div>}
      {!compact && <div className="reply-policy"><button className="reply-scope" onClick={()=>viewer?setPolicyOpen(!policyOpen):onNeedAuth()}>{replyPolicy==="everyone"?<Globe2/>:replyPolicy==="following"?<UserCheck/>:<AtSign/>}{replyPolicy==="everyone"?"所有人都可以回复":replyPolicy==="following"?"仅你关注的账号可以回复":"仅提及的账号可以回复"}</button>{policyOpen&&<div className="reply-policy-menu"><header><b>谁可以回复？</b><span>选择可参与此对话的人</span></header>{([{id:"everyone",label:"所有人",icon:Globe2},{id:"following",label:"你关注的账号",icon:UserCheck},{id:"mentioned",label:"仅提及的账号",icon:AtSign}] as const).map(item=><button key={item.id} onClick={()=>{setReplyPolicy(item.id);setPolicyOpen(false)}}><i><item.icon/></i><span><b>{item.label}</b>{replyPolicy===item.id&&<small>已选择</small>}</span></button>)}</div>}</div>}
      {error && <p className="inline-error">{error}</p>}
      <footer>
        <div className="composer-tools"><input ref={inputRef} type="file" accept="image/*" onChange={chooseImage} hidden /><button title="添加图片" onClick={() => viewer ? inputRef.current?.click() : onNeedAuth()}><ImageIcon /></button><button title="选择表情" onClick={() => viewer ? setEmojiOpen(!emojiOpen) : onNeedAuth()}><Smile /></button>{emojiOpen&&<div className="emoji-picker"><header><b>表情</b><button onClick={()=>setEmojiOpen(false)}><X/></button></header><div>{emojis.map(emoji=><button key={emoji} onClick={()=>{setContent(v=>`${v}${emoji}`);setEmojiOpen(false)}}>{emoji}</button>)}</div></div>}</div>
        <div className="publish-controls">{content.length > 0 && <span className={`char-count ${content.length > 260 ? "near" : ""}`}>{280 - content.length}</span>}{onCancel && <button className="cancel-reply" onClick={onCancel}>取消</button>}<button className="x-primary" disabled={busy || (!content.trim() && !media)} onClick={publish}>{busy ? "发布中" : parentId ? "回复" : "发帖"}</button></div>
      </footer>
    </div>
  </div>;
}

function PostItem({ post, viewer, onNeedAuth, onChange, onDelete, onOpenProfile }: { post: Post; viewer: Viewer | null; onNeedAuth: () => void; onChange: (post: Post) => void; onDelete: (id: string) => void; onOpenProfile:(username:string)=>void }) {
  const router = useRouter();
  const [replying, setReplying] = useState(false); const [menu, setMenu] = useState(false); const [busy, setBusy] = useState("");
  const interact = async (action: "like" | "repost" | "bookmark") => {
    if (!viewer) { onNeedAuth(); return; } setBusy(action);
    try { const result = await api<{ post: Post }>(`/api/posts/${post.id}/interact`, { method: "POST", body: JSON.stringify({ action }) }); onChange(result.post); } finally { setBusy(""); }
  };
  const remove = async () => { if (!confirm("删除这条帖子？此操作无法撤销。")) return; await api(`/api/posts/${post.id}`, { method: "DELETE" }); onDelete(post.id); };
  const openDetail = (target: EventTarget | null) => {
    if (target instanceof Element && target.closest("button, a, input, textarea, [contenteditable='true']")) return;
    router.push(`/post/${post.author.id}/${post.postId}`);
  };
  return <article className="x-post" role="link" tabIndex={0} aria-label={`查看 ${post.author.displayName} 的帖子详情`} onClick={(event) => openDetail(event.target)} onKeyDown={(event) => { if (event.key === "Enter") openDetail(event.target); }}>
    <button className="profile-avatar-link" aria-label={`查看 ${post.author.displayName} 的主页`} onClick={()=>onOpenProfile(post.author.username)}><Avatar user={post.author} /></button>
    <div className="post-body">
      <header><div className="post-identity"><button className="post-author-link" onClick={()=>onOpenProfile(post.author.username)}><strong>{post.author.displayName}</strong>{post.author.verified&&<img className="account-badge" src="/brand/verified-badge.png" alt="已认证" title="已认证账号"/>}<span>@{post.author.username}</span></button><i>·</i><time>{relativeTime(post.createdAt)}</time></div><div className="post-menu"><button className="post-more" onClick={() => setMenu(!menu)}><MoreHorizontal /></button>{menu && <div className="mini-menu">{viewer?.id === post.author.id ? <button onClick={remove}><Trash2 />删除</button> : <button onClick={() => { setMenu(false); setReplying(true); }}><MessageCircle />回复</button>}</div>}</div></header>
      {post.category&&<button className="post-category" style={{"--category-color":post.category.color} as React.CSSProperties}>{post.category.name}</button>}
      <p><MentionText text={post.content} onMention={onOpenProfile}/></p>
      {post.mediaUrl && <img className="post-image" src={post.mediaUrl} alt="帖子图片" loading="lazy" decoding="async" />}
      <div className="post-actions">
        <button className={replying ? "blue" : ""} onClick={() => viewer ? setReplying(!replying) : onNeedAuth()}><span><MessageCircle /></span>{post.counts.replies || ""}</button>
        <button className={post.viewer.reposted ? "green active" : "green"} disabled={busy === "repost"} onClick={() => interact("repost")}><span><Repeat2 /></span>{post.counts.reposts || ""}</button>
        <button className={post.viewer.liked ? "pink active heart-action" : "pink heart-action"} disabled={busy === "like"} onClick={() => interact("like")}><span><Heart fill={post.viewer.liked ? "currentColor" : "none"} /></span>{post.counts.likes || ""}</button>
        <button className={post.viewer.bookmarked ? "blue active save-action" : "blue save-action"} disabled={busy === "bookmark"} onClick={() => interact("bookmark")}><span><Bookmark fill={post.viewer.bookmarked ? "currentColor" : "none"} /></span></button>
      </div>
      {replying && <Composer viewer={viewer} parentId={post.id} compact onNeedAuth={onNeedAuth} onCreated={(reply) => { onChange({ ...post, counts: { ...post.counts, replies: post.counts.replies + 1 } }); void reply; }} onCancel={() => setReplying(false)} />}
    </div>
  </article>;
}

function EmptyState({ view, loggedIn, onAuth }: { view: View; loggedIn: boolean; onAuth: () => void }) {
  const copy: Record<View, [string, string]> = {
    home: ["欢迎来到 RobForum", loggedIn ? "这里还没有帖子。发布第一条真实内容，开启社区对话。" : "注册或登录后发布第一条内容。这里不会填充任何虚假帖子。"],
    explore: ["搜索 RobForum", "输入关键词、用户名或内容，查找真实帖子。"],
    notifications: ["暂时没有通知", "有人点赞、转发或回复你时，会显示在这里。"],
    messages: ["还没有消息", "发起私信、创建群聊或联系 RobForum 客服。"],
    bookmarks: ["保存帖子以供稍后查看", "点击帖子上的书签图标后，它会显示在这里。"],
    profile: ["还没有发布任何内容", "你发布的帖子会显示在个人资料中。"],
    settings: ["设置", "管理你的账号、主题和认证。"],
  };
  return <div className="empty-state"><h2>{copy[view][0]}</h2><p>{copy[view][1]}</p>{!loggedIn && <button className="x-primary" onClick={onAuth}>创建账号</button>}</div>;
}

function ProfileHeader({ viewer, count, onSave, onBack, onTab, onVerification }: { viewer: Viewer; count: number; onSave: (user: Viewer) => void; onBack: () => void; onTab:(tab:"posts"|"replies"|"media"|"likes")=>void; onVerification:()=>void }) {
  const [editing,setEditing]=useState(false);const [displayName,setDisplayName]=useState(viewer.displayName);const [bio,setBio]=useState(viewer.bio);const [avatarUrl,setAvatarUrl]=useState<string|null>(viewer.avatarUrl);const [coverUrl,setCoverUrl]=useState<string|null>(viewer.coverUrl);const [avatarFrameId,setAvatarFrameId]=useState<string|null>(viewer.avatarFrameId);const [frames,setFrames]=useState<Frame[]>([]);const [activeTab,setActiveTab]=useState<"posts"|"replies"|"media"|"likes">("posts");const [error,setError]=useState("");
  useEffect(()=>{api<{frames:Frame[]}>("/api/avatar-frames").then(x=>setFrames(x.frames)).catch(()=>{})},[]);
  const image=(kind:"avatar"|"cover")=>(event:React.ChangeEvent<HTMLInputElement>)=>{const file=event.target.files?.[0];if(!file)return;if(!file.type.startsWith("image/")||file.size>2_000_000){setError("请选择 2MB 以内的图片");return}const reader=new FileReader();reader.onload=()=>kind==="avatar"?setAvatarUrl(String(reader.result)):setCoverUrl(String(reader.result));reader.readAsDataURL(file)};
  const save=async()=>{setError("");try{const result=await api<{user:Viewer}>("/api/profile",{method:"PATCH",body:JSON.stringify({displayName,bio,avatarUrl,coverUrl,avatarFrameId})});onSave(result.user);setEditing(false)}catch(err){setError(err instanceof Error?err.message:"保存失败")}};
  const chooseTab=(tab:typeof activeTab)=>{setActiveTab(tab);onTab(tab)};
  return <><div className="profile-top"><button className="round-button" onClick={onBack}><ChevronLeft/></button><div><h2>{viewer.displayName}</h2><span>{count} 条内容</span></div></div><div className="profile-cover" style={viewer.coverUrl?{backgroundImage:`url(${viewer.coverUrl})`}:undefined}/><section className="profile-details"><Avatar user={viewer} size="lg"/><div className="profile-buttons">{!viewer.verified&&<button className="outline-button static verify-profile" onClick={onVerification}>申请认证</button>}<button className="outline-button static" onClick={()=>setEditing(true)}>编辑个人资料</button></div><h1>{viewer.displayName}{viewer.verified&&<img className="tiny-verified" src="/brand/verified-badge.png" alt="已认证"/>}</h1><span>@{viewer.username}</span>{viewer.bio&&<p>{viewer.bio}</p>}<div className="joined"><CalendarDays/>加入于 {new Date(viewer.createdAt).toLocaleDateString("zh-CN",{year:"numeric",month:"long"})}</div><div className="follow-stats"><button><b>{viewer.followingCount}</b> 正在关注</button><button><b>{viewer.followerCount}</b> 关注者</button></div></section><div className="profile-tabs expanded">{([{id:"posts",label:"帖子"},{id:"replies",label:"回复"},{id:"media",label:"媒体"},{id:"likes",label:"喜欢"}] as const).map(tab=><button key={tab.id} className={activeTab===tab.id?"selected":""} onClick={()=>chooseTab(tab.id)}>{tab.label}</button>)}</div>{editing&&<div className="overlay" onMouseDown={()=>setEditing(false)}><section className="edit-dialog profile-editor" onMouseDown={e=>e.stopPropagation()}><header><button className="round-button" onClick={()=>setEditing(false)}><X/></button><h2>编辑个人资料</h2><button className="x-dark" onClick={save}>保存</button></header><div className="edit-cover" style={coverUrl?{backgroundImage:`url(${coverUrl})`}:undefined}><label>更换背景图<input type="file" accept="image/*" hidden onChange={image("cover")}/></label></div><div className="edit-avatar-row"><Avatar user={{...viewer,avatarUrl,avatarFrame:frames.find(x=>x.id===avatarFrameId)||null}} size="lg"/><label>更换头像<input type="file" accept="image/*" hidden onChange={image("avatar")}/></label></div><div className="edit-fields"><label className="field"><input value={displayName} onChange={e=>setDisplayName(e.target.value)} maxLength={30} placeholder=" "/><span>名称</span></label><label className="field area"><textarea value={bio} onChange={e=>setBio(e.target.value)} maxLength={160} placeholder=" "/><span>简介</span></label><section className="frame-picker"><h3>头像框</h3><div><button className={!avatarFrameId?"selected":""} onClick={()=>setAvatarFrameId(null)}>无</button>{frames.map(frame=><button key={frame.id} className={avatarFrameId===frame.id?"selected":""} style={{background:frame.cssValue}} onClick={()=>setAvatarFrameId(frame.id)} title={frame.name}/>)}</div></section>{error&&<p className="form-error">{error}</p>}</div></section></div>}</>;
}

function PublicProfileHeader({profile,viewer,initialRelationship,count,onBack,onTab,onProfileChange,onMessage,onNeedAuth}:{profile:Viewer;viewer:Viewer|null;initialRelationship:Relationship;count:number;onBack:()=>void;onTab:(tab:"posts"|"replies"|"media"|"likes")=>void;onProfileChange:(profile:Viewer)=>void;onMessage:(username:string)=>void;onNeedAuth:()=>void}){
  const [relationship,setRelationship]=useState(initialRelationship);const [activeTab,setActiveTab]=useState<"posts"|"replies"|"media"|"likes">("posts");const [busy,setBusy]=useState("");const [error,setError]=useState("");
  useEffect(()=>{setRelationship(initialRelationship)},[initialRelationship,profile.id]);
  const follow=async()=>{if(!viewer){onNeedAuth();return}setBusy("follow");setError("");try{const wasFollowing=relationship.following;const result=await api<{relationship:Relationship}>(`/api/profile/${encodeURIComponent(profile.username)}/follow`,{method:wasFollowing?"DELETE":"POST"});setRelationship(result.relationship);onProfileChange({...profile,followerCount:Math.max(0,profile.followerCount+(wasFollowing?-1:1))})}catch(cause){setError(cause instanceof Error?cause.message:"关注失败")}finally{setBusy("")}};
  const block=async()=>{if(!viewer){onNeedAuth();return}const next=!relationship.blocked;if(next&&!confirm(`屏蔽 @${profile.username}？双方将不再互相关注。`))return;setBusy("block");setError("");try{const result=await api<{relationship:Relationship}>(`/api/profile/${encodeURIComponent(profile.username)}/block`,{method:next?"POST":"DELETE"});setRelationship(result.relationship)}catch(cause){setError(cause instanceof Error?cause.message:"操作失败")}finally{setBusy("")}};
  const report=async()=>{if(!viewer){onNeedAuth();return}const reason=prompt(`举报 @${profile.username}\n请说明原因（至少 5 个字）`);if(!reason)return;setBusy("report");setError("");try{await api(`/api/profile/${encodeURIComponent(profile.username)}/report`,{method:"POST",body:JSON.stringify({reason})});alert("举报已提交，管理员会进行审核。") }catch(cause){setError(cause instanceof Error?cause.message:"举报失败")}finally{setBusy("")}};
  const chooseTab=(tab:typeof activeTab)=>{setActiveTab(tab);onTab(tab)};
  return <><div className="profile-top"><button className="round-button" onClick={onBack}><ChevronLeft/></button><div><h2>{profile.displayName}</h2><span>{count} 条内容</span></div></div><div className="profile-cover" style={profile.coverUrl?{backgroundImage:`url(${profile.coverUrl})`}:undefined}/><section className="profile-details"><Avatar user={profile} size="lg"/><div className="profile-buttons public-profile-actions"><button className="profile-action-icon" onClick={()=>viewer?onMessage(profile.username):onNeedAuth()} disabled={relationship.blocked||relationship.blockedBy} title="私信"><Mail/></button><button className="profile-action-icon" onClick={()=>void block()} disabled={busy==="block"} title={relationship.blocked?"取消屏蔽":"屏蔽"}><Ban/></button><button className="profile-action-icon" onClick={()=>void report()} disabled={busy==="report"} title="举报"><Flag/></button><button className={`follow-button ${relationship.following?"following":""}`} onClick={()=>void follow()} disabled={busy==="follow"||relationship.blocked||relationship.blockedBy}>{relationship.blocked?"已屏蔽":relationship.blockedBy?"无法关注":relationship.friends?"好友":relationship.following?"正在关注":"关注"}</button></div><h1>{profile.displayName}{profile.verified&&<img className="tiny-verified" src="/brand/verified-badge.png" alt="已认证"/>}</h1><span>@{profile.username}</span>{relationship.followsYou&&!relationship.friends&&<small className="follows-you">关注了你</small>}{profile.bio&&<p>{profile.bio}</p>}<div className="joined"><CalendarDays/>加入于 {new Date(profile.createdAt).toLocaleDateString("zh-CN",{year:"numeric",month:"long"})}</div><div className="follow-stats"><button><b>{profile.followingCount}</b> 正在关注</button><button><b>{profile.followerCount}</b> 关注者</button></div>{error&&<p className="form-error">{error}</p>}</section><div className="profile-tabs expanded">{([{id:"posts",label:"帖子"},{id:"replies",label:"回复"},{id:"media",label:"媒体"},{id:"likes",label:"喜欢"}] as const).map(tab=><button key={tab.id} className={activeTab===tab.id?"selected":""} onClick={()=>chooseTab(tab.id)}>{tab.label}</button>)}</div></>;
}

function SettingsPanel({viewer,theme,onTheme,logout}:{viewer:Viewer;theme:"light"|"dark"|"system";onTheme:(theme:"light"|"dark"|"system")=>void;logout:()=>void}){
  const [verification,setVerification]=useState<{verified:boolean;application?:{status:string}|null}|null>(null);const [applying,setApplying]=useState(false);const [reason,setReason]=useState("");const [evidence,setEvidence]=useState("");const [error,setError]=useState("");const [success,setSuccess]=useState("");
  useEffect(()=>{api<{verified:boolean;application?:{status:string}|null}>("/api/verification").then(setVerification).catch(()=>{})},[]);
  const apply=async()=>{setError("");try{const result=await api<{application:{status:string}}>("/api/verification",{method:"POST",body:JSON.stringify({reason,evidence})});setVerification({verified:false,application:result.application});setApplying(false);setSuccess("认证申请已提交，管理员审核后会更新状态。") }catch(e){setError(e instanceof Error?e.message:"提交失败")}};
  return <div className="settings-page"><section className="settings-section"><h2>你的账号</h2><div className="settings-account"><Avatar user={viewer}/><div><strong>{viewer.displayName}{viewer.verified&&<img src="/brand/verified-badge.png" alt="已认证"/>}</strong><span>@{viewer.username}</span><small>{viewer.email}</small></div></div></section><section className="settings-section"><h2><Palette/>显示</h2><p>选择 RobForum 的界面外观。设置会保存在当前浏览器。</p><div className="theme-options">{(["light","dark","system"] as const).map(value=><button key={value} className={theme===value?"selected":""} onClick={()=>onTheme(value)}>{value==="light"?<Sun/>:value==="dark"?<Moon/>:<Settings/>}<span>{value==="light"?"浅色":value==="dark"?"深色":"跟随系统"}</span></button>)}</div></section><section className="settings-section"><h2><BadgeCheck/>账号认证</h2>{verification?.verified?<div className="verification-state approved"><img src="/brand/verified-badge.png" alt=""/><div><strong>你的账号已通过认证</strong><span>认证标识只会显示在已获批准的账号旁。</span></div></div>:verification?.application?<div className={`verification-state ${verification.application.status}`}><BadgeCheck/><div><strong>{verification.application.status==="pending"?"认证申请审核中":verification.application.status==="rejected"?"认证申请未通过":"申请已批准"}</strong><span>{verification.application.status==="pending"?"管理员正在审核你的申请。":"你可以在资料更完善后重新申请。"}</span></div></div>:<><p>认证用于确认公众人物、创作者、组织或具有社区影响力的账号身份。</p>{applying?<div className="verification-form"><label>申请理由<textarea value={reason} onChange={e=>setReason(e.target.value)} placeholder="介绍你的身份、影响力以及申请原因（至少 20 字）"/></label><label>证明材料<textarea value={evidence} onChange={e=>setEvidence(e.target.value)} placeholder="官方网站、Roblox 主页或其他可验证链接"/></label>{error&&<p className="form-error">{error}</p>}<div><button className="outline-button static" onClick={()=>setApplying(false)}>取消</button><button className="x-primary" onClick={apply}>提交申请</button></div></div>:<button className="outline-button static" onClick={()=>setApplying(true)}>申请蓝 V 认证</button>}</>}{success&&<p className="success-message">{success}</p>}</section>{viewer.role==="admin"&&<section className="settings-section admin-entry"><ShieldCheck/><div><h2>管理员面板</h2><p>管理帖子、用户、站点设置、数据和蓝 V 审核。</p></div><a href="/admin-panel">打开面板</a></section>}<section className="settings-section"><h2>法律与帮助</h2><div className="settings-links"><a href="/legal/terms">服务条款</a><a href="/legal/privacy">隐私政策</a><a href="/legal/cookies">Cookie 政策</a></div></section><section className="settings-section danger"><h2>登录状态</h2><button onClick={logout}><LogOut/>退出登录</button></section></div>
}

function SettingsPanelV2(props:{viewer:Viewer;theme:"light"|"dark"|"system";onTheme:(theme:"light"|"dark"|"system")=>void;logout:()=>void}){
  const [privateAccount,setPrivateAccount]=useState(Boolean(props.viewer.privateAccount));
  const [saving,setSaving]=useState(false),[code,setCode]=useState(""),[message,setMessage]=useState("");
  const savePrivacy=async()=>{setSaving(true);setMessage("");try{const next=!privateAccount;await api("/api/profile",{method:"PATCH",body:JSON.stringify({privateAccount:next})});setPrivateAccount(next);setMessage(next?"已开启私密账号，未关注你的用户将无法查看帖子。":"已关闭私密账号。") }catch(cause){setMessage(cause instanceof Error?cause.message:"保存失败")}finally{setSaving(false)}};
  const redeem=async()=>{if(!code.trim())return;setSaving(true);setMessage("");try{const result=await api<{frame:{name:string}}>("/api/avatar-frames/redeem",{method:"POST",body:JSON.stringify({code})});setMessage(`兑换成功：${result.frame.name}。请到个人资料编辑页装备。`);setCode("")}catch(cause){setMessage(cause instanceof Error?cause.message:"兑换失败")}finally{setSaving(false)}};
  return <><div className="settings-extra"><section className="settings-section"><h2><ShieldCheck/>隐私与安全</h2><div className="privacy-row"><div><strong>私密账号</strong><p>开启后，只有你自己和已关注你的用户可以在时间线及个人主页查看你的帖子。</p></div><button className={privateAccount?"privacy-switch on":"privacy-switch"} onClick={()=>void savePrivacy()} disabled={saving}><i/></button></div></section><section className="settings-section"><h2><BadgeCheck/>头像框兑换</h2><p>输入管理员发布的头像框兑换码。每个兑换码的次数和有效期由后台控制。</p><div className="redeem-row"><input value={code} onChange={event=>setCode(event.target.value.toUpperCase().replace(/[^A-Z0-9]/g,""))} placeholder="输入兑换码" maxLength={24}/><button className="x-primary" onClick={()=>void redeem()} disabled={saving||!code.trim()}>兑换</button></div>{message&&<p className="settings-message">{message}</p>}</section></div><SettingsPanel {...props}/></>;
}

export function RobForum() {
  const [viewer, setViewer] = useState<Viewer | null>(null); const [posts, setPosts] = useState<Post[]>([]); const [view, setView] = useState<View>("home"); const [loading, setLoading] = useState(true);
  const [authMode, setAuthMode] = useState<"login" | "register" | null>(null); const [query, setQuery] = useState(""); const [notices, setNotices] = useState<Notice[]>([]); const [mobileMenu, setMobileMenu] = useState(false); const [homeFeed, setHomeFeed] = useState<"all" | "mine">("all"); const [composeOpen,setComposeOpen]=useState(false); const [unread,setUnread]=useState(0); const [theme,setTheme]=useState<"light"|"dark"|"system">("system");const [authReady,setAuthReady]=useState(false);const [profileTab,setProfileTab]=useState<"posts"|"replies"|"media"|"likes">("posts");const [profileUser,setProfileUser]=useState<Viewer|null>(null);const [profileRelationship,setProfileRelationship]=useState<Relationship>({following:false,followsYou:false,friends:false,blocked:false,blockedBy:false});const [messageTarget,setMessageTarget]=useState<string|null>(null);const [hasMore,setHasMore]=useState(false);const [loadingMore,setLoadingMore]=useState(false);
  const [categories,setCategories]=useState<Category[]>([]),[activeCategory,setActiveCategory]=useState("");
  const [siteState,setSiteState]=useState<Record<string,string>>({});
  const [publicAnnouncements,setPublicAnnouncements]=useState<{id:string;title:string;content:string;level:string}[]>([]);
  const postsRef=useRef<Post[]>([]);const loadToken=useRef(0);useEffect(()=>{postsRef.current=posts},[posts]);
  const postsUrl=useCallback((nextView:View,q:string,options:{author?:string;profile?:typeof profileTab;before?:string;since?:string}={})=>{const params=new URLSearchParams({limit:"25"});if(nextView==="bookmarks")params.set("view","bookmarks");if(nextView==="profile"&&options.author){params.set("author",options.author);params.set("profile",options.profile||"posts")}else if(nextView==="explore"&&q.trim())params.set("q",q.trim());else if(nextView==="home"&&homeFeed==="mine"&&viewer)params.set("author",viewer.username);if(nextView==="home"&&activeCategory)params.set("category",activeCategory);if(options.before)params.set("before",options.before);if(options.since)params.set("since",options.since);return`/api/posts?${params}`},[activeCategory,homeFeed,viewer]);
  const loadPosts = useCallback(async (nextView = view, q = query, silent=false, author?:string, tab:typeof profileTab=profileTab) => {
    const token=++loadToken.current;if(!silent)setLoading(true);try { const result = await api<{ posts: Post[];hasMore:boolean }>(postsUrl(nextView,q,{author:author||(nextView==="profile"?(profileUser?.username||viewer?.username):undefined),profile:tab}));if(token===loadToken.current){setPosts(result.posts);setHasMore(result.hasMore)} } catch { if(!silent&&token===loadToken.current)setPosts([]); }
    finally { if(!silent&&token===loadToken.current)setLoading(false); }
  }, [profileTab,profileUser?.username,query,view,viewer?.username,postsUrl]);
  const loadMore=async()=>{const last=postsRef.current[postsRef.current.length-1];if(!last||loadingMore)return;setLoadingMore(true);try{const result=await api<{posts:Post[];hasMore:boolean}>(postsUrl(view,query,{author:view==="profile"?(profileUser?.username||viewer?.username):undefined,profile:profileTab,before:last.createdAt}));setPosts(previous=>[...previous,...result.posts.filter(next=>!previous.some(old=>old.id===next.id))]);setHasMore(result.hasMore)}finally{setLoadingMore(false)}};
  const openProfile=useCallback(async(username:string)=>{const token=++loadToken.current;setMobileMenu(false);setView("profile");setProfileTab("posts");setLoading(true);try{const [result,feed]=await Promise.all([api<ProfileResult>(`/api/profile/${encodeURIComponent(username)}`),api<{posts:Post[];hasMore:boolean}>(`/api/posts?author=${encodeURIComponent(username)}&profile=posts&limit=25`)]);if(token===loadToken.current){setProfileUser(result.profile);setProfileRelationship(result.relationship);setPosts(feed.posts);setHasMore(feed.hasMore)}}catch{if(token===loadToken.current)setPosts([])}finally{if(token===loadToken.current)setLoading(false)}},[]);

  useEffect(() => {
    const rewriteSubpathLinks = () => {
      document.querySelectorAll<HTMLAnchorElement>('a[href^="/"]').forEach((anchor) => {
        const href = anchor.getAttribute("href");
        if (href) anchor.setAttribute("href", withBase(href));
      });
      document.querySelectorAll<HTMLImageElement>('img[src^="/brand/"]').forEach((image) => {
        const src = image.getAttribute("src");
        if (src) image.setAttribute("src", withBase(src));
      });
    };
    rewriteSubpathLinks();
    const observer = new MutationObserver(rewriteSubpathLinks);
    observer.observe(document.body, { childList:true, subtree:true });
    return () => observer.disconnect();
  }, []);
  useEffect(() => { api<{ user: Viewer | null }>("/api/auth/me").then(({ user }) => setViewer(user)).catch(()=>setViewer(null)).finally(() => {setAuthReady(true);setLoading(false)}); }, []);
  useEffect(()=>{api<{categories:Category[]}>("/api/categories").then(result=>setCategories(result.categories)).catch(()=>{})},[]);
  useEffect(()=>{const send=(event:string)=>api<{settings:Record<string,string>;announcements?:{id:string;title:string;content:string;level:string}[]}>("/api/activity",{method:"POST",body:JSON.stringify({path:location.pathname+location.search,event})}).then(result=>{setSiteState(result.settings);if(result.announcements?.length)setPublicAnnouncements(result.announcements)}).catch(()=>{});void send("page_view");const timer=setInterval(()=>void send("heartbeat"),30000);return()=>clearInterval(timer)},[]);
  useEffect(()=>{const username=new URLSearchParams(window.location.search).get("profile");if(username)void openProfile(username)},[openProfile]);
  useEffect(() => { if(view==="home"&&homeFeed==="all")void loadPosts(); }, [view,homeFeed,activeCategory]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if(authReady&&(view==="bookmarks"||(view==="home"&&homeFeed==="mine")))void loadPosts(); }, [view,homeFeed,authReady,viewer?.username]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(()=>{const saved=localStorage.getItem("robforum_theme") as "light"|"dark"|"system"|null;if(saved)setTheme(saved)},[]);
  useEffect(()=>{const apply=()=>{const resolved=theme==="system"?(matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"):theme;document.documentElement.dataset.theme=resolved;localStorage.setItem("robforum_theme",theme)};apply();const media=matchMedia("(prefers-color-scheme: dark)");media.addEventListener("change",apply);return()=>media.removeEventListener("change",apply)},[theme]);
  useEffect(()=>{if(!viewer){setUnread(0);return}const poll=()=>api<{unreadCount:number}>("/api/notifications?peek=1").then(x=>setUnread(x.unreadCount)).catch(()=>{});poll();const timer=setInterval(poll,15000);return()=>clearInterval(timer)},[viewer]);
  useEffect(()=>{if(view!=="home"||homeFeed!=="all")return;const poll=()=>{if(document.hidden)return;const latest=postsRef.current[0]?.createdAt;const url=latest?`/api/posts?since=${encodeURIComponent(latest)}&limit=25`:"/api/posts?limit=25";api<{posts:Post[]}>(url).then(result=>{if(!result.posts.length)return;setPosts(previous=>[...result.posts.filter(next=>!previous.some(old=>old.id===next.id)),...previous])}).catch(()=>{})};const timer=setInterval(poll,5000);return()=>clearInterval(timer)},[view,homeFeed]);

  const changeView = (next: View) => {
    if ((next === "notifications" || next === "messages" || next === "bookmarks" || next === "profile" || next === "settings") && !viewer) { setAuthMode("login"); return; }
    if(next==="profile"&&viewer){void openProfile(viewer.username);return}
    setView(next); setMobileMenu(false);
    if (next === "notifications") api<{ notifications: Notice[]; unreadCount:number }>("/api/notifications").then((x) => {setNotices(x.notifications);setUnread(0)}).catch(() => setNotices([]));
  };
  const logout = async () => { await api("/api/auth/logout", { method: "POST" }); setViewer(null); setPosts([]); setView("home"); };
  const title = { home: "主页", explore: "探索", notifications: "通知", messages:"交流", bookmarks: "书签", profile: profileUser?.displayName ?? viewer?.displayName ?? "个人资料", settings:"设置" }[view];
  const noticeCopy = { like: "喜欢了你的帖子", reply: "回复了你的帖子", repost: "转发了你的帖子", follow: "关注了你" };

  return <div className="x-shell">{siteState.site_notice&&<div className="site-notice">{siteState.site_notice}</div>}{publicAnnouncements.length>0&&<div className="announcement-stack">{publicAnnouncements.map(item=><article className={item.level} key={item.id}><strong>{item.title}</strong><span>{item.content}</span><button onClick={()=>setPublicAnnouncements(list=>list.filter(next=>next.id!==item.id))}><X/></button></article>)}</div>}{viewer?.role!=="admin"&&(siteState.site_closed==="true"||siteState.maintenance_mode==="true")&&<div className="site-lock"><Mark/><h1>{siteState.site_closed==="true"?"网站暂时关闭":"维护模式"}</h1><p>{siteState.maintenance_message||"站点正在维护，请稍后再来。"}</p></div>}
    <aside className={`x-left ${mobileMenu ? "open" : ""}`}>
      <div className="left-inner"><button className="logo-button" onClick={() => changeView("home")}><Mark /></button><nav>{nav.map((item) => <button key={item.id} className={view === item.id ? "selected" : ""} onClick={() => changeView(item.id)}><item.icon fill={view === item.id && (item.id === "home" || item.id === "bookmarks") ? "currentColor" : "none"} /><span>{item.label}</span>{item.id==="notifications"&&unread>0&&<b className="nav-badge">{unread>99?"99+":unread}</b>}</button>)}</nav><button className="post-cta" onClick={() => viewer?setComposeOpen(true):setAuthMode("login")}><Feather /><span>发帖</span></button>{viewer ? <div className="account-wrap"><button className="account-button" onClick={()=>changeView("profile")}><Avatar user={viewer} /><span><strong>{viewer.displayName}{viewer.verified&&<img className="tiny-verified" src="/brand/verified-badge.png" alt="已认证"/>}</strong><small>@{viewer.username}</small></span><CircleEllipsis /></button><button className="logout-button" onClick={logout} title="退出登录"><LogOut /></button></div> : <div className="left-auth"><button className="x-primary" onClick={() => setAuthMode("login")}>登录</button></div>}</div>
    </aside>
    {mobileMenu&&<button className="mobile-drawer-backdrop" aria-label="关闭菜单" onClick={()=>setMobileMenu(false)}/>}
    <main className="timeline">
      <header className="topbar"><button className="mobile-menu" onClick={() => setMobileMenu(!mobileMenu)}><Menu /></button><h1>{title}</h1>{view === "home" && <button className="top-settings" onClick={() => changeView("settings")}><Settings /></button>}</header>
      {view === "home" && <><div className="home-tabs"><button className={homeFeed === "all" ? "selected" : ""} onClick={() => setHomeFeed("all")}>全部帖子</button><button className={homeFeed === "mine" ? "selected" : ""} onClick={() => { if (!viewer) { setAuthMode("login"); return; } setHomeFeed("mine"); }}>你的帖子</button></div><div className="category-tabs"><button className={!activeCategory?"selected":""} onClick={()=>setActiveCategory("")}>综合</button>{categories.map(category=><button key={category.id} className={activeCategory===category.slug?"selected":""} style={{"--category-color":category.color} as React.CSSProperties} onClick={()=>setActiveCategory(category.slug)}>{category.name}</button>)}</div>{authReady?<Composer viewer={viewer} onNeedAuth={() => setAuthMode("login")} onCreated={(post) => setPosts(previous=>[post, ...previous])} />:<div className="composer-auth-loading"/>}</>}
      {view === "explore" && <div className="mobile-search"><Search /><input autoFocus value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => e.key === "Enter" && loadPosts("explore", query)} placeholder="搜索" /><button onClick={() => loadPosts("explore", query)}>搜索</button></div>}
      {view === "profile" && profileUser && (viewer?.id===profileUser.id?<ProfileHeader viewer={viewer} count={posts.length} onSave={user=>{setViewer(user);setProfileUser(user)}} onBack={() => changeView("home")} onVerification={()=>changeView("settings")} onTab={tab=>{setProfileTab(tab);void loadPosts("profile","",false,profileUser.username,tab)}} />:<PublicProfileHeader profile={profileUser} viewer={viewer} initialRelationship={profileRelationship} count={posts.length} onProfileChange={setProfileUser} onBack={()=>changeView("home")} onNeedAuth={()=>setAuthMode("login")} onMessage={username=>{setMessageTarget(username);setView("messages")}} onTab={tab=>{setProfileTab(tab);void loadPosts("profile","",false,profileUser.username,tab)}}/>)}
      {view === "settings" && viewer && <SettingsPanelV2 viewer={viewer} theme={theme} onTheme={setTheme} logout={logout}/>}
      {view === "messages"&&viewer?<MessagesPanel viewerId={viewer.id} initialUsername={messageTarget} onInitialConsumed={()=>setMessageTarget(null)}/>:view === "notifications" ? <div className="notice-list">{notices.map((notice) => <div className="notice-item" key={notice.id}><span className={`notice-type ${notice.type}`}>{notice.type === "like" ? <Heart fill="currentColor" /> : notice.type === "repost" ? <Repeat2 /> : notice.type === "reply" ? <MessageCircle fill="currentColor" /> : <User />}</span><div><button className="profile-avatar-link" onClick={()=>void openProfile(notice.username)}><Avatar user={{ username: notice.username, displayName: notice.display_name }} /></button><p><strong>{notice.display_name}</strong> {noticeCopy[notice.type]}</p><time>{relativeTime(notice.created_at)}</time></div></div>)}{!notices.length && <EmptyState view={view} loggedIn={!!viewer} onAuth={() => setAuthMode("register")} />}</div> : view !== "settings" ? <div className={`post-list ${loading ? "loading" : ""}`}>{loading ? <><div className="skeleton-post" /><div className="skeleton-post" /></> : posts.length ? <>{posts.map((post) => <PostItem key={post.id} post={post} viewer={viewer} onNeedAuth={() => setAuthMode("login")} onOpenProfile={username=>void openProfile(username)} onChange={(next) => setPosts(previous=>previous.map((p) => p.id === next.id ? next : p))} onDelete={(id) => setPosts(previous=>previous.filter((p) => p.id !== id))} />)}{hasMore&&<button className="load-more" onClick={()=>void loadMore()} disabled={loadingMore}>{loadingMore?"加载中…":"加载更多"}</button>}</> : <EmptyState view={view} loggedIn={!!viewer} onAuth={() => setAuthMode("register")} />}</div> : null}
    </main>
    <aside className="x-right"><div className="right-inner"><label className="global-search"><Search /><input value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { setView("explore"); loadPosts("explore", query); } }} placeholder="搜索" />{query && <button onClick={() => setQuery("")}><X /></button>}</label>{!viewer ? <section className="right-card join-card"><h2>初次使用 RobForum？</h2><p>立即注册，获取属于你的个性化时间线！</p><button className="x-primary" onClick={() => setAuthMode("register")}>创建账号</button><small>注册即表示你同意服务条款、隐私政策和 Cookie 使用规则。</small></section> : <section className="right-card"><h2>你的社区</h2><div className="community-row"><Mail /><div><strong>仅显示真实内容</strong><span>所有帖子均来自已注册用户</span></div></div><div className="community-row"><Bell /><div><strong>实时互动记录</strong><span>点赞、回复和转发会生成通知</span></div></div></section>}<section className="right-card rules"><h2>RobForum 规则</h2><p>尊重其他玩家，不发布垃圾信息、欺诈内容或侵犯他人权益的素材。</p></section><footer><a href="/legal/terms">服务条款</a><a href="/legal/privacy">隐私政策</a><a href="/legal/cookies">Cookie 政策</a><span>© 2026 RobForum</span></footer></div></aside>
    <nav className="mobile-nav">{nav.slice(0, 4).map((item) => <button key={item.id} className={view === item.id ? "selected" : ""} onClick={() => changeView(item.id)}><item.icon fill={view === item.id && (item.id === "home" || item.id === "bookmarks") ? "currentColor" : "none"} /></button>)}</nav>
    {authMode && <AuthModal initialMode={authMode} onClose={() => setAuthMode(null)} onSuccess={(user) => { setViewer(user); setAuthMode(null); setView("home"); }} />}
    {composeOpen&&<div className="overlay compose-overlay" onMouseDown={()=>setComposeOpen(false)}><section className="compose-dialog" onMouseDown={e=>e.stopPropagation()}><header><button className="round-button" onClick={()=>setComposeOpen(false)}><X/></button><button onClick={()=>setComposeOpen(false)}>草稿</button></header><Composer viewer={viewer} onNeedAuth={()=>setAuthMode("login")} onCreated={post=>{setPosts(previous=>[post,...previous]);setComposeOpen(false);setView("home")}}/></section></div>}
  </div>;
}
