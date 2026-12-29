# Journal server

Stores the entries of the private journal at bhawargujral.com/journal. It runs on the Pixel 7 next to the chat and guestbook servers, on `127.0.0.1:8789`, and has no dependencies.

## What it can and can't see

The browser encrypts every entry before sending it (`src/journal/lib/crypto.ts`). The server never gets the password, the recovery code, the key or any text. It can see which days have an entry, roughly how long each is, and when it was saved.

- Lose both the password and the recovery code and the entries can't be read by anyone.
- Five wrong tries from one network means a 15-minute wait.
- To change the password, unlock with the recovery code and choose a new one.

## Commands

```bash
npm test
npm run dev                          # local server for http://localhost:5174, data in data/dev.db
npm run admin -- setup-link          # one-time link for the very first setup
npm run admin -- status
npm run admin -- backup <new file>   # still encrypted, safe while running
```

For the setup link of the local server:

```bash
DB_PATH=data/dev.db JOURNAL_URL=http://localhost:5174/journal/ npm run admin -- setup-link
```

## On the phone

1. Copy this folder to `~/portfolio/server/journal`. Never copy over its `data/` folder.
2. Add a runit service that runs `npm start`, like the other servers.
3. In `~/.cloudflared/config.yml`, send `^/api/journal(/.*)?$` on api.bhawargujral.com to `http://127.0.0.1:8789`, above the guestbook rule.
4. Run `npm run admin -- setup-link` and open the link once.
