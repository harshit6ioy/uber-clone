#!/usr/bin/env bash
# One-time setup for RideX on a fresh Ubuntu 24.04 server (AWS Lightsail or EC2).
# Installs Node 22, PM2 and Caddy, downloads the app, asks for your Neon URLs,
# builds everything and serves it over HTTPS. Safe to run again.
#
#   curl -fsSLO https://raw.githubusercontent.com/harshit6ioy/uber-clone/main/deploy/aws/setup.sh
#   bash setup.sh
set -euo pipefail

REPO_URL="${REPO_URL:-https://github.com/harshit6ioy/uber-clone.git}"
APP_DIR="${APP_DIR:-$HOME/ridex}"
ENV_FILE="$APP_DIR/.env"

step() { printf '\n\033[1;32m==> %s\033[0m\n' "$*"; }
ask() { # ask "Question" VAR → reads from the keyboard even when piped
  local answer=""
  while [ -z "$answer" ]; do read -rp "$1 " answer </dev/tty; done
  printf -v "$2" '%s' "$answer"
}

step "1/8 Swap space (lets small servers build Next.js without running out of memory)"
# Aim for at least ~4 GB of swap. If a smaller /swapfile exists, replace it.
SWAP_MB="$(awk '/^SwapTotal/ {print int($2 / 1024)}' /proc/meminfo)"
if [ "$SWAP_MB" -lt 3500 ]; then
  if sudo swapon --show=NAME --noheadings | grep -qx /swapfile; then sudo swapoff /swapfile; fi
  sudo rm -f /swapfile
  sudo fallocate -l 4G /swapfile || sudo dd if=/dev/zero of=/swapfile bs=1M count=4096 status=none
  sudo chmod 600 /swapfile
  sudo mkswap /swapfile >/dev/null
  sudo swapon /swapfile
  grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab >/dev/null
fi
free -h | sed -n '1,3p'

step "2/8 System packages"
sudo apt-get update -y
sudo apt-get install -y git curl ca-certificates gnupg openssl debian-keyring debian-archive-keyring apt-transport-https

step "3/8 Node.js 22"
if ! node -v 2>/dev/null | grep -q '^v22\.'; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
  sudo apt-get install -y nodejs
fi
node -v
command -v pm2 >/dev/null || sudo npm install -g pm2

step "4/8 Caddy (HTTPS)"
if ! command -v caddy >/dev/null; then
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' |
    sudo gpg --dearmor --yes -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' |
    sudo tee /etc/apt/sources.list.d/caddy-stable.list >/dev/null
  sudo apt-get update -y
  sudo apt-get install -y caddy
fi

step "5/8 Download RideX"
if [ -d "$APP_DIR/.git" ]; then
  git -C "$APP_DIR" pull --ff-only
else
  git clone "$REPO_URL" "$APP_DIR"
fi
cd "$APP_DIR"

step "6/8 Settings (.env)"
PUBLIC_IP="$(curl -fsS https://checkip.amazonaws.com | tr -d '[:space:]')"
# No domain? <ip-with-dashes>.sslip.io always points at this server's IP.
DOMAIN="${DOMAIN:-${PUBLIC_IP//./-}.sslip.io}"
ADMIN_PASSWORD=""
if [ ! -f "$ENV_FILE" ]; then
  echo "Paste your two Neon connection strings (Neon Console → Connect)."
  ask "DATABASE_URL (Connection pooling ON, host has -pooler):" DATABASE_URL
  ask "DIRECT_URL   (Connection pooling OFF):" DIRECT_URL
  ADMIN_PASSWORD="$(openssl rand -hex 8)"
  REPO_PAGE="${REPO_URL%.git}"
  umask 077
  cat >"$ENV_FILE" <<EOF
# Written by deploy/aws/setup.sh. Keep private.
DATABASE_URL="$DATABASE_URL"
DIRECT_URL="$DIRECT_URL"

NEXTAUTH_URL="https://$DOMAIN"
NEXTAUTH_SECRET="$(openssl rand -hex 32)"
SEED_ADMIN_PASSWORD="$ADMIN_PASSWORD"

# Browser and Next.js reach the socket server through Caddy / localhost.
NEXT_PUBLIC_SOCKET_URL="https://$DOMAIN"
SOCKET_INTERNAL_URL="http://localhost:4000"
SOCKET_INTERNAL_SECRET="$(openssl rand -hex 32)"
SOCKET_JWT_SECRET="$(openssl rand -hex 32)"
CORS_ORIGIN="https://$DOMAIN"

NOMINATIM_USER_AGENT="RideX-demo/1.0 ($REPO_PAGE)"
NOMINATIM_COUNTRY_CODES="in"
EOF
  umask 022
  echo "Saved $ENV_FILE"
else
  echo "Keeping existing $ENV_FILE"
  DOMAIN="$(sed -n 's/^NEXTAUTH_URL="https:\/\/\(.*\)"$/\1/p' "$ENV_FILE")"
fi

step "7/8 Install, set up the database, build (5-10 minutes on a small server)"
npm ci
npx prisma migrate deploy
npx prisma db seed
# Bigger Node heap for the build (swap backs it).
NODE_OPTIONS="--max-old-space-size=3072" npm run build
# PM2 remembers an app's old start command on reload, so register the socket server afresh.
pm2 delete ridex-socket >/dev/null 2>&1 || true
pm2 startOrReload deploy/aws/ecosystem.config.cjs --update-env
pm2 save
sudo env PATH="$PATH" pm2 startup systemd -u "$(whoami)" --hp "$HOME" >/dev/null

step "8/8 HTTPS for $DOMAIN"
sed "s/__DOMAIN__/$DOMAIN/" deploy/aws/Caddyfile.template | sudo tee /etc/caddy/Caddyfile >/dev/null
sudo systemctl enable caddy >/dev/null 2>&1 || true
sudo systemctl restart caddy

echo "Waiting for the HTTPS certificate (up to 2 minutes)..."
LIVE=no
for _ in $(seq 1 30); do
  if curl -fsS "https://$DOMAIN/api/health" >/dev/null 2>&1; then
    LIVE=yes
    break
  fi
  sleep 4
done

if [ "$LIVE" = yes ]; then
  printf '\n\033[1;32mRideX is live: https://%s\033[0m\n' "$DOMAIN"
else
  printf '\n\033[1;33mThe app is running, but https://%s did not answer yet.\033[0m\n' "$DOMAIN"
  echo "Check that port 443 (HTTPS) is open in the Lightsail Networking tab, then run:"
  echo "  sudo systemctl restart caddy && sudo journalctl -u caddy -n 30"
fi
[ -n "$ADMIN_PASSWORD" ] || ADMIN_PASSWORD="$(sed -n 's/^SEED_ADMIN_PASSWORD="\(.*\)"$/\1/p' "$ENV_FILE")"
echo "Admin login: admin@ridex.dev / $ADMIN_PASSWORD   (write this down)"
echo "Demo logins: rider@ridex.dev, driver.bike@ridex.dev ... / Password@123"
echo "Health check: curl https://$DOMAIN/api/health"
