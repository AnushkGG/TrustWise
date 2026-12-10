#!/usr/bin/env bash
# Build and (re)start TrustWise in production on this server.
# Extra arguments are passed to `docker compose up` (e.g. --force-recreate).
set -euo pipefail
cd "$(dirname "$0")/.."

if [ ! -f .env ]; then
  echo "Missing .env: copy setup/.env.example to .env and fill it in." >&2
  exit 1
fi

compose() {
  docker compose --env-file .env -f setup/docker-compose.yml -f setup/docker-compose.prod.yml "$@"
}

git pull --ff-only || echo "(git pull skipped)"
compose up -d --build "$@"
compose ps
