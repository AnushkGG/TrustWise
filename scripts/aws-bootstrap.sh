#!/usr/bin/env bash
# One-time setup for a fresh Ubuntu 22.04/24.04 server (AWS EC2 or Lightsail).
#   bash scripts/aws-bootstrap.sh
set -euo pipefail

if ! command -v docker >/dev/null 2>&1; then
  curl -fsSL https://get.docker.com | sudo sh
fi
sudo usermod -aG docker "$USER"

# 2 GB swap as a safety net: Chromium and image builds can spike memory.
if ! sudo swapon --show | grep -q '/swapfile'; then
  sudo fallocate -l 2G /swapfile
  sudo chmod 600 /swapfile
  sudo mkswap /swapfile
  sudo swapon /swapfile
  echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab >/dev/null
fi

echo "Done. Log out and back in so 'docker' works without sudo, then run scripts/deploy.sh."
