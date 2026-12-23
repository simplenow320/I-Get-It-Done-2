// TEST COPY ONLY. Throwaway LOCAL Postgres for the I Get It Done test copy at
// zero cost via embedded-postgres (downloads its own Postgres first run). Never
// touches any live or cloud database.
//   node scripts/test-copy/db.mjs up|down
import EmbeddedPostgres from "embedded-postgres";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { existsSync, mkdirSync } from "node:fs";
const HERE = dirname(fileURLToPath(import.meta.url));
const DATA_DIR = join(HERE, ".pgdata");
const PORT = Number(process.env.TESTCOPY_DB_PORT || 54396);
const USER = "testcopy", PASSWORD = "testcopy", DB = "igid_testcopy";
const url = `postgresql://${USER}:${PASSWORD}@127.0.0.1:${PORT}/${DB}`;
const pg = () => new EmbeddedPostgres({ databaseDir: DATA_DIR, user: USER, password: PASSWORD, port: PORT, persistent: true });
const cmd = process.argv[2];
if (cmd === "up") {
  const s = pg();
  if (!existsSync(DATA_DIR)) { mkdirSync(DATA_DIR, { recursive: true }); await s.initialise(); }
  await s.start();
  try { await s.createDatabase(DB); } catch {}
  process.stdout.write(url + "\n");
  setInterval(() => {}, 1 << 30);
} else if (cmd === "down") { await pg().stop(); }
else { process.stderr.write("usage: node db.mjs up|down\n"); process.exit(2); }
