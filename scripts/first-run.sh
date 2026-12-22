#!/usr/bin/env bash
# Starts VetNexa on any computer with Docker, from wherever this folder was copied.
#   bash scripts/first-run.sh            first time: creates .env, builds, starts and loads demo data
#   bash scripts/first-run.sh            later: just starts it again (data is kept)
# The first build downloads base images and takes about 20-40 minutes; later starts take seconds.
set -euo pipefail
cd "$(dirname "$0")/.."

step() { printf '\n\033[36m%s\033[0m\n' "$1"; }
fail() { printf '\033[31m%s\033[0m\n' "$1"; exit 1; }
random() { LC_ALL=C tr -dc 'A-Za-z0-9' < /dev/urandom | head -c "$1"; }

step '1. Checking Docker'
command -v docker > /dev/null || fail 'Docker is not installed. Install Docker Desktop (or Docker Engine) and run this again.'
docker info > /dev/null 2>&1 || fail 'Docker is installed but not running. Start Docker Desktop, wait until it is ready, and run this again.'

step '2. Checking the trained AI models'
[ -f services/ai/models/open-wound-check/open-wound-classifier.pt ] \
  || fail 'The AI models are missing from services/ai/models. Copy the complete submission folder, or run scripts/get-models.sh.'

step '3. Settings (.env)'
created=0
if [ -f .env ]; then
  echo 'Using the existing .env.'
else
  created=1
  port="${WEB_PORT:-8080}"
  sed -e "s|^PUBLIC_URL=.*|PUBLIC_URL=http://localhost:${port}|" \
      -e "s|^WEB_PORT=.*|WEB_PORT=${port}|" \
      -e "s|^MYSQL_PASSWORD=.*|MYSQL_PASSWORD=$(random 24)|" \
      -e "s|^MYSQL_ROOT_PASSWORD=.*|MYSQL_ROOT_PASSWORD=$(random 24)|" \
      -e "s|^MINIO_ROOT_PASSWORD=.*|MINIO_ROOT_PASSWORD=$(random 24)|" \
      -e "s|^JWT_SECRET=.*|JWT_SECRET=$(random 48)|" \
      -e "s|^AI_SERVICE_TOKEN=.*|AI_SERVICE_TOKEN=$(random 32)|" \
      -e "s|^SEED_DEMO_PASSWORD=.*|SEED_DEMO_PASSWORD=Demo$(random 10)7x|" \
      .env.example > .env
  # Its own Docker project, so this copy never shares a database with another VetNexa copy.
  echo "COMPOSE_PROJECT_NAME=${COMPOSE_PROJECT_NAME:-vetnexa-demo}" >> .env
  # Other host ports, if given (for example when another copy already uses the defaults).
  for key in MYSQL_PORT MINIO_PORT MINIO_CONSOLE_PORT MAILPIT_PORT; do
    value="${!key:-}"
    [ -n "$value" ] && echo "${key}=${value}" >> .env
  done
  echo 'Created .env with new random passwords (this computer only).'
fi
port=$(grep -E '^WEB_PORT=' .env | cut -d= -f2); port=${port:-8080}

step '4. Building and starting VetNexa (first time: 20-40 minutes)'
docker compose up -d --build

step '5. Waiting for VetNexa to answer'
for i in $(seq 1 90); do
  if curl -fsS "http://localhost:${port}/api/health" > /dev/null 2>&1; then break; fi
  sleep 5
  [ "$i" = 90 ] && fail "VetNexa did not answer. See: docker compose logs api ai"
done

# The demo seed replaces the database, so it runs only together with a brand-new .env.
if [ "$created" = 1 ] && [ ! -f .demo-seeded ]; then
  step '6. Loading the demo data (first time only)'
  docker compose run --rm migrate npm run db:seed
  touch .demo-seeded
  pw=$(grep -E '^SEED_DEMO_PASSWORD=' .env | cut -d= -f2)
  cat > DEMO-LOGINS.txt <<LOGINS
VetNexa demo accounts on this computer (fictional people; created by scripts/first-run.sh)
Open: http://localhost:${port}

Password for every demo account: ${pw}

Administrator  admin@vetnexa.lk
Pet owner      nimali.perera@example.com
Veterinarian   dr.anjali@example.com
Rescuer        rescue@helpingpaws.example.com

Test mailbox (all emails the app sends): http://localhost:${MAILPIT_PORT:-8026}
The emergency wound check needs no account: http://localhost:${port}/emergency
LOGINS
  echo 'Demo sign-ins written to DEMO-LOGINS.txt'
fi

step "VetNexa is running: http://localhost:${port}"
