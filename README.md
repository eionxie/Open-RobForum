# Open-RobForum

RobForum 是一个面向 Roblox 玩家的源码公开中文社区，提供帖子、关注、私信和社区管理功能。项目使用 Next.js、React、TypeScript 和 PostgreSQL。

## 功能

- 邮箱注册、用户名登录、scrypt 密码哈希及持久会话
- 帖子、图片、评论、点赞、转发、书签和搜索
- 帖子永久链接 `/post/<userid>/<post_id>`
- 关注、好友、个人资料、头像与背景图
- 私信、群聊、闲聊大厅、客服、语音及附件
- 实时互动通知、社区分类、公告、认证申请和头像框
- 举报、封禁、后台管理及站点设置
- 亮色、暗色主题和多端响应式布局

## 快速开始

准备 Node.js 22 或更新版本、npm 和 PostgreSQL。创建一个空的 PostgreSQL 数据库及具有该数据库访问权限的用户。

```bash
git clone https://github.com/eionxie/Open-RobForum.git
cd Open-RobForum
npm ci
```

将 `.env.example` 复制为 `.env.local`（Windows 可使用 `Copy-Item .env.example .env.local`，Linux/macOS 可使用 `cp .env.example .env.local`），然后修改 `DATABASE_URL` 为本地数据库的实际连接信息。

### Windows

```powershell
npm.cmd run dev
```

### Linux / macOS

```bash
npm run dev:linux
```

打开 `http://localhost:3000`。初次连接数据库时，应用会创建所需表结构。第一个注册的账号成为管理员，可访问 `/admin-panel`。请先在本地或受控网络完成管理员注册，再开放公网访问。

## 生产构建

Windows

```powershell
npm.cmd run build
npm.cmd start
```

Linux / macOS

```bash
npm run build:linux
npm run start:linux
```

建议生产环境使用 HTTPS、启用 `ROBFORUM_COOKIE_SECURE=true` 并为 PostgreSQL 配置定期备份。已有旧版 SQLite 数据库的实例可参考 [Linux 部署与迁移说明](DEPLOY-LINUX.md)。其中的部署路径、服务名和域名需要根据实际环境调整。

## 项目结构

- `app/` 页面、样式与 API 路由
- `components/` 社区界面和交互组件
- `lib/` 数据库、鉴权与服务端逻辑
- `public/brand/` RobForum 品牌资源
- `migrate-sqlite-to-postgres.mjs` 旧数据库迁移脚本

## 许可证

本项目依据 [MITNC-1.0（MIT + NO CLAUDE）](LICENSE) 提供源代码。符合许可条件的使用者可以使用、修改和分发本项目，具体授权范围以 LICENSE 原文为准。

此前按照 AGPL-3.0 许可发布的版本继续适用其原有许可条款。
