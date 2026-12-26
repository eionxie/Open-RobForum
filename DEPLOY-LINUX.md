# RobForum Linux 部署（PostgreSQL）

本版本使用 PostgreSQL。旧 SQLite 文件 `/www/robforum-data/robforum.db` 只读迁移，脚本不会删除或修改原库。

## 1. 备份原数据

```bash
set -Eeuo pipefail
install -d -m 750 /www/robforum-backups
cp -a /www/robforum-data/robforum.db "/www/robforum-backups/robforum-$(date +%Y%m%d-%H%M%S).db"
```

## 2. 安装并创建 PostgreSQL 数据库

```bash
apt-get update
apt-get install -y postgresql postgresql-contrib
systemctl enable --now postgresql

DB_PASS="$(openssl rand -hex 24)"
sudo -u postgres psql -v ON_ERROR_STOP=1 <<SQL
CREATE USER robforum WITH PASSWORD '${DB_PASS}';
CREATE DATABASE robforum OWNER robforum ENCODING 'UTF8';
SQL
printf '请保存数据库密码：%s\n' "$DB_PASS"
```

如果 `robforum` 用户或数据库已经存在，不要重复创建，直接使用原密码。

## 3. 解压新版、安装依赖并迁移完整数据

把部署包上传到 `/tmp/robforum-postgresql.tar.gz`，然后执行：

```bash
set -Eeuo pipefail
systemctl stop robforum 2>/dev/null || true
cd /www/wwwroot
if [ -d robforum ]; then mv robforum "robforum-code-backup-$(date +%Y%m%d-%H%M%S)"; fi
install -d -m 755 /www/wwwroot/robforum
tar -xzf /tmp/robforum-postgresql.tar.gz -C /www/wwwroot/robforum
cd /www/wwwroot/robforum
npm ci --include=dev

export DATABASE_URL="postgresql://robforum:这里替换为数据库密码@127.0.0.1:5432/robforum"
export SQLITE_PATH="/www/robforum-data/robforum.db"
npm run migrate:postgres
npm run build:linux
```

迁移末尾必须显示 `MIGRATION_OK`，并检查 `users`、`posts`、`messages` 的 SQLite 与 PostgreSQL 数量。

## 4. systemd 服务

编辑 `/etc/systemd/system/robforum.service`：

```ini
[Unit]
Description=RobForum Production Server
After=network.target postgresql.service
Requires=postgresql.service

[Service]
Type=simple
User=www
Group=www
WorkingDirectory=/www/wwwroot/robforum
Environment=NODE_ENV=production
Environment=ROBFORUM_COOKIE_SECURE=true
Environment=DATABASE_URL=postgresql://robforum:这里替换为数据库密码@127.0.0.1:5432/robforum
Environment=PG_POOL_MAX=20
ExecStart=/usr/bin/npm run start:linux -- --hostname 127.0.0.1 --port 18080
Restart=always
RestartSec=3
TimeoutStopSec=20

[Install]
WantedBy=multi-user.target
```

启动并检查：

```bash
chown -R www:www /www/wwwroot/robforum
systemctl daemon-reload
systemctl enable --now robforum
sleep 3
curl -fsS http://127.0.0.1:18080/api/health
journalctl -u robforum -n 80 --no-pager
```

健康接口应返回 `"ok":true`、`"database":"postgresql"` 和正确用户/帖子数。

## 5. Nginx

域名 `robforum.cn` 必须反向代理到 `127.0.0.1:18080`，不要配置另一份静态站点根目录：

```nginx
location / {
    proxy_pass http://127.0.0.1:18080;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Real-IP $remote_addr;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_buffering off;
}
```

```bash
nginx -t
systemctl reload nginx
curl -fsS https://robforum.cn/api/health
```

确认新版与数据正常后，再自行清理旧代码备份；不要删除 `/www/robforum-data/robforum.db` 和 `/www/robforum-backups`。
