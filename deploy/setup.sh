#!/bin/bash
# Run this ONCE on a fresh Ubuntu 22.04 EC2 instance
# Usage: bash setup.sh

set -e

echo "=== 1. System update ==="
sudo apt-get update && sudo apt-get upgrade -y

echo "=== 2. Install Node.js 20 ==="
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt-get install -y nodejs

echo "=== 3. Install PM2 ==="
sudo npm install -g pm2

echo "=== 4. Install Nginx ==="
sudo apt-get install -y nginx

echo "=== 5. Install Git ==="
sudo apt-get install -y git

echo "=== 6. Create log directory ==="
sudo mkdir -p /var/log/unityhub
sudo chown $USER:$USER /var/log/unityhub

echo "=== 7. Clone repository ==="
cd /home/ubuntu
git clone https://github.com/ranjithcommunn/cricket_game_event_app.git app
cd app/backend

echo "=== 8. Create .env (fill in values manually after this script) ==="
cp .env.example .env
echo ""
echo ">>> EDIT /home/ubuntu/app/backend/.env with your real values <<<"
echo ">>> Run: nano /home/ubuntu/app/backend/.env"
echo ""

echo "=== 9. Install dependencies and build ==="
npm install
npm run build

echo "=== 10. PM2 startup (auto-start on server reboot) ==="
pm2 startup systemd -u ubuntu --hp /home/ubuntu
echo "Run the 'sudo env ...' command shown above, then:"
echo "  cd /home/ubuntu/app/backend && pm2 start ecosystem.config.js && pm2 save"

echo "=== 11. Configure Nginx ==="
sudo cp /home/ubuntu/app/deploy/nginx.conf /etc/nginx/sites-available/unityhub
sudo ln -sf /etc/nginx/sites-available/unityhub /etc/nginx/sites-enabled/unityhub
sudo rm -f /etc/nginx/sites-enabled/default
sudo nginx -t && sudo systemctl restart nginx

echo "=== Done! Server setup complete. ==="
