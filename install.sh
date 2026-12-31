#!/bin/bash
# Prepares this folder and starts everything. Safe to run again: it never replaces your data, settings or channel list.
set -euo pipefail
cd "$(dirname "$(readlink -f "$0")")"
[ "$(id -u)" = 0 ] || { echo "Run this as root."; exit 1; }
[ -f .env ] || { cp .env.example .env; chmod 600 .env; echo "Created .env. Fill it in, then run ./install.sh again."; exit 0; }
get() { sed -n "s/^$1=//p" .env | tail -1 | tr -d "\"'"; }
SITE=$(get SITE_HOST); CERT=$(get CERT_NAME); JF=$(get JELLYFIN_UID); SU=$(get SIGNUP_UID); JF=${JF:-998}; SU=${SU:-997}
[ -n "$SITE" ] && [ "$SITE" != jellyfin.example.com ] || { echo "Set SITE_HOST in .env first."; exit 1; }
[ -d "$(get MEDIA_CHECK)" ] || { echo "MEDIA_CHECK in .env is not a folder: $(get MEDIA_CHECK)"; exit 1; }
docker compose config -q

mkdir -p data/jellyfin/config data/cache data/signup backups /var/www/certbot
chmod 700 backups data/signup
[ -d data/cache/omdb ] || install -d -o "$JF" -g "$JF" data/cache/omdb   # Jellyfin writes the ratings here, customize reads them
for f in config/*.xml; do [ -e "data/jellyfin/$f" ] || cp "$f" "data/jellyfin/$f"; done
[ -e customize/tv-channels.txt ] || cp customize/tv-channels.example.txt customize/tv-channels.txt
for d in "data/jellyfin:$JF" "data/cache:$JF" "data/signup:$SU"; do
  [ "$(stat -c %u "${d%%:*}")" = "${d##*:}" ] || chown -R "${d##*:}:${d##*:}" "${d%%:*}"
done

if [ ! -s data/signup/jellyfin.key ]; then
  docker compose up -d jellyfin
  cat <<T

Jellyfin is running for this server only, so nobody else can take the admin account.
  1. On your computer:  ssh -L 18097:127.0.0.1:18097 root@THIS-SERVER
     then open http://127.0.0.1:18097 and finish the setup. Your media is in $(get MEDIA_PATH).
  2. In Jellyfin open Dashboard, API Keys, and make a key named "signup".
T
  [ -t 0 ] || { echo "  3. Run ./install.sh again in a terminal and paste the key."; exit 0; }
  read -rsp "  3. Paste the key here (it stays hidden), or press Enter to do it later: " KEY; echo
  [ -n "$KEY" ] || exit 0
  [[ $KEY =~ ^[0-9a-f]{32}$ ]] || { echo "That is not a Jellyfin API key."; exit 1; }
  (umask 077; printf %s "$KEY" > data/signup/jellyfin.key)
  chown "$SU:$SU" data/signup/jellyfin.key; chmod 400 data/signup/jellyfin.key
fi

if [ ! -e "/etc/letsencrypt/live/$CERT/fullchain.pem" ]; then
  echo "There is no certificate for $CERT yet. See \"Certificate\" in README.md, then run ./install.sh again."; exit 1
fi
docker compose up -d --build
if [ -d /run/systemd/system ]; then
  sed "s|@FOLDER@|$PWD|" host/jellyfin.service > /etc/systemd/system/jellyfin.service
  systemctl daemon-reload; systemctl enable -q jellyfin
fi
echo "Ready: https://$SITE"
