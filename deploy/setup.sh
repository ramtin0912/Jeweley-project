#!/usr/bin/env bash
# Run from the app root in cPanel Terminal (or SSH):
#   bash setup.sh --seed     # first deploy: schema + demo catalog + admin user
#   bash setup.sh            # redeploy: schema only
set -euo pipefail
cd "$(dirname "$0")"

export PATH="/usr/local/bin:/usr/bin:/bin:/usr/local/sbin:/usr/sbin:/sbin:$PATH"

# cPanel puts the Node binaries in a per-application virtualenv, not on PATH.
if ! command -v node >/dev/null 2>&1; then
  app="$(basename "$PWD")"
  for activate in "$HOME/nodevenv/$app"/*/bin/activate "$HOME"/nodevenv/*/*/bin/activate; do
    if [ -f "$activate" ]; then
      # cPanel's activate script reads variables that may be unset; our shell runs
      # with `set -u`, so relax it just for the sourcing step.
      set +eu
      # shellcheck disable=SC1090,SC1091
      . "$activate" || true
      set -eu
      echo "activated: $activate"
      break
    fi
  done
fi

if ! command -v node >/dev/null 2>&1; then
  echo "ERROR: node not found. In cPanel → Setup Node.js App, create the app for '$PWD'"
  echo "       (Node 22, startup file app.js), then open a NEW Terminal tab and retry."
  exit 1
fi

if [ -f .env ]; then set -a; . ./.env; set +a; fi
: "${DATABASE_URL:?create .env with DATABASE_URL first}"

echo "node:   $(node --version)"
echo "npm:    $(npm --version)"
command -v df >/dev/null 2>&1 && echo "disk:   $(df -h . | tail -1 | awk '{print $4" free"}')"

echo "→ installing temporary CLI/deps (removed at the end; the app itself needs none)"
npm install --no-save --no-audit --no-fund \
  prisma@7 tsx dotenv bcryptjs "@prisma/client@7" @prisma/adapter-pg pg >/dev/null 2>&1

# Change ONLY the admin password (keeps the catalog intact). Usage:
#   1. set ADMIN_PASSWORD="<new>" in .env
#   2. bash setup.sh --password
if [ "${1:-}" = "--password" ]; then
  # Explicit password wins: bash setup.sh --password 'NewPass'
  PW="${2:-}"
  if [ -z "$PW" ]; then
    # Never pass the shell-sourced value here: bash expands $, ` and splits spaces,
    # which silently changes the password. Unset it so the Node script reads .env
    # literally instead.
    unset ADMIN_PASSWORD
    echo "→ using ADMIN_PASSWORD from .env (parsed literally)"
  else
    echo "→ using the password passed on the command line"
  fi
  echo "→ updating admin password (catalog untouched)"
  node prisma/set-admin-password.mjs ${PW:+"$PW"}
  echo "→ verifying the stored hash"
  node prisma/set-admin-password.mjs --check ${PW:+"$PW"}
  echo "→ cleaning temporary dependencies"
  rm -rf node_modules package-lock.json
  echo "→ restarting Passenger app"
  mkdir -p tmp && touch tmp/restart.txt
  echo "done."
  exit 0
fi

echo "→ applying migrations"
npx prisma migrate deploy

if [ "${1:-}" = "--seed" ]; then
  : "${ADMIN_PASSWORD:?set ADMIN_PASSWORD in .env before seeding}"
  echo "→ seeding demo catalog (resets catalog tables) and admin user"
  npx prisma db seed
fi

echo "→ cleaning temporary dependencies"
rm -rf node_modules package-lock.json

echo "→ restarting Passenger app"
mkdir -p tmp && touch tmp/restart.txt

echo "done."
