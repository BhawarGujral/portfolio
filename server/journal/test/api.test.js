import { after, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createApp } from "../src/app.js";
import { openDb } from "../src/db.js";
import { network } from "../src/limiter.js";

const ORIGIN = "https://bhawargujral.com";
const quiet = { info() {}, warn() {}, error: console.error };
const box = { iv: "AAAAAAAAAAAAAAAA", data: "c2NyYW1ibGVk" };
const vault = (n = "") => ({
  iterations: 600_000,
  password: { salt: "c2FsdA==", auth: `cGFzc3dvcmQ${n}`, wrapped: box },
  recovery: { salt: "c2FsdDI=", auth: `cmVjb3Zlcnk${n}`, wrapped: { ...box, data: "cmVjb3Zlcg==" } },
});

let clock, db, server, base;
const open = [];

beforeEach(async () => {
  clock = Date.parse("2026-12-22T12:00:00Z");
  db = openDb(":memory:");
  server = createApp({ db, allowedOrigins: new Set([ORIGIN]), now: () => clock, log: quiet });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  base = `http://127.0.0.1:${server.address().port}`;
  open.push(server);
});
after(() => open.forEach((s) => { s.close(); s.closeAllConnections(); }));

async function call(method, path, { body, token, ip = "1.1.1.1", origin = ORIGIN } = {}) {
  const res = await fetch(`${base}/api/journal${path}`, {
    method,
    headers: { origin, "cf-connecting-ip": ip, ...(token && { authorization: `Bearer ${token}` }) },
    body: body && JSON.stringify(body),
  });
  return { status: res.status, headers: res.headers, body: await res.json().catch(() => null) };
}
const setup = async () =>
  (await call("POST", "/setup", { body: { setupCode: db.newSetupCode(), ...vault() } })).body.token;
const login = (auth, extra) => call("POST", "/session", { body: { kind: "password", auth }, ...extra });

test("setup needs the one-time code and works once", async () => {
  assert.deepEqual((await call("GET", "/params")).body, { ready: false });
  assert.equal((await call("POST", "/setup", { body: { setupCode: "guess", ...vault() } })).status, 403);
  assert.equal((await call("POST", "/setup", { body: vault() })).status, 403);
  const setupCode = db.newSetupCode();
  assert.equal((await call("POST", "/setup", { body: { setupCode, ...vault() } })).status, 200);
  assert.equal((await call("POST", "/setup", { body: { setupCode, ...vault("x") } })).status, 409);
  assert.equal(db.checkSetupCode(setupCode), false);
});

test("params never include login proofs or wrapped keys", async () => {
  await setup();
  const { body } = await call("GET", "/params");
  assert.deepEqual(Object.keys(body).sort(), ["iterations", "passwordSalt", "ready", "recoverySalt"]);
  assert.ok(!JSON.stringify(db.vault()).includes(vault().password.auth), "only a hash is stored");
});

test("nothing can be read or written without a session", async () => {
  await setup();
  assert.equal((await call("GET", "/entries")).status, 401);
  assert.equal((await call("GET", "/entries", { token: "made-up" })).status, 401);
  assert.equal((await call("PUT", "/entries/2026-12-22", { body: { ...box, baseRev: 0 } })).status, 401);
  assert.equal((await call("PUT", "/keys", { body: vault("x") })).status, 401);
});

test("five wrong tries, then a 15-minute wait, for that network only", async () => {
  await setup();
  for (const left of [4, 3, 2, 1, 0]) {
    const res = await login("d3Jvbmc=");
    assert.equal(res.status, 403);
    assert.equal(res.body.triesLeft, left);
  }
  const right = vault().password.auth;
  const blocked = await login(right);
  assert.equal(blocked.status, 429);
  assert.equal(blocked.body.retryAfterMs, 15 * 60 * 1000);
  assert.equal((await login(right, { ip: "2.2.2.2" })).status, 200);
  clock += 15 * 60 * 1000;
  assert.equal((await login(right)).status, 200);
});

test("password and recovery code each unlock their own copy of the key", async () => {
  await setup();
  assert.equal((await login(vault().password.auth)).body.wrapped.data, box.data);
  const rec = await call("POST", "/session", { body: { kind: "recovery", auth: vault().recovery.auth } });
  assert.equal(rec.body.wrapped.data, "cmVjb3Zlcg==");
  assert.equal((await login(vault().recovery.auth)).status, 403);
});

