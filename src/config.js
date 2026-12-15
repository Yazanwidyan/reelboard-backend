import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const isProduction = process.env.NODE_ENV === "production";

if (isProduction && !process.env.JWT_SECRET) {
  throw new Error("JWT_SECRET must be set in production");
}

const list = (value) =>
  (value ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);

export const config = {
  root,
  isProduction,
  port: Number(process.env.PORT ?? 4000),
  // ":memory:" works too — handy for tests.
  databasePath: process.env.DATABASE_PATH ?? path.join(root, "data", "reelboard.db"),
  // What people chose by hand (the pool itself is in the database). The
  // admin site writes it; tests point it at a copy.
  curationPath: process.env.CURATION_PATH ?? path.join(root, "data", "curation.json"),
  // Who can use the admin site: these accounts' emails, comma-separated.
  adminEmails: list(process.env.ADMIN_EMAILS).map((email) => email.toLowerCase()),
  // The admin site's built files (../Reelboard-admin, `npm run build`).
  adminDist: process.env.ADMIN_DIST ?? path.join(root, "..", "Reelboard-admin", "dist"),
  jwtSecret: process.env.JWT_SECRET ?? "dev-only-secret-change-me",
  jwtExpiresIn: process.env.JWT_EXPIRES_IN ?? "30d",
  // Comma-separated list, or "*" for any origin (the default; a native app
  // doesn't send an Origin header anyway, this only matters for web).
  corsOrigin: process.env.CORS_ORIGIN ?? "*",
  // Where people reach this server from outside — the start of every
  // share link (routes/shares.js), e.g. https://reelboard.app.
  publicUrl: process.env.PUBLIC_URL ?? `http://localhost:${process.env.PORT ?? 4000}`,
  // Social sign-in: the client ids a Google / Apple sign-in token must have
  // been issued to. Google's are the OAuth client ids from Google Cloud
  // (the web client id the app passes to Google Sign-In); Apple's is the
  // app's bundle id ("host.exp.Exponent" when testing in Expo Go).
  googleClientIds: list(process.env.GOOGLE_CLIENT_IDS),
  appleClientIds: list(process.env.APPLE_CLIENT_IDS ?? "com.yazanwidyan.reelboard"),
  // Where people reach you — on the support page, the privacy policy and
  // the terms (lib/legal.js). Set it before the store listings go live.
  supportEmail: process.env.SUPPORT_EMAIL ?? null,
  // Nightly copies of the database (lib/backup.js): where, and how many are
  // kept. Put the folder on persistent storage — and copy it off the
  // machine now and then.
  backupDir: process.env.BACKUP_DIR ?? path.join(root, "data", "backups"),
  backupsKept: Number(process.env.BACKUPS_KEPT ?? 7),
  // How often the pool is rebuilt from TMDB, in days (lib/poolRefresh.js) —
  // TMDB's terms let their data be kept 6 months at most. 0 turns it off.
  poolRefreshDays: Number(process.env.POOL_REFRESH_DAYS ?? 90),
  // Behind a proxy (Fly.io: 1), how many hops in front of this server to
  // trust for the visitor's address — the per-address limits need it. 0
  // when nothing's in front (then a forwarded address can't be faked).
  trustProxy: Number(process.env.TRUST_PROXY ?? 0),
  // Email — password reset codes — through Resend (resend.com): its API key,
  // and a From address on a domain verified there. Without a key nothing is
  // sent; in development the email is printed to the log instead.
  resendApiKey: process.env.RESEND_API_KEY ?? null,
  mailFrom: process.env.MAIL_FROM ?? "ReelBoard <no-reply@reelboard.app>",
  // Limits that keep anyone from guessing passwords or reset codes (read on
  // every request, so tests can raise them).
  limits: {
    // Sign-in, sign-up, Google / Apple: per address, per minute.
    authPerMinute: 20,
    // Wrong passwords for one email, per 15 minutes — then it waits.
    failedLoginsPerEmail: 10,
    // Reset codes asked for, and tries at entering one: per address, per
    // 15 minutes.
    resetRequestsPer15Min: 5,
    resetAttemptsPer15Min: 15,
  },
};

export default config;
