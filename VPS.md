# Running ReelBoard on your own server (VPS)

One rented Linux server runs everything: the API, the admin site
(`/admin`), the share pages and `/privacy`, `/terms`, `/support`,
`/delete-account`. Docker runs the server, and **Caddy** in front gives it
HTTPS on your domain, with a free certificate it renews by itself. The
database (SQLite) and its nightly copies live in a Docker volume on the
server's disk.

What you need first: the **server**, your **domain** (Namecheap), and the
**accounts** whose keys go in `.env` (TMDB, Resend, Google sign-in…).
About an hour the first time.

---

## 1. Make an SSH key (on your PC, once)

The key is how you log in to the server, with no password to steal. In
PowerShell:

```powershell
ssh-keygen -t ed25519 -C "reelboard"
# press Enter for the default place; set a passphrase if you like
Get-Content $HOME\.ssh\id_ed25519.pub   # the public key: you'll paste this
```

## 2. Rent the server (Hetzner)

console.hetzner.cloud → New project → **Add server**:

- **Location:** Nuremberg or Falkenstein (Germany), close to the Gulf and the Levant
- **Image:** Ubuntu 24.04
- **Type:** Shared vCPU, **CX22** (2 vCPU, 4 GB) — plenty to start
- **SSH key:** paste the public key from step 1
- **Backups:** turn on (+20%): a daily copy of the whole server, kept 7 days
- **Name:** `reelboard`

Note its **IPv4 address**.

## 3. Point your domain at it (Namecheap)

Domain List → your domain → **Advanced DNS** → Add new record:

| Type | Host | Value | TTL |
|---|---|---|---|
| A Record | `api` | the server's IPv4 address | Automatic |

So the API will live at `https://api.<your-domain>` (e.g.
`api.reelboard.app`). It takes a few minutes to an hour to reach everyone.

## 4. Set up the server (once)

Log in as root, then make your own user, lock the doors, and install
Docker. Replace `203.0.113.10` with your server's IP.

```bash
ssh root@203.0.113.10

# Your own user, allowed to use sudo, with the same SSH key
adduser deploy
usermod -aG sudo deploy
rsync --archive --chown=deploy:deploy ~/.ssh /home/deploy

# SSH: keys only, no root login
sed -i 's/^#\?PasswordAuthentication.*/PasswordAuthentication no/' /etc/ssh/sshd_config
sed -i 's/^#\?PermitRootLogin.*/PermitRootLogin no/' /etc/ssh/sshd_config
systemctl restart ssh

# Firewall: only SSH and the web
ufw allow OpenSSH
ufw allow 80,443/tcp
ufw allow 443/udp
ufw --force enable

# Security updates, installed by themselves
apt update && apt -y upgrade
apt -y install unattended-upgrades
dpkg-reconfigure -f noninteractive unattended-upgrades

# Docker
curl -fsSL https://get.docker.com | sh
usermod -aG docker deploy
exit
```

From now on, log in as `deploy`:

```bash
ssh deploy@203.0.113.10
```

## 5. Get the code onto the server

If your GitHub repos are private, give the server a read-only key:

```bash
ssh-keygen -t ed25519 -C "reelboard-server" -f ~/.ssh/id_ed25519 -N ""
cat ~/.ssh/id_ed25519.pub
```

Add that key on GitHub to **both** repos — Settings → Deploy keys → Add
deploy key (leave "write access" off). Then:

```bash
mkdir -p ~/reelboard && cd ~/reelboard
git clone git@github.com:Yazanwidyan/reelboard-backend.git Reelboard-backend
git clone git@github.com:Yazanwidyan/reelboard-admin.git Reelboard-admin
cd Reelboard-backend
```

## 6. The settings (`.env` on the server)

```bash
cp .env.example .env
nano .env
```

Set at least these (the rest have sensible defaults):

```ini
DOMAIN=api.reelboard.app
PUBLIC_URL=https://api.reelboard.app
JWT_SECRET=<long random string — make one with: openssl rand -hex 48>
TMDB_READ_TOKEN=<from themoviedb.org → Settings → API>
ADMIN_EMAILS=you@example.com
SUPPORT_EMAIL=support@reelboard.app
RESEND_API_KEY=<from resend.com>
MAIL_FROM=ReelBoard <no-reply@reelboard.app>
GOOGLE_CLIENT_IDS=<the web client id, and the iOS one>
APPLE_CLIENT_IDS=com.yazanwidyan.reelboard
CORS_ORIGIN=*
```

Leave `DATABASE_PATH`, `BACKUP_DIR` and `CURATION_PATH` out: the Docker
image puts them on the data volume. Save with Ctrl+O, Enter, Ctrl+X.

## 7. Start it

```bash
chmod +x scripts/deploy.sh
./scripts/deploy.sh
```

The first time, fill the movie pool (a few minutes of TMDB requests),
then restart so the server reads it:

```bash
docker compose exec api npm run build-pool
docker compose restart api
```

Check, in a browser:

- `https://api.reelboard.app/api/health` → `{"ok":true}`
- `https://api.reelboard.app/privacy`, `/terms`, `/support`, `/delete-account`
- `https://api.reelboard.app/admin` → sign in with an `ADMIN_EMAILS` account

Then build the app with `EXPO_PUBLIC_API_URL=https://api.reelboard.app/api`.

---

## Every update after

Push the code to GitHub as usual, then on the server:

```bash
cd ~/reelboard/Reelboard-backend && ./scripts/deploy.sh
```

## Seeing what it's doing

```bash
docker compose ps                 # running? healthy?
docker compose logs -f api        # the API's log (Ctrl+C to stop)
docker compose logs -f caddy      # HTTPS / certificate issues
```

## Backups

Three layers:

1. **Hetzner Backups** (step 2): the whole server, daily, kept 7 days —
   restore from the Hetzner console.
2. **The server's own copy of the database**, every night, the newest 7
   kept, inside the data volume (`/data/backups`).
3. **A copy on your PC**, now and then — the one that survives anything:

```bash
# on the server
docker compose cp api:/data/backups ./backups
# on your PC (PowerShell)
scp -r deploy@203.0.113.10:~/reelboard/Reelboard-backend/backups .
```

To restore a copy of the database:

```bash
docker compose stop api
docker compose cp ./backups/reelboard-2026-12-15.db api:/data/reelboard.db
docker compose start api
```

## The pool, every 90 days

The server rebuilds the movie pool from TMDB by itself every 90 days
(`POOL_REFRESH_DAYS`) — TMDB lets their data be kept 6 months at most.
Nothing to do; the log says when it happens.
