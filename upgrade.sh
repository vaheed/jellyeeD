#!/bin/bash
# Usage: ./upgrade.sh 12.5     Backs up, upgrades, checks, and goes back by itself if the new version does not work.
set -euo pipefail
cd "$(dirname "$(readlink -f "$0")")"
NEW=${1:-}; UNIT=.env; DATA=data/jellyfin; BK=backups; URL=http://127.0.0.1:18097
[[ $NEW =~ ^[0-9]+\.[0-9]+(\.[0-9]+)?$ ]] || { echo "Usage: ./upgrade.sh VERSION (for example 12.5)"; exit 1; }
get() { sed -n "s/^$1=//p" $UNIT | tail -1 | tr -d "\"'"; }
OLD=$(get JELLYFIN_VERSION); SITE=$(get SITE_HOST)
[ -n "$OLD" ] || { echo "JELLYFIN_VERSION is missing in .env"; exit 1; }
[ "$(printf '%s\n' "$OLD" "$NEW" | sort -V | tail -1)" = "$NEW" ] || { echo "$NEW is older than $OLD. Going to an older version is not safe."; exit 1; }
echo "Upgrading $OLD to $NEW. Downloading first, Jellyfin keeps running."
docker pull -q "jellyfin/jellyfin:$NEW"
# Waits for the real server, not its loading page. The first start of a new version may update the database.
healthy() { for i in $(seq 300); do V=$(curl -s -m 5 $URL/System/Info/Public | grep -oP '"Version":"\K[^"]+' || true); [[ $V == "$1"* ]] && curl -sf -m 10 -o /dev/null $URL/web/index.html && return 0; sleep 2; done; return 1; }
mkdir -p -m 700 $BK; F=$BK/before-$NEW-$(date +%Y%m%d-%H%M%S).tar.gz
echo "Stopping Jellyfin and saving a backup to $F"
trap 'docker compose up -d jellyfin' ERR
docker compose stop jellyfin
tar czf "$F" -C "$DATA" --exclude=./metadata --exclude=./log .   # posters are left out, they can be downloaded again
trap - ERR
sed -i "s|^JELLYFIN_VERSION=.*|JELLYFIN_VERSION=$NEW|" $UNIT; docker compose up -d jellyfin || true
if healthy "$NEW"; then
  echo "Done. Jellyfin $NEW is running."
  docker compose restart customize; sleep 3   # puts our login page look back
  curl -s -k -H "Host: $SITE" https://127.0.0.1/web/ | grep -q custom/live.js && echo "Farsi button: OK" || echo "WARNING: the Farsi button is missing. See README.md."
  PAGE=$(curl -s -k -H "Host: $SITE" https://127.0.0.1/web/ || true); LOST=""
  for f in theme.css look.js home.css home.js names.js details.css details.js; do
    [[ $PAGE == *"custom/$f"* ]] && curl -sfk -o /dev/null -H "Host: $SITE" "https://127.0.0.1/custom/$f" || LOST="$LOST $f"
  done
  [ -z "$LOST" ] && echo "Theme, home page and comments: OK" || echo "WARNING: missing on the page:$LOST. See \"Theme, home page and comments\" in README.md."
  curl -sf -o /dev/null http://127.0.0.1:18098/signup && echo "Signup page: OK" || echo "WARNING: signup page does not answer."
else
  echo "Jellyfin $NEW did not start. Going back to $OLD."
  docker compose stop jellyfin || true
  find $DATA -mindepth 1 -maxdepth 1 ! -name metadata ! -name log -exec rm -rf {} +
  tar xzf "$F" -C $DATA --same-owner
  sed -i "s|^JELLYFIN_VERSION=.*|JELLYFIN_VERSION=$OLD|" $UNIT; docker compose up -d jellyfin
  healthy "$OLD" && echo "Jellyfin $OLD is running again. Nothing was lost." || echo "Jellyfin is still not running. Check: docker compose logs --tail 50 jellyfin"
  exit 1
fi
