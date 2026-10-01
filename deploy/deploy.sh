#!/bin/bash
# Run on the EC2 server to pull latest code and restart
# Usage: bash /home/ubuntu/app/deploy/deploy.sh

set -e

APP_DIR="/home/ubuntu/app"

echo "=== Pulling latest code ==="
cd $APP_DIR
git pull origin main

echo "=== Installing dependencies ==="
cd backend
npm install --production=false

echo "=== Building ==="
npm run build

echo "=== Restarting PM2 ==="
pm2 restart unityhub-api

echo "=== Done! ==="
pm2 status
