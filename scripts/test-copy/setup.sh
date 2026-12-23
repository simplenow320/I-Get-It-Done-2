#!/usr/bin/env bash
# I GET IT DONE TEST COPY setup. Runs the backend on THIS computer only, against
# a LOCAL throwaway database, with fake users. It never points at live data and
# never uses real voice providers or payments: no keys for those are set here.
#
# One command:   bash scripts/test-copy/setup.sh
# Stop it with:  bash scripts/test-copy/stop.sh
#
# Database: default is a local Postgres from embedded-postgres (zero cost). Or
# set TESTCOPY_DATABASE_URL to a localhost Postgres you already run (anything
# that is not 127.0.0.1 / localhost is refused, so live data is never touched).
set -euo pipefail
HERE="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$HERE"
ENVF="$HERE/.env.testcopy"
PORT="${TESTCOPY_PORT:-8074}"
say(){ printf "\n\033[1m%s\033[0m\n" "$*"; }
rnd(){ node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"; }

say "1/6  Checking Node and pnpm"
command -v node >/dev/null 2>&1 || { echo "Install Node LTS from https://nodejs.org, then run again."; exit 1; }
NV=$(node -p "process.versions.node.split('.')[0]")
[ "$NV" -ge 20 ] || { echo "Node $NV is too old. Install Node LTS, then run again."; exit 1; }
PNPM="pnpm"; command -v pnpm >/dev/null 2>&1 || PNPM="npx -y pnpm@10"
echo "Node $(node -v) is good."

say "2/6  Local test database"
if [ -n "${TESTCOPY_DATABASE_URL:-}" ]; then
  case "$TESTCOPY_DATABASE_URL" in
    *127.0.0.1*|*localhost*) DBURL="$TESTCOPY_DATABASE_URL" ;;
    *) echo "TESTCOPY_DATABASE_URL must be a localhost database. Stopping to protect live data."; exit 1 ;;
  esac
  echo "Using the localhost database you provided."
else
  if [ ! -d "$HERE/node_modules/embedded-postgres" ]; then
    echo "Installing embedded-postgres (first run only)..."
    npm i --no-save embedded-postgres >/dev/null 2>&1
  fi
  nohup node "$HERE/scripts/test-copy/db.mjs" up > "$HERE/scripts/test-copy/.db.log" 2>&1 &
  echo $! > "$HERE/scripts/test-copy/.db.pid"
  for i in $(seq 1 60); do DBURL=$(head -n1 "$HERE/scripts/test-copy/.db.log" 2>/dev/null || true); [ -n "$DBURL" ] && break; sleep 1; done
  [ -n "${DBURL:-}" ] || { echo "Local database did not start. See scripts/test-copy/.db.log"; exit 1; }
  echo "Local test database is up."
fi

if [ ! -f "$ENVF" ]; then
  say "Writing private .env.testcopy"
  umask 077
  cat > "$ENVF" <<ENV
DATABASE_URL=$DBURL
NODE_ENV=production
PORT=$PORT
JWT_SECRET=$(rnd)
# Voice transcription and payments are OFF: no keys here.
DEEPGRAM_API_KEY=
OPENAI_API_KEY=
REVENUECAT_WEBHOOK_SECRET=
REVENUECAT_SECRET_KEY=
ENV
  echo "Saved privately in .env.testcopy."
else
  say ".env.testcopy already exists (keeping it)"
  node -e "const fs=require('fs');const p='$ENVF';let s=fs.readFileSync(p,'utf8');s=s.replace(/^DATABASE_URL=.*$/m,'DATABASE_URL=$DBURL');fs.writeFileSync(p,s);"
fi
set -a; . "$ENVF"; set +a

say "3/6  Installing workspace"
$PNPM install --config.dangerouslyAllowAllBuilds=true

say "4/6  Building the empty test database"
$PNPM --filter @workspace/db run push-force

say "5/6  Building and starting the backend"
$PNPM --filter @workspace/api-server run build
nohup node --enable-source-maps artifacts/api-server/dist/index.mjs < /dev/null > "$HERE/testcopy.log" 2>&1 &
echo $! > "$HERE/testcopy.pid"
for i in $(seq 1 40); do code=$(curl -s -o /dev/null -w "%{http_code}" "http://localhost:$PORT/api/healthz" 2>/dev/null || true); [ "$code" = "200" ] && break; sleep 1; done
[ "${code:-}" = "200" ] || { echo "It did not start. Last lines of testcopy.log:"; tail -20 "$HERE/testcopy.log"; exit 1; }
echo "Running on http://localhost:$PORT"

say "6/6  Creating fake test users"
ACC="$HERE/test-accounts.txt"
if [ ! -f "$ACC" ]; then
  umask 077; : > "$ACC"
  mk(){ local u="$1"; local p="Testpass1!";
    curl -s -o /dev/null -H 'content-type: application/json' -X POST "http://localhost:$PORT/api/auth/register" \
      -d "{\"email\":\"$u@igid-test.dev\",\"password\":\"$p\"}"
    echo "$u@igid-test.dev  $p" >> "$ACC"; }
  mk usera; mk userb
fi

cat <<DONE

==============================================================
 I GET IT DONE TEST COPY (backend) IS RUNNING:  http://localhost:$PORT
 Fake users only. Voice transcription and payments are OFF.
 Test logins are in test-accounts.txt (private, this folder).
 Stop it:   bash scripts/test-copy/stop.sh
==============================================================
DONE
