#!/usr/bin/env bash
# Deploy the latest code from GitHub: bash ~/ridex/deploy/aws/update.sh
set -euo pipefail
cd "${APP_DIR:-$HOME/ridex}"
git pull --ff-only
npm ci
npx prisma migrate deploy
NODE_OPTIONS="--max-old-space-size=3072" RIDEX_SKIP_TYPECHECK=1 npm run build
pm2 reload deploy/aws/ecosystem.config.cjs --update-env
pm2 save
echo "Updated. Status:"
pm2 status
