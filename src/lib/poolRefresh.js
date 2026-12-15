import { spawn } from "node:child_process";
import path from "node:path";
import config from "../config.js";
import { all, getMeta, setMeta } from "../db/index.js";
import { resetCollections } from "./collections.js";
import { ensureMovie, resetMovieCache } from "./movies.js";
import { tmdbConfigured } from "./tmdb.js";

// The pool, rebuilt from TMDB every config.poolRefreshDays (90) — fresh
// ratings and new releases, and within TMDB's terms, which let their data
// be kept 6 months at most. server.js asks each housekeeping round; when
// it's due, `npm run build-pool` runs in its own process (minutes of TMDB
// requests, then one write), and the server reads the new pool once it
// finishes. A pool with no date yet (built before dates were kept) is
// dated now, so a deploy doesn't start a rebuild straight away.
const DAY = 24 * 60 * 60 * 1000;
let running = false;

// Whether a pool built at `builtAt` is due for a rebuild at `now`.
export const poolRefreshDue = (builtAt, now = Date.now(), days = config.poolRefreshDays) =>
  days > 0 && builtAt != null && now - builtAt >= days * DAY;

// Films outside the pool (found by search, saved, tiered) are fetched again
// when someone opens one a week after the last time — but one nobody opens
// would sit for ever. Each housekeeping round refreshes a few of those last
// fetched more than OLD_MOVIE_DAYS ago, at random among them (so one TMDB
// no longer has can't hold the rest up), keeping every copy well inside
// TMDB's 6 months.
const OLD_MOVIE_DAYS = 120;
const OLD_MOVIES_PER_ROUND = 40;
export const refreshOldMovies = async ({ now = Date.now(), limit = OLD_MOVIES_PER_ROUND } = {}) => {
  if (!tmdbConfigured()) return 0;
  const ids = all(
    "SELECT id FROM movies WHERE in_pool = 0 AND fetched_at < ? ORDER BY RANDOM() LIMIT ?",
    [now - OLD_MOVIE_DAYS * DAY, limit],
  ).map((row) => row.id);
  let refreshed = 0;
  for (const id of ids) {
    try {
      await ensureMovie(id);
      refreshed += 1;
    } catch {
      // Gone from TMDB, or TMDB down: tried again another round.
    }
  }
  return refreshed;
};

export const refreshPoolIfDue = ({ now = Date.now() } = {}) => {
  if (running || config.poolRefreshDays <= 0 || !tmdbConfigured()) return false;
  const stored = getMeta("pool_built_at");
  if (stored == null) {
    setMeta("pool_built_at", now);
    return false;
  }
  if (!poolRefreshDue(Number(stored), now)) return false;
  running = true;
  console.log("Pool refresh: rebuilding from TMDB (build-pool)…");
  const child = spawn(
    process.execPath,
    ["--disable-warning=ExperimentalWarning", path.join(config.root, "scripts", "build-pool.js")],
    { cwd: config.root, env: process.env, stdio: ["ignore", "inherit", "inherit"] },
  );
  child.on("exit", (code) => {
    running = false;
    if (code === 0) {
      resetMovieCache();
      resetCollections();
      console.log("Pool refresh: done — the new pool is in use.");
    } else {
      // Tried again at the next housekeeping round (every few hours).
      console.error(`Pool refresh: build-pool exited with code ${code}; the old pool stays.`);
    }
  });
  child.on("error", (error) => {
    running = false;
    console.error("Pool refresh: couldn't start build-pool", error);
  });
  return true;
};
