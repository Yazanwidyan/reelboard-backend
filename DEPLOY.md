# Deploying the ReelBoard backend

> **Own server (VPS, e.g. Hetzner)?** Follow [VPS.md](VPS.md) instead: Docker
> plus Caddy for HTTPS, on a server you rent. This page is the Fly.io way.

The API, the admin site (`/admin`) and the public pages (share links,
`/privacy`, `/terms`, `/support`) run as one Node server on **Fly.io**, with a
volume for the SQLite database. SQLite lives on one disk, so this is **one
machine** — don't scale it out.

## First time

1. Install the Fly CLI and sign in: `fly auth login`.
2. In this folder, create the app (keep the `fly.toml` here; change its
   `app` name if `reelboard-api` is taken):

   ```bash
   fly launch --no-deploy --copy-config
   fly volumes create reelboard_data --region fra --size 3
   ```

3. Set the secrets (never commit them):

   ```bash
   fly secrets set \
     JWT_SECRET="$(node -e "console.log(require('crypto').randomBytes(48).toString('hex'))")" \
     TMDB_READ_TOKEN="…" \
     ADMIN_EMAILS="you@example.com" \
     PUBLIC_URL="https://reelboard-api.fly.dev" \
     SUPPORT_EMAIL="support@your-domain" \
     GOOGLE_CLIENT_IDS="…" \
     RESEND_API_KEY="…" \
     MAIL_FROM="ReelBoard <no-reply@your-domain>" \
     APPLE_CLIENT_IDS="com.yazanwidyan.reelboard"
   ```

4. Build the admin site into this folder, then deploy:

   ```bash
   npm run bundle-admin
   fly deploy
   ```

5. Fill the movie pool once (a few minutes):

   ```bash
   fly ssh console -C "npm run build-pool"
   fly apps restart
   ```

   Or copy your local database up instead of building: `fly sftp shell`,
   then `put data/reelboard.db /data/reelboard.db`, and restart.

6. Check it: `https://<your-app>.fly.dev/api/health` says `{"ok":true}`, and
   `/privacy`, `/terms`, `/support` open. These three are the URLs the App
   Store and Google Play listings need.

7. Point the app at it: build the app with
   `EXPO_PUBLIC_API_URL=https://<your-app>.fly.dev/api` (in `eas.json`'s
   production profile, or as an EAS environment variable).

## Every deploy after

```bash
npm test
npm run bundle-admin
fly deploy
```

The volume keeps the database, its backups and the curation between
deploys.

## Backups

The server copies the whole database once a day to `/data/backups`
(`reelboard-YYYY-MM-DD.db`), keeping the newest 7 (`BACKUPS_KEPT`). They're on
the same disk as the database, so also take one off the machine now and then:

```bash
fly sftp get /data/backups/reelboard-2026-12-07.db
```

To restore: stop the app (`fly scale count 0`), upload the copy as
`/data/reelboard.db`, and start it again (`fly scale count 1`).
