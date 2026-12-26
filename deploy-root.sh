#!/usr/bin/env bash
set -Eeuo pipefail

APP=/www/wwwroot/robforum
DATA=/www/robforum-data
ENV_FILE=/etc/robforum.env
SERVICE=robforum
PORT=18080
STAMP="$(date +%Y%m%d-%H%M%S)"
SOURCE_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"

if [ "$(id -u)" -ne 0 ]; then
  echo "Run this script as root." >&2
  exit 1
fi

test -f "$SOURCE_DIR/package.json"
test -f "$SOURCE_DIR/migrate-sqlite-to-postgres.mjs"
test -f "$DATA/robforum.db"

echo "[1/7] Preparing PostgreSQL"
apt-get update
DEBIAN_FRONTEND=noninteractive apt-get install -y postgresql postgresql-contrib
systemctl enable --now postgresql

if [ -f "$ENV_FILE" ] && grep -q '^DATABASE_URL=.' "$ENV_FILE"; then
  DATABASE_URL="$(sed -n 's/^DATABASE_URL=//p' "$ENV_FILE" | tail -n1)"
elif [ -f /etc/robforum-sixseven.env ] && grep -q '^DATABASE_URL=.' /etc/robforum-sixseven.env; then
  DATABASE_URL="$(sed -n 's/^DATABASE_URL=//p' /etc/robforum-sixseven.env | tail -n1)"
else
  DB_PASS="$(openssl rand -hex 24)"
  if runuser -u postgres -- psql -tAc "SELECT 1 FROM pg_roles WHERE rolname='robforum'" | grep -qx 1; then
    runuser -u postgres -- psql -v ON_ERROR_STOP=1 -c "ALTER USER robforum WITH PASSWORD '$DB_PASS';"
  else
    runuser -u postgres -- psql -v ON_ERROR_STOP=1 -c "CREATE USER robforum WITH PASSWORD '$DB_PASS';"
  fi
  if ! runuser -u postgres -- psql -tAc "SELECT 1 FROM pg_database WHERE datname='robforum'" | grep -qx 1; then
    runuser -u postgres -- createdb -O robforum robforum
  fi
  DATABASE_URL="postgresql://robforum:${DB_PASS}@127.0.0.1:5432/robforum"
fi

echo "[2/7] Backing up the original SQLite database"
install -d -m 750 /www/robforum-backups
cp -a "$DATA/robforum.db" "/www/robforum-backups/robforum-$STAMP.db"

echo "[3/7] Installing dependencies and migrating all data"
cd "$SOURCE_DIR"
export DATABASE_URL
export SQLITE_PATH="$DATA/robforum.db"
export NEXT_PUBLIC_BASE_PATH=""
npm ci --include=dev
npm run migrate:postgres

echo "[4/7] Building the root-domain production app"
npm run build:linux
test -f "$SOURCE_DIR/.next/BUILD_ID"

echo "[5/7] Switching code while retaining the old release"
systemctl stop "$SERVICE" 2>/dev/null || true
if [ -d "$APP" ] && [ "$SOURCE_DIR" != "$APP" ]; then
  mv "$APP" "${APP}-backup-$STAMP"
fi
if [ "$SOURCE_DIR" != "$APP" ]; then
  mv "$SOURCE_DIR" "$APP"
fi
chown -R www:www "$APP"
chmod -R u=rwX,go=rX "$APP"

echo "[6/7] Installing an accessible Node runtime and starting the service"
NODE_EXEC="$(readlink -f "$(command -v node)")"
if [[ "$NODE_EXEC" == /root/* ]]; then
  NODE_SOURCE="$(dirname "$(dirname "$NODE_EXEC")")"
  NODE_PUBLIC="/opt/robforum-root-node-$(node -v | tr -d 'v')"
  if [ ! -x "$NODE_PUBLIC/bin/node" ]; then
    NODE_STAGE="${NODE_PUBLIC}.install-$STAMP"
    install -d -m 755 "$NODE_STAGE"
    cp -a "$NODE_SOURCE/." "$NODE_STAGE/"
    chmod -R a+rX "$NODE_STAGE"
    mv "$NODE_STAGE" "$NODE_PUBLIC"
  fi
  NODE_EXEC="$NODE_PUBLIC/bin/node"
fi

NEXT_EXEC="$APP/node_modules/next/dist/bin/next"
test -x "$NODE_EXEC"
test -f "$NEXT_EXEC"
test -f "$APP/.next/BUILD_ID"

printf '%s\n' \
  'NODE_ENV=production' \
  'ROBFORUM_COOKIE_SECURE=true' \
  'ROBFORUM_COOKIE_NAME=robforum_session' \
  'NEXT_PUBLIC_BASE_PATH=' \
  'PG_POOL_MAX=20' \
  "DATABASE_URL=$DATABASE_URL" > "$ENV_FILE"
chmod 600 "$ENV_FILE"

cat > "/etc/systemd/system/${SERVICE}.service" <<EOF
[Unit]
Description=RobForum Production Server
After=network.target postgresql.service

[Service]
Type=simple
User=www
Group=www
WorkingDirectory=$APP
EnvironmentFile=$ENV_FILE
ExecStart=$NODE_EXEC $NEXT_EXEC start -H 127.0.0.1 -p $PORT
Restart=always
RestartSec=3
TimeoutStopSec=20

[Install]
WantedBy=multi-user.target
EOF

systemctl daemon-reload
systemctl reset-failed "$SERVICE" || true
systemctl enable --now "$SERVICE"
sleep 4

echo "[7/7] Running health checks"
curl -fsS "http://127.0.0.1:${PORT}/api/health"
echo
nginx -t
systemctl reload nginx
curl -fsS -H 'Cache-Control: no-cache' "https://robforum.cn/api/health"
echo
echo "Root deployment completed: https://robforum.cn/"
echo "The original SQLite database and old application release were retained."
