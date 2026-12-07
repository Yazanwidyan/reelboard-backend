# The ReelBoard API (and the admin site, when admin-dist/ is there — see
# DEPLOY.md). Node 24: the database is Node's built-in SQLite.
FROM node:24-slim

WORKDIR /app
ENV NODE_ENV=production

COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY . .
# A checkout on Windows may have given the start script CRLF line endings.
RUN sed -i 's/\r$//' scripts/start.sh

# Everything that changes lives on the mounted volume (/data): the
# database, its nightly copies, and the curation the admin site edits.
ENV DATABASE_PATH=/data/reelboard.db \
    BACKUP_DIR=/data/backups \
    CURATION_PATH=/data/curation.json \
    ADMIN_DIST=/app/admin-dist \
    PORT=4000

EXPOSE 4000
CMD ["sh", "scripts/start.sh"]
