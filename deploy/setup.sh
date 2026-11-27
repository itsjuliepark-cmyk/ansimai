#!/bin/sh
# One-time setup of the pilot server on a fresh Ubuntu 24.04 machine (AWS EC2 or Lightsail, US region, encrypted disk).
# Run as root from the repository folder:   sudo sh deploy/setup.sh pilot.example.org
# Installs Node 24 and Caddy (automatic HTTPS), creates the ansim user and folders, installs the app under /opt/ansim,
# and sets up the service and a daily backup. It does not create secrets: fill /etc/ansim/ansim.env afterwards
# (docs/DEPLOY.md, step 4), then start the service.
set -eu
DOMAIN="${1:?usage: sudo sh deploy/setup.sh <domain, e.g. pilot.example.org>}"
SRC="$(cd "$(dirname "$0")/.." && pwd)"

echo "== packages"
apt-get update -y
apt-get install -y ca-certificates curl gnupg debian-keyring debian-archive-keyring apt-transport-https ufw unattended-upgrades sqlite3
# Node 24 from NodeSource
if ! command -v node >/dev/null || [ "$(node -p 'process.versions.node.split(".")[0]')" -lt 24 ]; then
  curl -fsSL https://deb.nodesource.com/setup_24.x | bash -
  apt-get install -y nodejs
fi
# Caddy from its official repository (HTTPS certificates are obtained and renewed automatically)
if ! command -v caddy >/dev/null; then
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' > /etc/apt/sources.list.d/caddy-stable.list
  apt-get update -y && apt-get install -y caddy
fi
dpkg-reconfigure -f noninteractive unattended-upgrades

echo "== firewall: ssh, http (for the certificate), https"
ufw allow OpenSSH && ufw allow 80/tcp && ufw allow 443/tcp && ufw --force enable

echo "== user and folders"
id ansim >/dev/null 2>&1 || useradd --system --home /var/lib/ansim --shell /usr/sbin/nologin ansim
install -d -o ansim -g ansim -m 700 /var/lib/ansim /var/backups/ansim
install -d -o root -g ansim -m 750 /etc/ansim
[ -f /etc/ansim/ansim.env ] || install -o root -g ansim -m 640 "$SRC/deploy/ansim.env.example" /etc/ansim/ansim.env

echo "== app"
mkdir -p /opt/ansim
# the app only (no local data, no git history); .data is never copied
tar -C "$SRC" --exclude=.git --exclude=.data --exclude=node_modules --exclude=evals/page -cf - . | tar -C /opt/ansim -xf -
cd /opt/ansim && npm ci --omit=dev
chown -R root:root /opt/ansim

echo "== service, backup, https"
install -m 644 /opt/ansim/deploy/ansim.service /etc/systemd/system/ansim.service
install -m 644 /opt/ansim/deploy/ansim-backup.service /etc/systemd/system/ansim-backup.service
install -m 644 /opt/ansim/deploy/ansim-backup.timer /etc/systemd/system/ansim-backup.timer
sed "s/{DOMAIN}/$DOMAIN/" /opt/ansim/deploy/Caddyfile > /etc/caddy/Caddyfile
systemctl daemon-reload
systemctl enable ansim ansim-backup.timer caddy
systemctl restart caddy
systemctl start ansim-backup.timer

echo
echo "Done. Next (docs/DEPLOY.md):"
echo "  1. fill /etc/ansim/ansim.env (keys, LLM terms record, contact, pilot end date, consent version)"
echo "  2. sudo /opt/ansim/deploy/ansimctl check   (must print ok (production))"
echo "  3. sudo systemctl start ansim   and open https://$DOMAIN/healthz"
