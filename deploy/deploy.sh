#!/usr/bin/env bash
# Build DoJo and rsync dist/ to the Lightsail web root over SSH.
#
# Required env vars: DOJO_DEPLOY_HOST, DOJO_DEPLOY_USER, DOJO_DEPLOY_PATH
# Usage: deploy/deploy.sh [--dry-run] [--skip-build]
set -euo pipefail

dry_run=0
skip_build=0
for arg in "$@"; do
  case "$arg" in
    --dry-run) dry_run=1 ;;
    --skip-build) skip_build=1 ;;
    -h|--help) sed -n '2,5p' "$0"; exit 0 ;;
    *) echo "Unknown option: $arg (use --dry-run, --skip-build)" >&2; exit 2 ;;
  esac
done

for var in DOJO_DEPLOY_HOST DOJO_DEPLOY_USER DOJO_DEPLOY_PATH; do
  if [ -z "${!var:-}" ]; then
    echo "Missing required environment variable: $var" >&2
    exit 1
  fi
done

cd "$(dirname "$0")/.."

if [ "$skip_build" -eq 0 ]; then
  npm ci
  npm run build
fi

if [ ! -f dist/index.html ]; then
  echo "dist/index.html not found; run without --skip-build" >&2
  exit 1
fi

target="${DOJO_DEPLOY_USER}@${DOJO_DEPLOY_HOST}:${DOJO_DEPLOY_PATH%/}/"
# --delay-updates puts every file in place only after all are uploaded, so a
# visitor never gets an index.html that points at assets not yet there.
rsync_args=(-rlz --delete --delay-updates --human-readable --itemize-changes)
if [ "$dry_run" -eq 1 ]; then
  rsync_args+=(--dry-run)
fi

echo "rsync ${rsync_args[*]} dist/ $target"
rsync "${rsync_args[@]}" -e ssh dist/ "$target"
