import fs from "node:fs";
import path from "node:path";
import config from "../config.js";
import { run } from "../db/index.js";

// A copy of the whole database, made safely while the server runs (SQLite's
// VACUUM INTO), one a day — reelboard-2026-12-07.db in `dir` — keeping the
// newest `keep`. server.js makes one on start (if today's is missing) and
// every day after. They sit on the same disk as the database: copy the
// folder somewhere else now and then (DEPLOY.md).
const NAME = /^reelboard-\d{4}-\d{2}-\d{2}\.db$/;

export const backupDatabase = ({ dir = config.backupDir, keep = config.backupsKept, now = new Date() } = {}) => {
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `reelboard-${now.toISOString().slice(0, 10)}.db`);
  if (fs.existsSync(file)) fs.rmSync(file);
  run("VACUUM INTO ?", [file]);
  const copies = fs.readdirSync(dir).filter((name) => NAME.test(name)).sort();
  copies.slice(0, Math.max(0, copies.length - keep)).forEach((name) => fs.rmSync(path.join(dir, name)));
  return file;
};

// Whether today's copy exists yet.
export const hasBackupToday = ({ dir = config.backupDir, now = new Date() } = {}) =>
  fs.existsSync(path.join(dir, `reelboard-${now.toISOString().slice(0, 10)}.db`));
