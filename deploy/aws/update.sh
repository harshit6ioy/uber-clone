#!/usr/bin/env bash
# Deploy the latest code from GitHub: bash ~/ridex/deploy/aws/update.sh
set -euo pipefail
cd "${APP_DIR:-$HOME/ridex}"
git pull --ff-only
npm ci
npx prisma migrate deploy
NODE_OPTIONS="--max-old-space-size=3072" npm run build
# PM2 remembers an app's old start command on reload, so register the socket server afresh.
pm2 delete ridex-socket >/dev/null 2>&1 || true
pm2 startOrReload deploy/aws/ecosystem.config.cjs --update-env
pm2 save
echo "Updated. Status:"
pm2 status
