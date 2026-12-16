#!/bin/sh
# Deploys the latest code on your server (VPS.md): pulls both repos, builds
# the admin site (in a throwaway Node container — nothing to install), and
# rebuilds and restarts the API. Run it from the backend folder:
#   ./scripts/deploy.sh
set -e
cd "$(dirname "$0")/.."
BACKEND="$(pwd)"
ADMIN="$BACKEND/../Reelboard-admin"

echo "→ Pulling the latest code"
git pull --ff-only
if [ -d "$ADMIN/.git" ]; then
  git -C "$ADMIN" pull --ff-only
  echo "→ Building the admin site"
  docker run --rm -v "$ADMIN":/admin -w /admin node:24-slim sh -c "npm ci --no-audit --no-fund && npm run build"
  rm -rf "$BACKEND/admin-dist"
  cp -r "$ADMIN/dist" "$BACKEND/admin-dist"
else
  echo "→ No admin site next to the backend ($ADMIN) — skipping it"
fi

echo "→ Building and restarting"
docker compose up -d --build
docker image prune -f >/dev/null

echo "→ Waiting for the API"
for i in 1 2 3 4 5 6 7 8 9 10 11 12; do
  if docker compose exec -T api node -e "fetch('http://localhost:4000/api/health').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))" 2>/dev/null; then
    echo "✓ Live"
    exit 0
  fi
  sleep 5
done
echo "✗ The API didn't come up — see: docker compose logs api"
exit 1
