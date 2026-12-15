-- All timestamps are milliseconds since the epoch (Date.now()), the same
-- unit the app already stores, so values pass straight through.
-- JSON columns hold arrays/objects serialized as text.

-- Every movie the server knows, by TMDB id ("603" is The Matrix). The
-- pool (in_pool = 1) is built by `npm run build-pool` from
-- data/curation.json, the seeds and TMDB: the curated movies with
-- hand-tuned or estimated vibes that Swipe, recommendations and
-- collections draw from. Any other TMDB movie is added
-- the first time someone opens or saves it, and refreshed when it's older
-- than a week (lib/movies.js).
CREATE TABLE IF NOT EXISTS movies (
  id          TEXT PRIMARY KEY,
  in_pool     INTEGER NOT NULL DEFAULT 0,
  rank        INTEGER,                  -- pool order (pool only)
  title       TEXT NOT NULL,
  year        INTEGER,
  rating      REAL NOT NULL DEFAULT 0,  -- TMDB's average vote, 0–10
  runtime     INTEGER,
  director    TEXT,
  genres      TEXT NOT NULL,            -- JSON string[] (the app's 12 genres)
  "cast"      TEXT NOT NULL,            -- JSON string[]
  details     TEXT,                     -- JSON object | null
  description TEXT,
  franchise   TEXT,
  poster      TEXT,
  backdrop    TEXT,
  vibe        TEXT NOT NULL,            -- JSON { dims: number[6], themes: string[] }
  vibe_source TEXT NOT NULL DEFAULT 'estimated', -- 'hand' | 'estimated'
  fetched_at  INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS movies_pool ON movies (in_pool, rank);

-- A movie's TMDB keywords ("car race", "le mans", "rivalry"), for "More
-- like this" (lib/similar.js): fetched the first time a comparison needs
-- them, then kept.
CREATE TABLE IF NOT EXISTS movie_keywords (
  movie_id   TEXT PRIMARY KEY,
  keywords   TEXT NOT NULL,              -- JSON string[]
  fetched_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS reel_clips (
  movie_id   TEXT PRIMARY KEY REFERENCES movies(id),
  youtube_id TEXT NOT NULL,
  start      INTEGER NOT NULL,
  "end"      INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
  id                 TEXT PRIMARY KEY,
  email              TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash      TEXT NOT NULL,
  -- 0 for accounts made with Google / Apple only (password_hash is then a
  -- random hash nobody knows).
  has_password       INTEGER NOT NULL DEFAULT 1,
  handle             TEXT NOT NULL UNIQUE COLLATE NOCASE,  -- without the "@"
  display_name       TEXT NOT NULL,
  bio                TEXT NOT NULL DEFAULT '',
  avatar_uri         TEXT,
  -- A film you've watched whose still is your profile's cover.
  cover_movie_id     TEXT,
  color              TEXT NOT NULL,
  -- Worked out from the watch history (lib/ranks.js): how many ranks, which
  -- ones (JSON ids, for how rare each is), and the title they make
  -- (1 = Extra … 7 = Legend, lib/titles.js) — what friends see.
  ranks              INTEGER NOT NULL DEFAULT 0,
  rank_ids           TEXT NOT NULL DEFAULT '[]',
  level              INTEGER NOT NULL DEFAULT 1,
  top_ten            TEXT NOT NULL DEFAULT '[]',   -- JSON movie ids: the S tier's order, #1 first
  pinned_collections TEXT NOT NULL DEFAULT '[]',   -- JSON collection ids
  -- Set by an admin: a suspended account can't sign in or use the API, and
  -- other people don't see it (search, profiles, friends). NULL = active.
  suspended_at       INTEGER,
  suspended_reason   TEXT,
  -- ReelBoard Pro (lib/pro.js): from pro_since until pro_until (NULL: no
  -- end); pro_source 'admin' or 'store'. profile_accent: a Pro perk.
  pro_since          INTEGER,
  pro_until          INTEGER,
  pro_source         TEXT,
  profile_accent     TEXT,
  created_at         INTEGER NOT NULL
);

-- Google / Apple sign-ins linked to an account. `subject` is the provider's
-- stable user id (the token's "sub"), which never changes even if the email does.
CREATE TABLE IF NOT EXISTS auth_identities (
  provider   TEXT NOT NULL CHECK (provider IN ('google','apple')),
  subject    TEXT NOT NULL,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  email      TEXT,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (provider, subject)
);
CREATE INDEX IF NOT EXISTS auth_identities_by_user ON auth_identities (user_id);

-- One row per user: everything from the app's small single-value stores.
CREATE TABLE IF NOT EXISTS user_state (
  user_id                 TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  language                TEXT NOT NULL DEFAULT 'en',
  theme                   TEXT NOT NULL DEFAULT 'system',
  preferences             TEXT NOT NULL,                -- JSON { genres, minRating, decade, runtime }
  has_completed_onboarding INTEGER NOT NULL DEFAULT 0,
  tips_seen               TEXT NOT NULL DEFAULT '{}',   -- JSON { [tipId]: true }
  recent_searches         TEXT NOT NULL DEFAULT '[]',   -- JSON string[], newest first
  unlocked_collections    TEXT NOT NULL DEFAULT '[]',   -- JSON collection ids
  picked_movie_id         TEXT REFERENCES movies(id),
  pick_mood               TEXT,                         -- mood of a Home mood-chip pick
  leanings                TEXT                          -- JSON number[6] | null
);

CREATE TABLE IF NOT EXISTS watchlist (
  user_id  TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  movie_id TEXT NOT NULL REFERENCES movies(id),
  added_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, movie_id)
);

-- One row per movie; a rewatch bumps watch_count and watched_at.
CREATE TABLE IF NOT EXISTS watched (
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  movie_id    TEXT NOT NULL REFERENCES movies(id),
  watched_at  INTEGER NOT NULL,
  tier        TEXT CHECK (tier IN ('S','A','B','C','D','F')),
  rating      REAL,                     -- legacy 0.5–5 stars, superseded by tier
  watch_count INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (user_id, movie_id)
);
CREATE INDEX IF NOT EXISTS watched_by_time ON watched (user_id, watched_at DESC);

CREATE TABLE IF NOT EXISTS taste_aspects (
  user_id  TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  movie_id TEXT NOT NULL REFERENCES movies(id),
  aspects  TEXT NOT NULL,               -- JSON string[]
  PRIMARY KEY (user_id, movie_id)
);

CREATE TABLE IF NOT EXISTS taste_passes (
  user_id  TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  movie_id TEXT NOT NULL REFERENCES movies(id),
  at       INTEGER NOT NULL,
  PRIMARY KEY (user_id, movie_id)
);

CREATE TABLE IF NOT EXISTS boards (
  id         TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name       TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS boards_by_user ON boards (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS board_movies (
  board_id TEXT NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
  movie_id TEXT NOT NULL REFERENCES movies(id),
  position INTEGER NOT NULL,            -- newest last, like the app
  PRIMARY KEY (board_id, movie_id)
);

-- The challenge object itself is generated by the app; it's kept whole in
-- `data`. At most one 'active' challenge per user.
CREATE TABLE IF NOT EXISTS challenges (
  id              TEXT PRIMARY KEY,
  user_id         TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status          TEXT NOT NULL CHECK (status IN ('active','completed','skipped')),
  target_movie_id TEXT,
  data            TEXT NOT NULL,
  accepted_at     INTEGER NOT NULL,
  resolved_at     INTEGER
);
CREATE UNIQUE INDEX IF NOT EXISTS one_active_challenge
  ON challenges (user_id) WHERE status = 'active';

-- A friendship is a single row; status 'pending' until the addressee accepts.
CREATE TABLE IF NOT EXISTS friendships (
  requester_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  addressee_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  status       TEXT NOT NULL CHECK (status IN ('pending','accepted')),
  created_at   INTEGER NOT NULL,
  accepted_at  INTEGER,
  PRIMARY KEY (requester_id, addressee_id),
  CHECK (requester_id <> addressee_id)
);
CREATE INDEX IF NOT EXISTS friendships_by_addressee ON friendships (addressee_id);

-- Someone you blocked: no friendship or request either way, and neither of
-- you finds the other in search or by profile.
CREATE TABLE IF NOT EXISTS blocks (
  blocker_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  blocked_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (blocker_id, blocked_id),
  CHECK (blocker_id <> blocked_id)
);
CREATE INDEX IF NOT EXISTS blocks_by_blocked ON blocks (blocked_id);

-- The friends feed. type: watched | tier | watchlist | badge | set
CREATE TABLE IF NOT EXISTS activity (
  id         TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type       TEXT NOT NULL,
  movie_id   TEXT REFERENCES movies(id),
  data       TEXT NOT NULL DEFAULT '{}', -- JSON: { tier } | { badge } | { set, count }
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS activity_by_user ON activity (user_id, created_at DESC);

-- Responses to changes sent with an "Idempotency-Key" header, so a change
-- the app re-sends (it lost the reply, or replayed its offline queue) is
-- applied once. Kept a week (see middleware/idempotency.js).
CREATE TABLE IF NOT EXISTS idempotency_keys (
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  key        TEXT NOT NULL,
  method     TEXT NOT NULL,
  path       TEXT NOT NULL,
  status     INTEGER NOT NULL,
  body       TEXT,                      -- JSON response body, null for 204
  created_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, key)
);
CREATE INDEX IF NOT EXISTS idempotency_keys_by_age ON idempotency_keys (created_at);

-- Movie nights across phones: the host makes a room with a stack of movies
-- and a short code; friends join with the code, everyone swipes on their own
-- phone, and the movies everyone kept are revealed once all are done.
CREATE TABLE IF NOT EXISTS movie_nights (
  id         TEXT PRIMARY KEY,
  code       TEXT NOT NULL UNIQUE,
  host_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  movie_ids  TEXT NOT NULL,             -- JSON movie ids, in swipe order
  status     TEXT NOT NULL CHECK (status IN ('open','closed')),
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS movie_night_members (
  night_id  TEXT NOT NULL REFERENCES movie_nights(id) ON DELETE CASCADE,
  user_id   TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  joined_at INTEGER NOT NULL,
  kept      TEXT,                       -- JSON movie ids, null until done
  done_at   INTEGER,
  PRIMARY KEY (night_id, user_id)
);
CREATE INDEX IF NOT EXISTS movie_night_members_by_user ON movie_night_members (user_id);

-- Phones to send push notifications to (Expo push tokens). One account can
-- have several phones; a token that Expo reports as gone is removed.
CREATE TABLE IF NOT EXISTS push_tokens (
  token      TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  platform   TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS push_tokens_by_user ON push_tokens (user_id);

-- Every pick for tonight someone took, and what came of it (routes/
-- picks.js): why it was suggested (`source`), the engine's 0–100 `match`,
-- what moved it (`signals`, JSON [{ key, value }]), whether the film's
-- Taste DNA was hand-tagged, and its outcome — loved / fine / not (by its
-- tier), not_watched or dismissed; none yet → ignored after a few days.
CREATE TABLE IF NOT EXISTS picks (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  movie_id   TEXT NOT NULL,
  source     TEXT NOT NULL,
  match      INTEGER,
  hand_dna   INTEGER NOT NULL DEFAULT 0,
  signals    TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  outcome    TEXT,
  tier       TEXT,
  outcome_at INTEGER
);
CREATE INDEX IF NOT EXISTS picks_by_user ON picks (user_id, movie_id);
CREATE INDEX IF NOT EXISTS picks_by_time ON picks (created_at);

-- What the server told someone (lib/push.js), kept for the app's
-- Notifications page whether or not a phone showed it: `kind` one of
-- push.js's TEXT, `args` its words (JSON), `url` what a tap opens, who
-- it's from and the film it's about, and `read_at` once it's been seen.
CREATE TABLE IF NOT EXISTS notifications (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kind         TEXT NOT NULL,
  args         TEXT NOT NULL,
  url          TEXT,
  from_user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
  movie_id     TEXT,
  created_at   INTEGER NOT NULL,
  read_at      INTEGER
);
CREATE INDEX IF NOT EXISTS notifications_by_user ON notifications (user_id, created_at);

-- Small facts about the server's own data, by name — e.g. when the pool was
-- last built ("pool_built_at", ms since 1970), so it can be rebuilt before
-- TMDB's 6-month limit on keeping their data (lib/poolRefresh.js).
CREATE TABLE IF NOT EXISTS meta (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

-- The sagas: data/curation.json's hand-made collections, turned into movie
-- ids, rank thresholds and artwork by `npm run build-pool`. One row each,
-- in the curation's order; `definition` is the collection as the app gets
-- it (lib/collections.js).
CREATE TABLE IF NOT EXISTS sagas (
  id         TEXT PRIMARY KEY,
  position   INTEGER NOT NULL,
  definition TEXT NOT NULL              -- JSON
);

-- Things people reported from the app (a person, one of their lists — and,
-- before clubs were taken out, a club), for the admin site's queue. The target's name and owner are kept
-- as they were, in case it changes or goes. One open report per person per
-- target.
CREATE TABLE IF NOT EXISTS reports (
  id           TEXT PRIMARY KEY,
  reporter_id  TEXT REFERENCES users(id) ON DELETE SET NULL,
  target_type  TEXT NOT NULL CHECK (target_type IN ('user','list','club')),
  target_id    TEXT NOT NULL,
  owner_id     TEXT,
  target_label TEXT NOT NULL,
  reason       TEXT NOT NULL CHECK (reason IN ('spam','offensive','harassment','impersonation','other')),
  note         TEXT NOT NULL DEFAULT '',
  status       TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','actioned','dismissed')),
  created_at   INTEGER NOT NULL,
  resolved_at  INTEGER,
  resolved_by  TEXT REFERENCES users(id) ON DELETE SET NULL,
  resolution   TEXT
);
CREATE INDEX IF NOT EXISTS reports_by_status ON reports (status, created_at DESC);
CREATE INDEX IF NOT EXISTS reports_by_target ON reports (target_type, target_id);
CREATE UNIQUE INDEX IF NOT EXISTS one_open_report
  ON reports (reporter_id, target_type, target_id) WHERE status = 'open';

-- What admins did on the admin site, newest first. The admin's email is kept
-- as it was, so the entry still says who after their account is gone.
CREATE TABLE IF NOT EXISTS admin_log (
  id          TEXT PRIMARY KEY,
  admin_id    TEXT REFERENCES users(id) ON DELETE SET NULL,
  admin_email TEXT NOT NULL,
  action      TEXT NOT NULL,
  target_type TEXT,
  target_id   TEXT,
  summary     TEXT NOT NULL,
  created_at  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS admin_log_by_time ON admin_log (created_at DESC);

-- Links to someone's list or profile that they shared (routes/shares.js),
-- opened in a browser at /s/:token (routes/web.js). One live link per
-- thing; revoked links stop working.
CREATE TABLE IF NOT EXISTS share_links (
  token      TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type       TEXT NOT NULL CHECK (type IN ('list','profile')),
  target_id  TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  revoked_at INTEGER
);
CREATE INDEX IF NOT EXISTS share_links_by_owner ON share_links (user_id, type, target_id);

-- What the app reports for the launch numbers on the admin dashboard
-- (routes/events.js): onboarding finished, Taste DNA shared, the app opened.
-- One row per person, event and day; nothing else about what they did.
CREATE TABLE IF NOT EXISTS events (
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name       TEXT NOT NULL,
  day        INTEGER NOT NULL,          -- days since 1970 (UTC)
  created_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, name, day)
);
CREATE INDEX IF NOT EXISTS events_by_name ON events (name, created_at);

-- The same, before anyone has an account: the welcome screen seen, a
-- sign-in button tapped, signed in — counted by a random id the phone
-- made for itself (nothing about the person), once per phone, event and
-- day. It's what shows how many leave before signing in.
CREATE TABLE IF NOT EXISTS device_events (
  device_id  TEXT NOT NULL,
  name       TEXT NOT NULL,
  day        INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (device_id, name, day)
);
CREATE INDEX IF NOT EXISTS device_events_by_name ON device_events (name, created_at);

-- A password reset in progress: the 6-digit code emailed to the account
-- (hashed), until when it works, and how many wrong tries it's had. One per
-- account; asking again replaces it.
CREATE TABLE IF NOT EXISTS password_resets (
  user_id    TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  code_hash  TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  attempts   INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