test("sessions end when locked and after an hour without use", async () => {
  const token = await setup();
  clock += 59 * 60 * 1000;
  assert.equal((await call("GET", "/entries", { token })).status, 200);
  clock += 59 * 60 * 1000;
  assert.equal((await call("GET", "/entries", { token })).status, 200);
  clock += 60 * 60 * 1000;
  assert.equal((await call("GET", "/entries", { token })).status, 401);
  const next = (await login(vault().password.auth)).body.token;
  assert.equal((await call("DELETE", "/session", { token: next })).status, 200);
  assert.equal((await call("GET", "/entries", { token: next })).status, 401);
});

test("saves entries, and a stale save gets the newer one back instead of erasing it", async () => {
  const token = await setup();
  const put = (day, data, baseRev) => call("PUT", `/entries/${day}`, { token, body: { iv: box.iv, data, baseRev } });
  assert.equal((await put("2026-12-22", "b25l", 0)).body.rev, 1);
  assert.equal((await put("2026-12-22", "dHdv", 1)).body.rev, 2);
  const stale = await put("2026-12-22", "c3RhbGU=", 1);
  assert.equal(stale.status, 409);
  assert.equal(stale.body.entry.data, "dHdv");
  assert.equal((await call("GET", "/entries", { token })).body.entries.length, 1);
});

test("rejects bad dates, plain text and oversized entries", async () => {
  const token = await setup();
  const put = (day, body) => call("PUT", `/entries/${day}`, { token, body: { ...box, baseRev: 0, ...body } });
  assert.equal((await put("2026-02-30")).status, 400);
  assert.equal((await put("today")).status, 400);
  assert.equal((await put("2026-12-22", { data: "Dear diary, hello" })).status, 400);
  assert.equal((await put("2026-12-22", { baseRev: -1 })).status, 400);
  assert.equal((await put("2026-12-22", { data: "A".repeat(1024 * 1024 + 8) })).status, 413);
});

test("changing the keys signs out every other device", async () => {
  const token = await setup();
  const other = (await login(vault().password.auth)).body.token;
  const res = await call("PUT", "/keys", { token, body: vault("x") });
  assert.equal(res.status, 200);
  assert.equal((await call("GET", "/entries", { token: other })).status, 401);
  assert.equal((await call("GET", "/entries", { token: res.body.token })).status, 200);
  assert.equal((await login(vault().password.auth)).status, 403);
  assert.equal((await login(vault("x").password.auth)).status, 200);
});

test("refuses weak key settings", async () => {
  const body = { setupCode: db.newSetupCode(), ...vault(), iterations: 1000 };
  assert.equal((await call("POST", "/setup", { body })).status, 400);
});

test("other websites are refused", async () => {
  const res = await call("GET", "/params", { origin: "https://evil.example" });
  assert.equal(res.status, 403);
  assert.equal(res.headers.get("access-control-allow-origin"), null);
});

test("one IPv6 home counts as one network", () => {
  assert.equal(network("2001:db8:1:2:aaaa::1"), network("2001:0db8:1:2:bbbb:cccc:dddd:eeee"));
  assert.notEqual(network("2001:db8:1:2::1"), network("2001:db8:1:3::1"));
  assert.equal(network("2001:db8::1"), "2001:db8:0:0");
  assert.equal(network("203.0.113.9"), "203.0.113.9");
});

test("a backup holds the entries, and files are readable only by their owner", () => {
  const dir = mkdtempSync(join(tmpdir(), "journal-"));
  try {
    const live = openDb(join(dir, "live.db"));
    live.put({ day: "2026-12-22", ...box, baseRev: 0 }, new Date(clock));
    live.backup(join(dir, "copy.db"));
    live.close();
    assert.equal(statSync(join(dir, "live.db")).mode & 0o777, 0o600);
    const copy = openDb(join(dir, "copy.db"));
    assert.equal(copy.entry("2026-12-22").data, box.data);
    copy.close();
  } finally {
    rmSync(dir, { recursive: true });
  }
});
