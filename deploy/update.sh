#!/usr/bin/env bash
# For an existing Sellers King ERP installation with its original Compose volume.
set -euo pipefail
cd "$(dirname "$0")/.."
umask 077
docker compose config --quiet
container=$(docker compose ps -q erp)
if [[ -z "$container" ]]; then
  echo 'No running ERP container found. Check your project directory and Compose project.' >&2
  exit 1
fi
dest=$(mktemp -d "$HOME/sellersking-backup-XXXXXXXX")
snapshot=$(docker compose exec -T erp node - < deploy/snapshot.js)
[[ "$snapshot" == /state/migration-*/erp.sqlite ]]
docker cp "$container:$snapshot" "$dest/erp.sqlite"
chmod 600 "$dest/erp.sqlite"
test -s "$dest/erp.sqlite"
echo "Verified database backup (sessions omitted) saved to $dest/erp.sqlite"
docker compose up -d --build --no-deps --wait erp
docker compose exec -T erp node -e '
  fetch("http://127.0.0.1:3000/healthz").then(async response=>{
    if(!response.ok || !(await response.json()).ok) throw Error("ERP health check failed")
    console.log("ERP healthy")
  })'
