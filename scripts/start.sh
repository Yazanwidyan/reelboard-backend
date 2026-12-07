#!/bin/sh
# The server's start in production (Dockerfile). The first time, the volume
# has no curation yet: it starts from the one in the repo — after that the
# admin site's edits live on the volume, and a redeploy doesn't undo them.
set -e
mkdir -p "$(dirname "$DATABASE_PATH")" "$BACKUP_DIR"
if [ ! -f "$CURATION_PATH" ]; then
  cp /app/data/curation.json "$CURATION_PATH"
  echo "Curation copied to $CURATION_PATH"
fi
exec node --disable-warning=ExperimentalWarning src/server.js
