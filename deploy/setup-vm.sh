#!/bin/sh
# One-time setup on the VM (Debian or Ubuntu): sh setup-vm.sh
set -e

if ! command -v docker >/dev/null; then
  curl -fsSL https://get.docker.com | sudo sh
fi
sudo usermod -aG docker "$USER"

# 1 GB of RAM is not enough for Node, Caddy and an image pull at the same time.
if [ ! -f /swapfile ]; then
  sudo fallocate -l 2G /swapfile
  sudo chmod 600 /swapfile
  sudo mkswap /swapfile
  sudo swapon /swapfile
  echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
fi

mkdir -p ~/nextpress
echo "Done. Log out and in again so that docker works without sudo."
