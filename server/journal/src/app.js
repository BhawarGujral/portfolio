import http from "node:http";
import { createHash, randomBytes } from "node:crypto";
import { createLimiter } from "./limiter.js";

const MAX_BODY_BYTES = 1024 * 1024; // about 700,000 characters in one day
const SESSION_MS = 60 * 60 * 1000; // renewed on every request
const MAX_SESSIONS = 50;
const MIN_ITERATIONS = 600_000;

class HttpError extends Error {
  constructor(status, message, extra) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}

const isBase64 = (value, max) =>
  typeof value === "string" && value.length > 0 && value.length <= max && /^[A-Za-z0-9+/]+={0,2}$/.test(value);
const isBox = (value, max) => isBase64(value?.iv, 24) && isBase64(value?.data, max);
const isLock = (value) => isBase64(value?.salt, 64) && isBase64(value?.auth, 64) && isBox(value?.wrapped, 128);

function isDay(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function readVault(body) {
  const { iterations, password, recovery } = body;
  const ok =
    Number.isInteger(iterations) && iterations >= MIN_ITERATIONS && iterations <= 10_000_000 &&
    isLock(password) && isLock(recovery);
  if (!ok) throw new HttpError(400, "Those keys don't look right.");
  return { iterations, password, recovery };
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        chunks.length = 0; // keep draining so we can still reply with a 413
        reject(new HttpError(413, "That entry is too long to save."));
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      try {
        const body = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
        if (body === null || typeof body !== "object") throw new Error();
        resolve(body);
      } catch {
        reject(new HttpError(400, "Invalid JSON."));
      }
    });
    req.on("error", reject);
  });
}

const hash = (token) => createHash("sha256").update(token).digest("hex");

// Behind Cloudflare Tunnel every request arrives from localhost, and Cloudflare
// puts the visitor's real address in CF-Connecting-IP.
const clientIp = (req) =>
  req.headers["cf-connecting-ip"]?.toString() ?? req.socket.remoteAddress ?? "unknown";

export function createApp({ db, allowedOrigins, now = () => Date.now(), log = console }) {
  const limiter = createLimiter(now);
  const sessions = new Map(); // in memory: a restart just means the browser signs in again

  function newSession() {
    for (const [key, until] of sessions) if (until <= now()) sessions.delete(key);
    if (sessions.size >= MAX_SESSIONS) sessions.delete(sessions.keys().next().value);
    const token = randomBytes(32).toString("base64url");
    sessions.set(hash(token), now() + SESSION_MS);
    return token;
  }

  function requireSession(req) {
    const key = hash(req.headers.authorization?.replace(/^Bearer /, "") ?? "");
    const until = sessions.get(key);
    if (until === undefined || until <= now()) {
      sessions.delete(key);
      throw new HttpError(401, "The journal is locked.");
    }
    sessions.set(key, now() + SESSION_MS);
    return key;
  }

  function guard(ip) {
    const wait = limiter.waitFor(ip);
    if (wait > 0) throw new HttpError(429, "Too many tries.", { retryAfterMs: wait, triesLeft: 0 });
  }

  function wrong(ip, message) {
    const triesLeft = limiter.fail(ip);
    log.warn(`[journal] wrong password or code (${triesLeft} tries left for that network)`);
    throw new HttpError(403, message, { triesLeft });
  }

  const routes = {
    // Salts aren't secret: the browser needs them to turn the password into a key.
    "GET /api/journal/params": () => {
      const vault = db.vault();
      if (!vault) return { ready: false };
      return {
        ready: true,
        iterations: vault.iterations,
        passwordSalt: vault.password.salt,
        recoverySalt: vault.recovery.salt,
      };
    },

    "POST /api/journal/setup": async (req) => {
      const body = await readJson(req);
      const ip = clientIp(req);
      guard(ip);
      if (db.vault()) throw new HttpError(409, "This journal is already set up.");
      if (typeof body.setupCode !== "string" || !db.checkSetupCode(body.setupCode)) {
        wrong(ip, "This setup link has expired. Make a new one on the server.");
      }
      db.saveVault(readVault(body));
      limiter.reset(ip);
      log.info("[journal] set up");
      return { token: newSession() };
    },

    "POST /api/journal/session": async (req) => {
      const { kind, auth } = await readJson(req);
      if ((kind !== "password" && kind !== "recovery") || !isBase64(auth, 64)) {
        throw new HttpError(400, "Invalid request.");
      }
      const ip = clientIp(req);
      guard(ip);
      if (!db.vault()) throw new HttpError(409, "This journal isn't set up yet.");
      if (!db.checkAuth(kind, auth)) wrong(ip, "That didn't work.");
      limiter.reset(ip);
      return { token: newSession(), wrapped: db.vault()[kind].wrapped };
    },

    "DELETE /api/journal/session": (req) => {
      sessions.delete(requireSession(req));
      return {};
    },

    // New password and recovery code. The entries keep the same key, so nothing is re-encrypted.
    "PUT /api/journal/keys": async (req) => {
      requireSession(req);
      db.saveVault(readVault(await readJson(req)));
      sessions.clear();
      return { token: newSession() };
    },

    "GET /api/journal/entries": (req) => {
      requireSession(req);
      return { entries: db.entries() };
    },
  };

  async function putEntry(req, day) {
    requireSession(req);
    if (!isDay(day)) throw new HttpError(400, "That isn't a real date.");
    const { iv, data, baseRev } = await readJson(req);
    if (!isBox({ iv, data }, MAX_BODY_BYTES) || !Number.isInteger(baseRev) || baseRev < 0) {
      throw new HttpError(400, "Invalid entry.");
    }
    const result = db.put({ day, iv, data, baseRev }, new Date(now()));
    if (!result.ok) throw new HttpError(409, "This day was changed somewhere else.", { entry: result.entry });
    return { rev: Number(result.entry.rev), updatedAt: result.entry.updatedAt };
  }

  return http.createServer(async (req, res) => {
    const send = (status, body) => {
      res.writeHead(status, {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      });
      res.end(body === undefined ? undefined : JSON.stringify(body));
    };

    try {
      const { pathname } = new URL(req.url ?? "/", "http://localhost");
      const { origin } = req.headers;
      const originAllowed = origin === undefined || allowedOrigins.has(origin);
      res.setHeader("Vary", "Origin");
      if (origin && originAllowed) {
        res.setHeader("Access-Control-Allow-Origin", origin);
        res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
        res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
        res.setHeader("Access-Control-Max-Age", "86400");
      }
      if (!originAllowed) throw new HttpError(403, "Origin not allowed.");
      if (req.method === "OPTIONS") return send(204);
      if (pathname === "/health" && req.method === "GET") return send(200, { ok: true });

      const day = pathname.match(/^\/api\/journal\/entries\/([^/]+)$/)?.[1];
      if (day && req.method === "PUT") return send(200, await putEntry(req, day));

      const route = routes[`${req.method} ${pathname}`];
      if (!route) throw new HttpError(404, "Not found.");
      return send(200, await route(req));
    } catch (err) {
      if (err instanceof HttpError) return send(err.status, { error: err.message, ...err.extra });
      log.error("[journal] unexpected error:", err);
      return send(500, { error: "Something went wrong on the server." });
    }
  });
}
