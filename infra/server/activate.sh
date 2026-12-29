#!/usr/bin/env bash
# Puts one release of Swipe And Play live on the owner's server (docs/server.md). scripts/deploy-server.mjs copies this
# file into every release and runs it over ssh after the upload; the owner can run it by hand too, for a rollback:
#
#   bash ~/sites/swipeandplay/releases/<stamp>/activate.sh
#
# It points `current` at this release, builds its two images, starts the web container and then the review's (sudo docker
# compose), waits for the web container's /healthz to answer with this release's stamp, and keeps `previous` for a rollback. If the new
# release does not answer, `current` goes back and the previous release is started again. Then old releases go (the
# newest SAP_KEEP stay, and never `current` or `previous`) with Docker's dangling images.
# It never touches the Cloudflare Tunnel's config, ufw, SSH or anything outside ~/sites/swipeandplay and Docker.
set -euo pipefail

RELEASE_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd -P)"
STAMP="$(basename "$RELEASE_DIR")"
SITE_DIR="$(dirname "$(dirname "$RELEASE_DIR")")"
cd "$SITE_DIR"

# The release's public values: SAP_RELEASE, SAP_PORT, SAP_ENV_DIR, SAP_KEEP, the origins, SUPABASE_URL, R2_BUCKET.
set -a
. "$RELEASE_DIR/.env"
set +a
if [ "${SAP_RELEASE:-}" != "$STAMP" ]; then
  echo "activate: $RELEASE_DIR/.env names release ${SAP_RELEASE:-none}, not $STAMP" >&2
  exit 1
fi

for name in web.env review.env; do
  if ! sudo test -f "$SAP_ENV_DIR/$name"; then
    echo "activate: $SAP_ENV_DIR/$name is missing: the owner writes it once (docs/server.md, step 2)" >&2
    exit 1
  fi
done

compose() {
  local dir="$1"
  shift
  sudo docker compose --project-directory "$dir" -f "$dir/compose.yml" "$@"
}

health() {
  if command -v curl >/dev/null 2>&1; then
    curl -fsS --max-time 3 "http://127.0.0.1:$SAP_PORT/healthz" 2>/dev/null || true
  else
    compose current exec -T web node -e "fetch('http://127.0.0.1:8080/healthz').then((r) => r.text()).then((t) => console.log(t), () => {})" 2>/dev/null || true
  fi
}

answers() {
  local want="$1"
  for _ in $(seq 1 45); do
    if health | grep -q "\"release\":\"$want\""; then
      return 0
    fi
    sleep 2
  done
  return 1
}

PREVIOUS="$(readlink current 2>/dev/null || true)"
echo "activate: $STAMP (was ${PREVIOUS:-nothing})"
ln -sfn "releases/$STAMP" current.next
mv -Tf current.next current

# The site is away only while the web container itself is swapped: both images are built before anything stops, and web goes
# first and alone. Together, Docker starts the new web container only once the old review one has stopped too, and that one
# may take 2 minutes to finish the game it is checking.
if compose current build && compose current up -d web && compose current up -d --remove-orphans && answers "$STAMP"; then
  if [ -n "$PREVIOUS" ] && [ "$PREVIOUS" != "releases/$STAMP" ]; then
    ln -sfn "$PREVIOUS" previous.next
    mv -Tf previous.next previous
  fi
  echo "activate: $STAMP answers on http://127.0.0.1:$SAP_PORT/healthz"
else
  echo "activate: $STAMP did not come up; its web container's last lines:" >&2
  compose current logs --tail=40 web >&2 || true
  if [ -n "$PREVIOUS" ] && [ -d "$PREVIOUS" ]; then
    echo "activate: back to $PREVIOUS" >&2
    ln -sfn "$PREVIOUS" current.next
    mv -Tf current.next current
    compose current up -d --build --remove-orphans || true
  fi
  exit 1
fi

# Upkeep: the newest SAP_KEEP releases stay (never current or previous), and the images no release uses any more go.
KEEP="${SAP_KEEP:-5}"
NOW="$(readlink current 2>/dev/null || true)"
BEFORE="$(readlink previous 2>/dev/null || true)"
{ ls -1 releases | grep -E '^[0-9]{8}-[0-9]{6}' || true; } | sort | head -n "-$KEEP" | while read -r old; do
  if [ "releases/$old" = "$NOW" ] || [ "releases/$old" = "$BEFORE" ]; then
    continue
  fi
  echo "activate: removing the old release $old"
  rm -rf -- "releases/$old"
done
sudo docker image prune -f >/dev/null || true
echo "activate: done"
