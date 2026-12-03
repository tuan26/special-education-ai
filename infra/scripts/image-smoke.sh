#!/usr/bin/env bash
# Container smoke test (TC-56): the hardened runtime images (OS upgraded, npm/corepack removed) must start and serve.
# Uses throwaway synthetic secrets only. Expects images sea-api:ci and sea-web:ci to be built already.
set -euo pipefail
NET=sea-smoke
cleanup() { docker rm -f smoke-api smoke-worker smoke-web postgres >/dev/null 2>&1 || true; docker network rm "$NET" >/dev/null 2>&1 || true; }
trap cleanup EXIT
cleanup

ENVF=$(mktemp)
cat >"$ENVF" <<'EOF'
APP_ENV=production
APP_ORIGIN=http://localhost:3000
DATABASE_HOST=postgres
DATABASE_PORT=5432
DATABASE_NAME=sea
POSTGRES_SUPERUSER=postgres
POSTGRES_SUPERUSER_PASSWORD=smoke-admin-password
DB_MIGRATOR_PASSWORD=smoke-migrator-password
DB_APP_USER_PASSWORD=smoke-app-user-password
DB_APP_JOB_PASSWORD=smoke-app-job-password
DB_APP_PLATFORM_PASSWORD=smoke-app-platform-password
MFA_ENC_KEY_V1=smoke-mfa-key-synthetic-0123456789abcdef
JOB_SIGNING_KEY_V1=smoke-job-key-synthetic-0123456789abcdef
FILE_SIGNING_KEY_V1=smoke-file-key-synthetic-0123456789abcdef
TRUST_PROXY=loopback
SMTP_HOST=127.0.0.1
SMTP_PORT=1025
SMTP_FROM=no-reply@example.test
HTTP_PORT=3001
EOF

echo "== npm/npx/corepack must be absent from the runtime images"
for img in sea-api:ci sea-web:ci; do
  if docker run --rm --entrypoint sh "$img" -c 'command -v npm || command -v npx || command -v corepack'; then
    echo "FAIL: package manager present in $img"; exit 1
  fi
done

docker network create "$NET" >/dev/null
docker run -d --name postgres --network "$NET" -e POSTGRES_PASSWORD=smoke-admin-password -e POSTGRES_DB=sea \
  postgres:16-alpine >/dev/null
for _ in $(seq 1 60); do docker exec postgres pg_isready -U postgres >/dev/null 2>&1 && break; sleep 1; done

echo "== bootstrap roles + migrations from the API image"
docker run --rm --network "$NET" --env-file "$ENVF" sea-api:ci node --import tsx src/db/cli/bootstrap.ts
docker run --rm --network "$NET" --env-file "$ENVF" sea-api:ci node --import tsx src/db/cli/migrate.ts latest

echo "== start api, worker, web (read-only root filesystem, as in compose)"
docker run -d --name smoke-api --network-alias api --network "$NET" --env-file "$ENVF" --read-only --tmpfs /tmp \
  -p 3001:3001 sea-api:ci >/dev/null
docker run -d --name smoke-worker --network "$NET" --env-file "$ENVF" --read-only --tmpfs /tmp \
  sea-api:ci node --import tsx src/main.worker.ts >/dev/null
docker run -d --name smoke-web --network "$NET" --read-only --tmpfs /tmp -p 3000:3000 sea-web:ci >/dev/null

ok=0
for _ in $(seq 1 60); do
  if curl -fsS http://127.0.0.1:3001/api/v1/health/ready >/dev/null 2>&1 \
    && curl -fsS -o /dev/null http://127.0.0.1:3000/dang-nhap 2>/dev/null; then ok=1; break; fi
  sleep 2
done
if [ "$ok" != 1 ]; then
  echo "FAIL: services did not become ready"
  for c in smoke-api smoke-worker smoke-web; do echo "--- $c"; docker logs --tail 40 "$c" 2>&1 || true; done
  exit 1
fi
echo "api ready: $(curl -fsS http://127.0.0.1:3001/api/v1/health/ready)"
echo "web → api rewrite: $(curl -fsS http://127.0.0.1:3000/api/v1/health/live)"
sleep 5
if [ "$(docker inspect -f '{{.State.Running}}' smoke-worker)" != true ]; then
  echo "FAIL: worker exited"; docker logs --tail 40 smoke-worker; exit 1
fi
echo "worker running"
echo "SMOKE OK"
