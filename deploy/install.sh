#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
project=sellers-king-erp
port=${ERP_PORT:-18371}
[[ "$port" =~ ^[1-9][0-9]{3,4}$ && "$port" -le 65535 ]] || exit 1
docker compose version
docker info >/dev/null
containers=$(docker ps -aq --filter "label=com.docker.compose.project=$project")
volumes=$(docker volume ls -q)
networks=$(docker network ls --format '{{.Name}}')
listeners=$(ss -H -ltn "sport = :$port")
if [[ -e .env || -n "$containers" || -n "$listeners" ]] ||
   grep -Fxq "${project}_state" <<< "$volumes" ||
   grep -Fxq "${project}_default" <<< "$networks"; then
  echo 'Existing project, volume, .env or port detected. Stopping without changing anything.' >&2
  exit 1
fi
umask 077
set -C
printf 'PUBLIC_ORIGIN=https://sellerskingerp.shonku.site\nERP_PORT=%s\n' "$port" > .env
unset ERP_PORT PUBLIC_ORIGIN
compose=(docker compose -p "$project" -f compose.yaml --env-file .env)
"${compose[@]}" config --quiet
"${compose[@]}" up -d --build --wait erp
curl -fsS "http://127.0.0.1:$port/healthz"
printf '\nReady for reverse proxy at http://127.0.0.1:%s\n' "$port"
