// Run on the phone over SSH:
//   npm run admin -- setup-link       print the one-time link that sets the journal up
//   npm run admin -- status           is it set up, and how many days are stored
//   npm run admin -- backup <file>    write a copy (still encrypted) to a new file
import { chmodSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { openDb } from "./db.js";

const DB_PATH = process.env.DB_PATH ?? fileURLToPath(new URL("../data/journal.db", import.meta.url));
const PAGE = process.env.JOURNAL_URL ?? "https://bhawargujral.com/journal/";
const db = openDb(DB_PATH);
const [command, file] = process.argv.slice(2);

switch (command) {
  case "setup-link":
    if (db.vault()) {
      console.log("The journal is already set up, so there is no setup link.");
      process.exitCode = 1;
    } else {
      // After the # so the browser never sends the code to the web host.
      console.log(`Open this once, on your own device:\n${PAGE}#setup=${db.newSetupCode()}`);
    }
    break;
  case "status":
    console.log(`${db.vault() ? "Set up" : "Not set up yet"}. ${db.count()} days stored in ${DB_PATH}`);
    break;
  case "backup":
    if (!file || existsSync(file)) {
      console.log(file ? `${file} already exists. Choose a new name.` : "Usage: npm run admin -- backup <file>");
      process.exitCode = 1;
    } else {
      db.backup(file);
      chmodSync(file, 0o600);
      console.log(`Backed up ${db.count()} days to ${file}`);
    }
    break;
  default:
    console.log("Usage: npm run admin -- setup-link | status | backup <file>");
}
db.close();
