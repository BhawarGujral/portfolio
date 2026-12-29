import { fileURLToPath } from "node:url";
import { createApp } from "./app.js";
import { openDb } from "./db.js";

const PORT = Number(process.env.PORT ?? 8789);
// Localhost only: the public reaches this through Cloudflare Tunnel, never directly.
const HOST = process.env.HOST ?? "127.0.0.1";
const DB_PATH = process.env.DB_PATH ?? fileURLToPath(new URL("../data/journal.db", import.meta.url));
const allowedOrigins = new Set(
  (process.env.ALLOWED_ORIGINS ?? "https://bhawargujral.com,https://www.bhawargujral.com")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean),
);

const db = openDb(DB_PATH);
const server = createApp({ db, allowedOrigins });
server.listen(PORT, HOST, () => console.log(`[journal] listening on http://${HOST}:${PORT} (db: ${DB_PATH})`));

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    server.close(() => {
      db.close();
      process.exit(0);
    });
    server.closeIdleConnections();
  });
}
