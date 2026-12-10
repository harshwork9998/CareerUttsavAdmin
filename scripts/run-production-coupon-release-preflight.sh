#!/usr/bin/env bash
# Read-only food coupon release preflight — operator-inspectable wrapper.
# Run from the deployed Admin tree after transferring this script + production-coupon-release-preflight.ts.
#
#   cd /var/www/careeruttsav/admin
#   chmod +x scripts/run-production-coupon-release-preflight.sh
#   scripts/run-production-coupon-release-preflight.sh
#
# Credentials: loaded only from .env.local inside the TypeScript entrypoint (not from the shell environment).
# Do not export DATABASE_URL in the shell before running — the script unsets it deliberately.

set -euo pipefail

ADMIN_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ADMIN_DIR"

if [[ -n "${DATABASE_URL:-}" ]]; then
  echo "Refusing: unset DATABASE_URL in the shell; credentials are read only from .env.local inside TS" >&2
  exit 1
fi
export DATABASE_URL=

TSX="${ADMIN_DIR}/node_modules/.bin/tsx"
if [[ ! -x "$TSX" ]]; then
  echo "Refusing: missing ${TSX} — deploy dependencies before preflight" >&2
  exit 1
fi

if [[ ! -f "${ADMIN_DIR}/scripts/production-coupon-release-preflight.ts" ]]; then
  echo "Refusing: scripts/production-coupon-release-preflight.ts not found" >&2
  exit 1
fi

if [[ ! -f "${ADMIN_DIR}/.env.local" ]]; then
  echo "Refusing: .env.local not found" >&2
  exit 1
fi

exec "$TSX" scripts/production-coupon-release-preflight.ts