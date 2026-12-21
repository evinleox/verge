#!/usr/bin/env bash
set -euo pipefail

echo "============================================"
echo "  VERGE — One-Command Deployment Installer  "
echo "============================================"

if ! command -v docker >/dev/null 2>&1; then
  echo "Error: Docker is required. Please install Docker first."
  exit 1
fi

echo ""
echo "Select access mode:"
echo "  1) Intranet IP (HTTP, e.g. http://192.168.1.50:3000)"
echo "  2) Extranet Domain (Automatic HTTPS via Let's Encrypt)"
read -rp "Choice [1]: " MODE
MODE="${MODE:-1}"

JWT_SECRET=$(openssl rand -hex 32 2>/dev/null || head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n')

if [ "$MODE" = "2" ]; then
  read -rp "Enter your HTTPS domain (e.g. review.company.com): " DOMAIN
  VERGE_SITE="$DOMAIN"
  VERGE_HTTP_PORT=80
  VERGE_HTTPS_PORT=443
  PUBLIC_URL="https://${DOMAIN}"
else
  DEFAULT_IP=$(hostname -I 2>/dev/null | awk '{print $1}' || echo "localhost")
  read -rp "Enter server IP or hostname [${DEFAULT_IP}]: " HOST_IP
  HOST_IP="${HOST_IP:-$DEFAULT_IP}"
  read -rp "Enter HTTP port [3000]: " HTTP_PORT
  HTTP_PORT="${HTTP_PORT:-3000}"
  VERGE_SITE=":80"
  VERGE_HTTP_PORT="$HTTP_PORT"
  VERGE_HTTPS_PORT=8443
  PUBLIC_URL="http://${HOST_IP}:${HTTP_PORT}"
fi

cat > .env <<EOF
VERGE_SITE=${VERGE_SITE}
VERGE_HTTP_PORT=${VERGE_HTTP_PORT}
VERGE_HTTPS_PORT=${VERGE_HTTPS_PORT}
PUBLIC_URL=${PUBLIC_URL}
JWT_SECRET=${JWT_SECRET}
ADMIN_INITIAL_PASSWORD=
SMTP_HOST=mailpit
SMTP_PORT=1025
SMTP_USER=
SMTP_PASS=
SMTP_FROM=no-reply@company.com
SMTP_TLS=false
SMTP_TEST_RECIPIENT=
EOF

echo ""
echo "Generated .env -> ${PUBLIC_URL}"
echo "Starting VERGE stack..."
docker compose up -d --build

echo ""
echo "VERGE is running at: ${PUBLIC_URL}"
echo "Check first-boot random admin password with: docker compose logs backend"
