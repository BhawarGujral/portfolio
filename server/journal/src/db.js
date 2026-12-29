import { DatabaseSync } from "node:sqlite";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { chmodSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";

// Everything private in here is already encrypted by the browser. What the
// server can see: which days have an entry, how long each one roughly is, and
// when it was last saved. It never sees the password, the key or any text.
const SCHEMA = `
  PRAGMA journal_mode = WAL;
  PRAGMA secure_delete = ON;
  CREATE TABLE IF NOT EXISTS entries (
    day        TEXT    PRIMARY KEY,
    iv         TEXT    NOT NULL,
    data       TEXT    NOT NULL,
    rev        INTEGER NOT NULL,
    updated_at TEXT    NOT NULL
  );
  CREATE TABLE IF NOT EXISTS meta (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
`;

const sha256 = (text) => createHash("sha256").update(text).digest("hex");
const sameHash = (a, b) => timingSafeEqual(Buffer.from(a, "hex"), Buffer.from(b, "hex"));

export function openDb(path) {
  if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  if (path !== ":memory:") chmodSync(path, 0o600);
  db.exec(SCHEMA);

  const q = {
    get: db.prepare("SELECT value FROM meta WHERE key = ?"),
    set: db.prepare("INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value"),
    unset: db.prepare("DELETE FROM meta WHERE key = ?"),
    list: db.prepare("SELECT day, iv, data, rev, updated_at AS updatedAt FROM entries ORDER BY day"),
    entry: db.prepare("SELECT day, iv, data, rev, updated_at AS updatedAt FROM entries WHERE day = ?"),
    put: db.prepare(`INSERT INTO entries (day, iv, data, rev, updated_at) VALUES (?, ?, ?, ?, ?)
      ON CONFLICT (day) DO UPDATE SET iv = excluded.iv, data = excluded.data, rev = excluded.rev, updated_at = excluded.updated_at`),
    count: db.prepare("SELECT COUNT(*) AS n FROM entries"),
    vacuum: db.prepare("VACUUM INTO ?"),
  };

  const vault = () => {
    const row = q.get.get("vault");
    return row ? JSON.parse(row.value) : null;
  };

  return {
    vault,

    /** Store how the journal key is locked. Only hashes of the login proofs are kept. */
    saveVault({ iterations, password, recovery }) {
      const lock = ({ salt, auth, wrapped }) => ({ salt, authHash: sha256(auth), wrapped });
      q.set.run("vault", JSON.stringify({ iterations, password: lock(password), recovery: lock(recovery) }));
      q.unset.run("setup_hash");
    },

    /** `kind` is "password" or "recovery". */
    checkAuth(kind, auth) {
      const v = vault();
      return v !== null && sameHash(v[kind].authHash, sha256(auth));
    },

    /** A one-time code that allows the first setup, so a stranger can't claim an empty journal. */
    newSetupCode() {
      const code = randomBytes(24).toString("base64url");
      q.set.run("setup_hash", sha256(code));
      return code;
    },
    checkSetupCode(code) {
      const row = q.get.get("setup_hash");
      return row !== undefined && sameHash(row.value, sha256(code));
    },

    entries: () => q.list.all(),
    entry: (day) => q.entry.get(day),
    count: () => Number(q.count.get().n),

    /**
     * Save a day, but only on top of the revision the browser last saw.
     * Otherwise return the stored one, so two devices can't erase each other.
     */
    put({ day, iv, data, baseRev }, now) {
      const current = q.entry.get(day);
      const rev = current ? Number(current.rev) : 0;
      if (rev !== baseRev) return { ok: false, entry: current ?? null };
      q.put.run(day, iv, data, rev + 1, now.toISOString());
      return { ok: true, entry: q.entry.get(day) };
    },

    /** A consistent copy, safe to take while the server is running. */
    backup: (file) => q.vacuum.run(file),
    close: () => db.close(),
  };
}
