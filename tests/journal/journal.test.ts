// The browser's journal code against the real server, without a browser.
import { after, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { createApp } from "../../server/journal/src/app.js";
import { openDb } from "../../server/journal/src/db.js";
import { createApi } from "../../src/journal/lib/api.ts";
import { cleanSecret, newRecoveryCode } from "../../src/journal/lib/crypto.ts";
import { memoryDevice, type Device } from "../../src/journal/lib/device.ts";
import type { Journal } from "../../src/journal/lib/journal.ts";
import { mergeTexts } from "../../src/journal/lib/merge.ts";
import { Session } from "../../src/journal/lib/session.ts";

const PASSWORD = "a long test sentence";
const DAY = "2026-12-22";
const SECRET = "The light on the lake just before five. झील";
const quiet = { info() {}, warn() {}, error: console.error };

let db: ReturnType<typeof openDb>, server: ReturnType<typeof createApp>, port: number;
let sessions: Session[] = [];

const listen = (at = 0) =>
  new Promise<void>((done) => {
    server = createApp({ db, allowedOrigins: new Set(), log: quiet });
    server.listen(at, "127.0.0.1", () => {
      port = (server.address() as { port: number }).port;
      done();
    });
  });
const stop = () =>
  new Promise<void>((done) => {
    // A moment for the client to notice its idle connection is gone.
    server.close(() => setTimeout(done, 30));
    server.closeAllConnections();
  });
const closeAll = async () => {
  for (const s of sessions) {
    const view = s.snapshot();
    if (view.phase === "open") await view.journal.close();
  }
  sessions = [];
};

beforeEach(async () => {
  await closeAll();
  if (server?.listening) await stop();
  db = openDb(":memory:");
  await listen();
});
after(async () => {
  await closeAll();
  if (server.listening) await stop();
});

const newDevice = (): Device => ({ ...memoryDevice(), durable: true });
function session(device = newDevice()) {
  const s = new Session(createApi(`http://127.0.0.1:${port}`), device);
  sessions.push(s);
  return s;
}
async function opened(s: Session): Promise<Journal> {
  const view = s.snapshot();
  assert.equal(view.phase, "open");
  const { journal } = view as { journal: Journal };
  await journal.sync();
  return journal;
}
async function setUp(device?: Device) {
  const s = session(device);
  const code = newRecoveryCode();
  await s.start(db.newSetupCode());
  assert.equal(s.snapshot().phase, "setup");
  assert.equal(await s.setUp(PASSWORD, code), null);
  return { s, code, journal: await opened(s) };
}
async function unlocked(device?: Device) {
  const s = session(device);
  assert.equal(await s.unlock("password", PASSWORD), null);
  return { s, journal: await opened(s) };
}
const textOf = (journal: Journal, day = DAY) => journal.snapshot().entries.get(day)?.text;

test("what I write on one device can be read on another", async () => {
  const { journal } = await setUp();
  journal.write(DAY, SECRET);
  assert.equal(journal.snapshot().sync, "saving");
  await journal.flush();
  assert.equal(journal.snapshot().sync, "saved");
  assert.equal(textOf((await unlocked()).journal), SECRET);
});

test("the server never holds the text, the password or the recovery code", async () => {
  const device = newDevice();
  const { journal, code } = await setUp(device);
  journal.write(DAY, SECRET);
  await journal.flush();
  const everything = JSON.stringify([db.vault(), db.entries(), await device.entries(), await device.vault()]);
  for (const secret of [SECRET, "light on the lake", PASSWORD, code, cleanSecret("recovery", code)]) {
    for (const form of [secret, Buffer.from(secret).toString("base64").replace(/=+$/, "")]) {
      assert.ok(!everything.includes(form));
    }
  }
});

test("a wrong password opens nothing and counts down", async () => {
  await setUp();
  const s = session();
  assert.deepEqual(await s.unlock("password", "not the password"), { kind: "wrong", triesLeft: 4 });
  for (let i = 0; i < 3; i++) await s.unlock("password", "not the password");
  assert.deepEqual(await s.unlock("password", "not the password"), { kind: "wait", minutes: 15 });
  assert.deepEqual(await s.unlock("password", PASSWORD), { kind: "wait", minutes: 15 });
  assert.notEqual(s.snapshot().phase, "open");
});

test("the recovery code opens the journal, then sets a new password", async () => {
  const { journal, code } = await setUp();
  journal.write(DAY, SECRET);
  await journal.flush();
  const s = session();
  assert.equal(await s.unlock("recovery", ` ${code.toLowerCase().replace(/-/g, " ")} `), null);
  assert.equal(s.snapshot().phase, "new-password");
  const newCode = newRecoveryCode();
  assert.equal(await s.choosePassword("another long sentence", newCode), null);
  assert.equal(textOf(await opened(s)), SECRET);
  const again = session();
  assert.equal((await again.unlock("password", PASSWORD))?.kind, "wrong");
  assert.equal((await again.unlock("recovery", code))?.kind, "wrong");
  assert.equal(await again.unlock("password", "another long sentence"), null);
});

test("server off: writing is kept, then syncs when it is back", async () => {
  const { journal } = await setUp();
  await stop();
  journal.write(DAY, SECRET);
  await journal.flush();
  assert.equal(journal.snapshot().sync, "offline");
  journal.write(DAY, `${SECRET} More.`);
  assert.equal(journal.snapshot().sync, "offline", "no flicker while typing");
  await listen(port);
  await journal.sync();
  assert.equal(journal.snapshot().sync, "saved");
  assert.equal(textOf((await unlocked()).journal), `${SECRET} More.`);
});

test("server off: a device that opened the journal before can still unlock, read and write", async () => {
  const device = newDevice();
  const { journal, s } = await setUp(device);
  journal.write(DAY, SECRET);
  await journal.flush();
  s.lock();
  await stop();
  const offline = session(device);
  await offline.start(null);
  assert.deepEqual(await offline.unlock("password", "not the password"), { kind: "wrong" });
  assert.equal(await offline.unlock("password", PASSWORD), null);
  const reopened = await opened(offline);
  assert.equal(textOf(reopened), SECRET);
  reopened.write("2026-12-23", "Written offline.");
  await reopened.flush();
  await listen(port);
  await reopened.sync();
  assert.equal(textOf((await unlocked()).journal, "2026-12-23"), "Written offline.");
  await stop();
  assert.deepEqual(await session().unlock("password", PASSWORD), { kind: "unreachable" });
});

test("two devices writing on the same day keep both texts", async () => {
  const { journal: laptop } = await setUp();
  const { journal: phone } = await unlocked();
  laptop.write(DAY, "Morning on the laptop.");
  await laptop.flush();
  phone.write(DAY, "Evening on the phone.");
  await phone.flush();
  assert.equal(textOf(phone), "Morning on the laptop.\n\nEvening on the phone.");
  await laptop.sync();
  assert.equal(textOf(laptop), textOf(phone));
});

test("words typed while a save is on its way aren't lost", async () => {
  const { journal } = await setUp();
  journal.write(DAY, "One");
  const saving = journal.flush();
  journal.write(DAY, "One two");
  await saving;
  assert.equal(textOf(journal), "One two");
  await journal.flush();
  assert.equal(textOf((await unlocked()).journal), "One two");
});

test("locking right after typing still sends the last words", async () => {
  const { journal, s } = await setUp();
  journal.write(DAY, "Last words");
  s.lock();
  assert.equal(s.snapshot().phase, "locked");
  await journal.flush();
  assert.equal(textOf((await unlocked()).journal), "Last words");
});

test("a server restart is invisible", async () => {
  const { journal } = await setUp();
  await stop();
  await listen(port); // sessions live in memory, so this signs everyone out
  journal.write(DAY, SECRET);
  await journal.flush();
  assert.equal(journal.snapshot().sync, "saved");
});

test("a server restored from an old backup gets the missing days back", async () => {
  const { journal } = await setUp();
  journal.write(DAY, SECRET);
  await journal.flush();
  const vault = db.vault();
  await stop();
  db = openDb(":memory:");
  db.vault = () => vault; // same keys, no entries
  db.checkAuth = () => true;
  await listen(port);
  await journal.sync();
  assert.ok(db.entry(DAY));
  assert.equal(journal.snapshot().sync, "saved");
});

test("a day the server swaps for another can't be opened, and doesn't hold up the rest", async () => {
  const { journal } = await setUp();
  journal.write(DAY, SECRET);
  await journal.flush();
  const { iv, data } = db.entry(DAY);
  db.put({ day: "2026-12-20", iv, data, baseRev: 0 }, new Date());
  const s = session();
  await s.unlock("password", PASSWORD);
  const view = s.snapshot() as { journal: Journal };
  const error = console.error;
  console.error = () => {};
  await view.journal.sync();
  console.error = error;
  assert.equal(textOf(view.journal, "2026-12-20"), undefined);
  assert.equal(textOf(view.journal), SECRET);
  assert.equal(view.journal.snapshot().sync, "saved");
});

test("words to leave alone reach every device, encrypted, and survive two devices writing at once", async () => {
  const { journal: laptop } = await setUp();
  laptop.write(DAY, "Had chai.");
  laptop.addKnownWord(DAY, "chai");
  await laptop.flush();
  const { journal: phone } = await unlocked();
  assert.deepEqual(phone.knownWords(), ["chai"]);

  laptop.addKnownWord(DAY, "Priya");
  await laptop.flush();
  phone.addKnownWord(DAY, "dal");
  await phone.flush();
  await laptop.sync();
  assert.deepEqual(phone.knownWords().sort(), ["Priya", "chai", "dal"]);
  assert.deepEqual(laptop.knownWords().sort(), ["Priya", "chai", "dal"]);
  assert.equal(textOf(laptop), "Had chai.");
  assert.ok(!JSON.stringify(db.entries()).includes("Priya"));
});

test("adding a word keeps the text and its times; typing keeps the words; undo takes the word away", async () => {
  const { journal } = await setUp();
  journal.write(DAY, "Had chai.", new Date("2026-12-22T21:41:00Z"));
  journal.addKnownWord(DAY, "chai");
  assert.equal(journal.snapshot().entries.get(DAY)?.editedAt, "2026-12-22T21:41:00.000Z");
  journal.write(DAY, "Had chai and rice.");
  await journal.flush();
  assert.deepEqual((await unlocked()).journal.knownWords(), ["chai"]);
  journal.removeKnownWord(DAY, "chai");
  await journal.flush();
  const { journal: other } = await unlocked();
  assert.deepEqual(other.knownWords(), []);
  assert.equal(textOf(other), "Had chai and rice.");
});

test("merging never drops words", () => {
  assert.equal(mergeTexts("abc", "abc def"), "abc def");
  assert.equal(mergeTexts("abc def", "abc"), "abc def");
  assert.equal(mergeTexts("", "mine"), "mine");
  assert.equal(mergeTexts("theirs", ""), "theirs");
  assert.equal(mergeTexts("theirs", "mine"), "theirs\n\nmine");
});
